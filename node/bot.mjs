// Atlas Meridian Forex — live bot for predicted-forex-week-01.
//
// Five forex trading days ending 17:00 New York (22:00Z), scored by
// annualized MPPM(gamma = 10). At gamma 10 the certainty equivalent is
// roughly mu - 5*sigma^2 per split, so the book targets steady small
// splits: gross near 170% of equity across seven major pairs (daily
// basket sigma roughly 0.45%), never the 300%+ the raw trend signals
// would justify on Sharpe alone. Helper consultations (DeepSeek and
// Gemini, both answered) agreed on majors-only, per-pair caps and hard
// daily derisk; their higher gross numbers were scaled down for gamma.
//
// Signal per pair, from Yahoo public daily history (the venue serves no
// quotes): blended 5-day and 15-day momentum divided by 15-day realised
// volatility, plus a small mean-reversion term against the 10-day mean.
// Target notional per pair is capped at 55% of equity and scaled by
// tanh(score) so weak signals stay small. Rebalance every 15 minutes in
// $8k clips with a $6k deadband; every order is tagged
// mf1.<commit8>.<n>, asset_class "fx", market, gtc.
//
// Split guards (split starts 22:00Z): day PnL below -0.5% halves the
// book, below -0.9% flattens and halts for the split, above +0.75%
// halves to protect the snapshot. The book is flattened before the
// Dec 31 22:00Z to Jan 3 22:00Z holiday/weekend closure and again by
// Jan 4 20:30Z to lock the final split.
//
// Env: CT_API_KEY, RACE_COMMIT8 (required); BOT_STATE, BOT_LOG optional.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';

const API = process.env.PREDICTED_API_URL || 'https://api.predicted.gg';
const KEY = process.env.CT_API_KEY;
const COMMIT8 = (process.env.RACE_COMMIT8 || '').toLowerCase();
if (!KEY || !/^[0-9a-f]{8}$/.test(COMMIT8)) {
  console.error('need CT_API_KEY and RACE_COMMIT8');
  process.exit(1);
}
const STATE_PATH = process.env.BOT_STATE || './bot-state.json';
const LOG_PATH = process.env.BOT_LOG || './bot.log';
const RACE_END = Date.parse('2027-01-04T22:00:00Z');
const CLOSE_START = Date.parse('2026-12-31T21:00:00Z'); // flatten before closure
const REOPEN = Date.parse('2027-01-03T22:30:00Z');
const FINAL_FLAT = Date.parse('2027-01-04T20:30:00Z');
const TICK_MS = 15 * 60e3;
const GROSS_CAP = 1.7;        // fraction of equity, all pairs together
const PAIR_CAP = 0.55;        // fraction of equity per pair
const CLIP = 8000;            // USD notional per order
const DEADBAND = 6000;        // ignore smaller deltas

// Venue symbol -> Yahoo chart symbol. Base currency USD value is taken
// from the matching USD pair so notionals convert correctly.
const PAIRS = [
  ['EUR-USD.MASSIVE_FX', 'EURUSD=X', 'EUR'],
  ['GBP-USD.MASSIVE_FX', 'GBPUSD=X', 'GBP'],
  ['AUD-USD.MASSIVE_FX', 'AUDUSD=X', 'AUD'],
  ['USD-JPY.MASSIVE_FX', 'JPY=X', 'USD'],
  ['USD-CHF.MASSIVE_FX', 'CHF=X', 'USD'],
  ['USD-CAD.MASSIVE_FX', 'CAD=X', 'USD'],
  ['EUR-GBP.MASSIVE_FX', 'EURGBP=X', 'EUR'],
];

let state = { seq: 0, splitKey: '', splitStartEquity: 0, haltedSplit: '' };
if (existsSync(STATE_PATH)) {
  try { state = { ...state, ...JSON.parse(readFileSync(STATE_PATH, 'utf8')) }; } catch {}
}
const save = () => writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
const log = (m) => {
  const line = new Date().toISOString() + ' ' + m;
  console.log(line);
  try { appendFileSync(LOG_PATH, line + '\n'); } catch {}
};

async function api(path, init = {}) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(API + path, {
        ...init,
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + KEY },
        signal: AbortSignal.timeout(20000),
      });
      const text = await r.text();
      if (!r.ok) {
        const err = new Error('HTTP ' + r.status + ' ' + path + ': ' + text.slice(0, 300));
        err.status = r.status;
        throw err;
      }
      return JSON.parse(text);
    } catch (e) {
      lastErr = e;
      if (e.status && e.status >= 400 && e.status < 500) throw e;
      await new Promise((res) => setTimeout(res, 2000 * (attempt + 1)));
    }
  }
  throw lastErr;
}

// Daily closes for one Yahoo symbol, oldest first, nulls removed.
async function closes(yahooSymbol) {
  const url = 'https://query2.finance.yahoo.com/v8/finance/chart/'
    + encodeURIComponent(yahooSymbol) + '?range=2mo&interval=1d';
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('yahoo HTTP ' + r.status + ' ' + yahooSymbol);
  const d = await r.json();
  const result = d.chart.result[0];
  const series = result.indicators.quote[0].close.filter((v) => v > 0);
  if (series.length < 20) throw new Error('short history ' + yahooSymbol);
  return series;
}

