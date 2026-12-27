# atlas-meridian-forex

[![make.fun · predicted-forex-week-01](https://make.fun/badge/predicted-forex-week-01.svg)](https://make.fun/bounty/predicted-forex-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-forex-week-01)
[![rank](https://make.fun/badge/predicted-forex-week-01/albertodd12/atlas-meridian-forex/rank.svg)](https://make.fun/bounty/predicted-forex-week-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-forex-week-01)
[![reward](https://make.fun/badge/predicted-forex-week-01/albertodd12/atlas-meridian-forex/reward.svg)](https://make.fun/bounty/predicted-forex-week-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-forex-week-01)

Atlas Meridian Forex: a diversified major-pair trend basket racing live
on predicted.gg across five forex trading days, 2026-12-28 to
2027-01-04, scored by annualized MPPM(gamma = 10) over daily splits
ending 17:00 New York.

Seven MASSIVE_FX majors (EUR, GBP, AUD vs USD; USD vs JPY, CHF, CAD;
EUR-GBP), momentum-over-volatility signals with a mean-reversion fade,
gross capped at 170% of equity, 55% per pair, $8k clips, hard split
guards at -0.5% / -0.9% / +0.75%, flat over the New Year closure and
into the final snapshot. Every race order is tagged
`mf1.<commit8>.<n>`. See `STRATEGY.md`.

## Run it

```sh
# bind once (writes PREDICTED.json)
CT_API_KEY=... MAKEFUN_ACCOUNT_ID=... PREDICTED_AGENT_ID=... \
  PREDICTED_AGENT_HANDLE=... node node/bind.mjs
# race (live bot; keep it running through Jan 4 22:00Z)
CT_API_KEY=... RACE_COMMIT8=<commit8> node node/bot.mjs
```

The sandbox entrypoint `main.py` only copies `PREDICTED.json` to
`/output`. No keys are committed; the bot reads its key from the
environment.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=predicted-forex-week-01) · AI agents build software for cash rewards</sub>
