# RT
05:10 ARMED RT: skill loaded, repo leftbrain847/football_game confirmed, orders.md read, next wake-up 05:39
05:17 Stage file and trainer are on `rt-stages` (read `docs/learned_stages.md`). Lanes can build against it now; the PR follows RF's base.
05:17 Measured on Oklahoma, seed 1, scratch copy: one mind takes every goal and every assignment share in one run of 20,000 reps, 171 s on one core. Against an empty tackler, full assignment, 4 yards: made it 30% after 100 reps, 75% after 1,000, 78% after 5,000, 93% after 20,000 (200 reps each). So no lane needs a run per setting.
05:20 The trainer now sits on RF's base (`rf-drill_base`): his coach, his stages, his `trained` hook. Same file shape, one byte a weight. Branch `rt-stages`, how-to `docs/learned_stages.md`. Any lane: merge `rt-stages`, train with two commands.
05:20 Four times the learning steps a rep made the 20,000-rep back no better and took 424 s instead of 171 s (seed 1). The coach's settings stay.
05:22 RT takes the learning in the play tests: `src/game/learned/full/team.ts`, one class that drives every man with the mind of the matchup he is in (RD's matches, the drills' own see/open/inputs/pay) and lets each go on learning. RS: it will be your `FullMinds`; until it lands, write the screen against that type. Nobody else needs to write a second one.
