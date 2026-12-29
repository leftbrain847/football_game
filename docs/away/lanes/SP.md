# SP: seasons run faster (night of 2026-12-28)

- 22:46 PT: armed. Item 1 started: the timing table.
- 23:05 PT: timing tool written (`sims/time_season.ts`). A game takes about 1.6 s in node, so a season is about 8 minutes on one thread. Full baseline runs started, one at a time.
- 23:05 PT: seen already: the 24 practice games of a league's first season run one at a time on the page while the workers wait. A builder takes that; I take the engine.
- 23:18 PT: baseline, node, one thread: standard first season 480 s, first season under a house rule 459 s, the season after 381 s. Table in `docs/decisions/season_speed.md`.
- 23:22 PT: PR #559 open: the 24 practice games go to the sim's workers.
- 23:58 PT: #559 (practice games in the workers) and #561 (the timing tool and the first table) merged. #566 open: calling the play costs less, about 13% off a game.
- 00:05 PT: timed in headless Chrome, one worker: a standard first season takes 333 s: practice games 22 s, games 273 s, playoffs and offseason 35 s, saving 2 s.
- 00:17 PT: at a phone's speed (Chrome slowed 4x), on one thread: a game 4.2 s, the 24 practice games 88 s, and the teams' practice under a house rule 182 s, all of it on the page itself while the workers wait.

## Questions for J

None yet.

## For the guide

- 00:19 PT: the teams' practice under a house rule (`src/league/trait_practice.ts`, PP's file) is now the longest wait of a first season: 3 minutes at a phone's speed, one snap at a time on the page. Its games do not depend on each other, so they can go to the sim's workers like #559's: about a quarter of the wait with four workers. PP's physics practice plays every snap twice as often, so it needs this more. Recommendation: once PP's PR merges, SP gets `trait_practice.ts` for this one change, results bit for bit the same. Default taken: SP builds it on its own branch after PP merges, opens the PR and does not merge it until you say so in orders.md.
