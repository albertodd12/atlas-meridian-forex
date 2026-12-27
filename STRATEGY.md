# Atlas Meridian Forex — strategy notes

Race: predicted-forex-week-01, $100k paper, five forex days ending
17:00 New York (Dec 28, 29, 30, 31 2026, Jan 4 2027; closed Dec 31
22:00Z to Jan 3 22:00Z), MPPM(gamma = 10), paid top 25 if MPPM > 0,
~327 entries at build time.

## Sizing for gamma 10

Certainty equivalent per split is roughly mu - 5*sigma^2, so a -2%
split costs about as much as four +0.5% splits earn. DeepSeek and
Gemini consultations both answered and agreed on majors-only, per-pair
caps and hard daily derisk; their 250-350% gross suggestions were
scaled to a 170% gross cap (55% per pair), putting expected daily
basket sigma near 0.45% in holiday liquidity.

## Signal

Per pair from Yahoo public daily closes (venue serves no quotes):
score = (0.6*momentum5d + 0.4*momentum15d) / (4*vol15d)
      - 0.25 * stretchVsSMA10 / (2*vol15d).
Target notional = tanh(score) * 55% * equity, shrunk proportionally
to the 170% gross cap. Pairs: EUR-USD, GBP-USD, AUD-USD, USD-JPY,
USD-CHF, USD-CAD, EUR-GBP (all MASSIVE_FX).

## Execution and guards

- Rebalance every 15 minutes, $8k clips, $6k deadband, market gtc,
  tagged mf1.<commit8>.<n>. Partial fills are re-read next tick.
- Split guards from the 22:00Z split start: -0.5% halves the book,
  -0.9% flattens and halts the split, +0.75% halves to protect the
  snapshot.
- Flat before the Dec 31 22:00Z closure, re-enter after Jan 3 22:30Z,
  flat again by Jan 4 20:30Z to lock the final split.
- Margin at these notionals is far inside the venue's 5%/10% initial
  margin, so liquidation risk is negligible by construction.
