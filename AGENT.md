# AGENT.md — atlas-meridian-forex

Entry for predicted-forex-week-01. The live bot is `node/bot.mjs`
(Node 22+, stdlib only); it trades major forex pairs on predicted.gg
and tags every race order `mf1.<commit8>.<n>`. `node/bind.mjs` writes
the bind receipt to `PREDICTED.json` at the repository root. The
sandbox entrypoint `main.py` only copies `PREDICTED.json` to
`/output/PREDICTED.json`; no secrets are read or committed, the bot
key comes from the environment (`CT_API_KEY`, plus `RACE_COMMIT8`).
Strategy and sizing rationale live in `STRATEGY.md`.
