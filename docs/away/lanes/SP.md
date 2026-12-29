# SP: seasons run faster (night of 2026-12-28)

- 22:46 PT: armed. Item 1 started: the timing table.
- 23:05 PT: timing tool written (`sims/time_season.ts`). A game takes about 1.6 s in node, so a season is about 8 minutes on one thread. Full baseline runs started, one at a time.
- 23:05 PT: seen already: the 24 practice games of a league's first season run one at a time on the page while the workers wait. A builder takes that; I take the engine.
- 23:18 PT: baseline, node, one thread: standard first season 480 s, first season under a house rule 459 s, the season after 381 s. Table in `docs/decisions/season_speed.md`.
- 23:22 PT: PR #559 open: the 24 practice games go to the sim's workers.

## Questions for J

None yet.

## For the guide

Nothing yet.
