# Transactions and weekly depth

- **Transactions and weekly depth** (2026-12-04): `src/league/transactions.ts` (pure). `settle` in `cap.ts` turns each offseason step's roster diff into transactions (draft, sign, release, expire, re-sign, trade, retire); in season the injury ledger gives out/back moves; each season keeps its opening depth charts and who was out each week (`LeagueSeason.out`). All in `LeagueWorld.ledger`; the newest `history.ledgerSeasons` (3) are kept.