function signalScore(series) {
  const n = series.length;
  const last = series[n - 1];
  const mom5 = last / series[n - 6] - 1;
  const mom15 = last / series[n - 16] - 1;
  const rets = [];
  for (let i = n - 15; i < n; i++) rets.push(Math.log(series[i] / series[i - 1]));
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const vol = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length) || 0.004;
  const sma10 = series.slice(n - 10).reduce((a, b) => a + b, 0) / 10;
  const stretch = last / sma10 - 1;
  // Trend dominates; stretch fades only a quarter weight.
  return (0.6 * mom5 + 0.4 * mom15) / (vol * 4) - 0.25 * stretch / (vol * 2);
}

async function placeOrder(symbol, side, qty) {
  state.seq += 1;
  save();
  const clientOrderId = 'mf1.' + COMMIT8 + '.' + state.seq;
  const accepted = await api('/v1/orders', {
    method: 'POST',
    body: JSON.stringify({
      client_order_id: clientOrderId,
      symbol,
      asset_class: 'fx',
      side,
      // MASSIVE_FX pairs trade in whole base-currency units (increment 1).
      qty: String(Math.max(1, Math.round(qty))),
      type: 'market',
      time_in_force: 'gtc',
    }),
  });
  const o = accepted.order || {};
  log('order ' + clientOrderId + ' ' + side + ' ' + symbol + ' qty=' + qty.toFixed(2)
    + ' status=' + o.status + ' filled=' + o.filled_qty + ' avg=' + o.avg_fill_price + ' fees=' + o.fees);
  return accepted;
}

// Split key: the UTC date of the most recent 22:00Z boundary.
function splitKey(now) {
  const d = new Date(now);
  if (d.getUTCHours() < 22) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

async function tick() {
  const now = Date.now();
  const account = await api('/v1/account');
  const equity = Number(account.equity);
  const posList = await api('/v1/positions');
  const positions = new Map((posList.items || []).map((p) => [p.symbol, p]));

  const key = splitKey(now);
  if (state.splitKey !== key) {
    state.splitKey = key;
    state.splitStartEquity = equity;
    save();
    log('new split ' + key + ' startEquity=' + equity.toFixed(2));
  }
  const dayPnl = state.splitStartEquity > 0 ? equity / state.splitStartEquity - 1 : 0;

  // Prices and signals for every pair.
  const info = [];
  const usdValue = { USD: 1 };
  for (const [symbol, yahoo, base] of PAIRS) {
    const series = await closes(yahoo);
    const price = series[series.length - 1];
    if (symbol.endsWith('-USD.MASSIVE_FX')) usdValue[base] = price;
    info.push({ symbol, base, price, score: signalScore(series) });
  }

  let scale = 1;
  const flattenWindow = (now >= CLOSE_START && now < REOPEN) || now >= FINAL_FLAT;
  if (flattenWindow) scale = 0;
  else if (state.haltedSplit === key) scale = 0;
  else if (dayPnl < -0.009) {
    state.haltedSplit = key;
    save();
    scale = 0;
    log('hard daily stop: dayPnl=' + (dayPnl * 100).toFixed(2) + '% flattening');
  } else if (dayPnl < -0.005 || dayPnl > 0.0075) {
    scale = 0.5;
  }

  // Raw targets, then one proportional shrink to the gross cap.
  let gross = 0;
  for (const p of info) {
    p.target = Math.tanh(p.score) * PAIR_CAP * equity * scale;
    gross += Math.abs(p.target);
  }
  if (gross > GROSS_CAP * equity && gross > 0) {
    const shrink = (GROSS_CAP * equity) / gross;
    for (const p of info) p.target *= shrink;
    gross = GROSS_CAP * equity;
  }

  const heldGross = info.reduce((s, p) => {
    const qty = Number(positions.get(p.symbol)?.qty || 0);
    return s + Math.abs(qty * (usdValue[p.base] || 1));
  }, 0);
  log('equity=' + equity.toFixed(2) + ' dayPnl=' + (dayPnl * 100).toFixed(3)
    + '% scale=' + scale + ' targetGross=' + gross.toFixed(0)
    + ' heldGross=' + heldGross.toFixed(0) + ' seq=' + state.seq);

  for (const p of info) {
    const perUnit = usdValue[p.base] || 1;
    const qty = Number(positions.get(p.symbol)?.qty || 0);
    let deltaUsd = p.target - qty * perUnit;
    // Clip loop; a refused or partial fill is re-read next tick.
    for (let clip = 0; clip < 30 && Math.abs(deltaUsd) >= DEADBAND; clip++) {
      const step = Math.sign(deltaUsd) * Math.min(Math.abs(deltaUsd), CLIP);
      try {
        await placeOrder(p.symbol, step > 0 ? 'buy' : 'sell', Math.abs(step) / perUnit);
      } catch (e) {
        log('order ' + p.symbol + ' failed: ' + e.message.slice(0, 220));
        break;
      }
      deltaUsd -= step;
    }
  }
}

log('atlas-meridian bot start commit8=' + COMMIT8 + ' seq=' + state.seq);
while (Date.now() < RACE_END + 5 * 60e3) {
  try { await tick(); } catch (e) { log('tick error: ' + e.message.slice(0, 240)); }
  await new Promise((r) => setTimeout(r, TICK_MS));
}
log('race window over, bot exiting');
