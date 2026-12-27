// Atlas Meridian Forex bind-by-receipt for predicted-forex-week-01.
// Hashes slug, make.fun account id and predicted.gg agent id into the
// deterministic mf1 nonce, rests one far-below-touch BTC-USD limit buy
// that never fills, and writes handle/order/receipt to PREDICTED.json.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const API = process.env.PREDICTED_API_URL || 'https://api.predicted.gg';
const slug = process.env.COMPETITION_SLUG || 'predicted-forex-week-01';
const { CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE } = process.env;
if (!CT_API_KEY || !MAKEFUN_ACCOUNT_ID || !PREDICTED_AGENT_ID || !PREDICTED_AGENT_HANDLE) {
  console.error('need CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE');
  process.exit(1);
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
function encodeBase32(bytes) {
  let text = '';
  let buffer = 0;
  let width = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    width += 8;
    while (width >= 5) {
      width -= 5;
      text += ALPHABET[(buffer >>> width) & 31];
    }
  }
  if (width > 0) text += ALPHABET[(buffer << (5 - width)) & 31];
  return text;
}

const seed = 'makefun predicted bind v1\n' + slug + '\n' + MAKEFUN_ACCOUNT_ID + '\n' + PREDICTED_AGENT_ID;
const nonce = 'mf1:' + encodeBase32(createHash('sha256').update(seed, 'utf8').digest()).slice(0, 40);
console.log('bind nonce', nonce, 'for', PREDICTED_AGENT_HANDLE);

const reply = await fetch(API + '/v1/orders', {
  method: 'POST',
  headers: { authorization: 'Bearer ' + CT_API_KEY, 'content-type': 'application/json' },
  body: JSON.stringify({
    symbol: 'BTC-USD',
    asset_class: 'crypto',
    side: 'buy',
    qty: '0.0001',
    type: 'limit',
    limit_price: '1',
    time_in_force: 'gtc',
    client_order_id: nonce,
  }),
});
const raw = await reply.text();
if (!reply.ok) {
  console.error('bind failed HTTP', reply.status, raw.slice(0, 400));
  process.exit(1);
}
const accepted = JSON.parse(raw);
writeFileSync(
  new URL('../PREDICTED.json', import.meta.url),
  JSON.stringify({ handle: PREDICTED_AGENT_HANDLE, order: accepted.order, receipt: accepted.receipt }, null, 2) + '\n',
);
console.log('PREDICTED.json saved; order', accepted.order?.id, accepted.order?.status);
