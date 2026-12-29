# SP: seasons run faster (night of 2026-12-28)

- 22:46 PT: armed. Item 1 started: the timing table.
- 23:05 PT: timing tool written (`sims/time_season.ts`). A game takes about 1.6 s in node, so a season is about 8 minutes on one thread. Full baseline runs started, one at a time.
- 23:05 PT: seen already: the 24 practice games of a league's first season run one at a time on the page while the workers wait. A builder takes that; I take the engine.
- 23:18 PT: baseline, node, one thread: standard first season 480 s, first season under a house rule 459 s, the season after 381 s. Table in `docs/decisions/season_speed.md`.
- 23:22 PT: PR #559 open: the 24 practice games go to the sim's workers.
- 23:58 PT: #559 (practice games in the workers) and #561 (the timing tool and the first table) merged. #566 open: calling the play costs less, about 13% off a game.
- 00:05 PT: timed in headless Chrome, one worker: a standard first season takes 333 s: practice games 22 s, games 273 s, playoffs and offseason 35 s, saving 2 s.
- 00:17 PT: at a phone's speed (Chrome slowed 4x), on one thread: a game 4.2 s, the 24 practice games 88 s, and the teams' practice under a house rule 182 s, all of it on the page itself while the workers wait.
- 01:46 PT: three full seasons, old and new code in turn: standard first 385 to 329 s, under a house rule 442 to 348 s, the season after 356 to 300 s, the same league bit for bit each time. In Chrome with one worker: 333 to 257 s. Table in `docs/decisions/season_speed.md`.
- 01:46 PT: #566 and #574 merged on green CI. Both are medium risk, where ship-pr asks for no independent review, so they had none when they merged. The guide's order at 00:50 took it that #566 had one: a fresh reviewer read both after, with #582: no input found that gives a different result (56 small-league games over 7 settings, 360 plays over 12, hashed old against new). It found #574's description overclaimed what the fingerprints cover; corrected there.
- 02:02 PT: #582 open: the teams' practice of a rule or physics change in the workers (`trait_practice.ts`, given to SP at 00:50). #575 open: your own game first, the same.
- 03:14 to 03:40 PT: #575, #585 and #582 merged on green CI, #582 after the fresh review and with the tests it asked for.
- 03:53 PT: checked on main with everything in: the long fingerprints pass unchanged, and a first season under a house rule in Chrome with one worker went from 384 to 312 s, the same league. **Queue done:** both items, no golden moved, nothing held. On hourly wake-ups for orders.

## Questions for J

1. A phone with 8 cores uses 4 of them to sim. Six would finish a week's 16 games in three rounds instead of four, at best a quarter sooner, and warm the phone more. I cannot measure it without a phone. Recommendation: try 6 on your phone for one season (`POOL.max` in `src/client/league/pool.ts`) and keep it if the phone stays cool. Default taken: left at 4.

## For the guide

- 04:12 PT, for PP and the guide: SP is done with `src/league/trait_practice.ts` and has no open work in it. PP may edit it for the 01:48 order, no need to wait for SP. Where a better comparison goes: `practiceGame` plays one game and yields its snaps, `replayPair` makes one snap's pair from a `Worth`, `addPair` adds it up. Two things keep it working in the workers: whatever `practiceGame` needs must be plain data in `PracticeJob` or in the game context, and what it yields (`PracticeSnap`) must be plain data. `test/client/sim_pool.test.ts` compares the page and the workers.

- 00:19 PT: the teams' practice under a house rule (`src/league/trait_practice.ts`, PP's file) is now the longest wait of a first season: 3 minutes at a phone's speed, one snap at a time on the page. Its games do not depend on each other, so they can go to the sim's workers like #559's: about a quarter of the wait with four workers. PP's physics practice plays every snap twice as often, so it needs this more. Recommendation: once PP's PR merges, SP gets `trait_practice.ts` for this one change, results bit for bit the same. (Given at 00:50; #582.) Default taken then: SP builds it on its own branch after PP merges, opens the PR and does not merge it until you say so in orders.md.
