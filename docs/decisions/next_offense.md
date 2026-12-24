# Smarter offense (Next gameplay, lane AO)

- **The AI offense calls a game, not one snap at a time** (J, 2026-12-23, "rivaling Madden in gameplay"; queue item 27). Behind `next.ao`, off by default. `engine/src/sim/next/ao_caller.ts` takes the plays the usual caller could call, at its odds (the engine's caller, or a franchise staff's own book and film), and tilts them.
  - **Your habits:** the coverages and blitzes on finished snaps, recent ones and like distances first, on top of four snaps' worth of an ordinary coordinator. Each play has a measured gain or loss against each coverage (`edge`), so four straight run blitzes bring passes and steady man brings verticals and drive.
  - **Its own results,** set-ups (play action after two runs, a counter off the flow, a draw after three passes), an opening script shuffled each game, shots (second and short, first down after a takeaway or a big gain, between its 35 and your 22, rested), a two-minute drill by yards needed a snap, and a late lead kept on the ground.
  - **Fair:** the view it decides from has no field for the call to come, and it is chosen before you call. Except in a two-minute drill, a tenth of every call stays at the usual odds. Snaps you simmed count too: your coach's calls are on film.
  - **Only the call changes.** The layer moves nothing in a snap, so replays hold. Never on a try, in Sim drive, in league sims, in a league game you watch or in shared-level modes: those keep the usual caller.
- **The edge table** was measured in the engine: neutral players, 480 snaps in each play x coverage x blitz cell over six down, distance and field spots, shrunk by a fifth. Real rosters will differ. Half of a play's own average counts too (`ownShare`): judged only against itself, a weak play looked good whenever it was less weak than usual, and Cover 2 beat the first version. New engine plays need a row, or they use the average for their kind and depth.
- **Measured** with `test/game/next/ao_measure.ts` (`games 200 <habit>`; five-minute quarters, neutral players, about 6,600 snaps a side; standard errors in brackets), usual caller to this one:

  | You call | Touchdowns a game | Expected points a snap |
  | --- | --- | --- |
  | Cover 3 | 1.83 (0.08) to 2.21 (0.08) | 0.064 to 0.201 (0.017) |
  | Quarters | 2.02 (0.07) to 2.44 (0.07) | 0.150 to 0.268 (0.016) |
  | Run blitz | 1.50 (0.08) to 1.94 (0.08) | -0.073 to 0.047 (0.020) |
  | Zero blitz | 1.38 (0.07) to 1.65 (0.08) | -0.109 to -0.067 (0.018) |
  | Cover 1 | 1.36 (0.07) to 1.65 (0.08) | -0.036 to 0.039 (0.017) |
  | By distance | 1.53 (0.07) to 1.73 (0.08) | 0.010 to 0.054 (0.018) |
  | Anything, at random | 1.90 (0.08) to 2.04 (0.08) | 0.069 to 0.112 (0.019) |
  | The computer coordinator | 1.80 (0.08) to 1.90 (0.08) | 0.058 to 0.078 (0.018) |
  | Cover 2 | 2.48 (0.10) to 2.40 (0.09) | 0.128 to 0.150 (0.023) |

  Clear gains on the first five; the last four are within two standard errors on both measures. Two-minute drives, down five, against mixed calls (`drill 500`, standard error about 2 points): from its 28 with 110 seconds 28% to 36% score, from your 60 with 60 seconds 18% to 27%, from midfield with 30 seconds 10% to 13% (not clear).
- **Season games too:** the stepper takes the pick as `SnapOverride.theirPlay` (from the other team's own book; how well it runs it, and its side stay its staff's). Only the game screen sets it, and only on snaps you defend, so simmed and watched games are unchanged. In a franchise the plays it picks go on the league's film like any others.
- **It kicks like a coach.** With the switch on, a game without staffs (quick play), where the computer used to go for every fourth down, uses the league's fourth-down chart: punts, field goals, going for it. With a staff, fourth down stays the staff's. On any down, with nine seconds or fewer left in a half (five from the 3 or closer, where a play still fits), it takes a field goal it is likely to make: always before halftime, late in the game only when level or down three or fewer (`aoKickNow`; `AiCaller.early` on the screen's own loop, `SnapOverride.theirKick` in a league game). Behind in the last minute without a staff it never punts. Simmed drives in quick play still go for every fourth down. Your own fourth downs in quick play are unchanged: you still go for it until kicking is built (lane KI).
- **It finds your weak man.** Each receiver is read against the man he would draw in man coverage (speed, acceleration, coverage, awareness against speed, acceleration, routes, hands), with your men lined up as the usual coordinator would, before you call. What that is worth in each play is measured (`man`: 1,000 snaps a cell with that one man at 20 to 25, or that receiver at 90, shrunk by a fifth; standard error about 0.04, so only the big cells mean much): a weak slot defender is worth 0.23 expected points on Stick and nearly nothing on Smash, a star outside 0.31 on Slants. Today's throws at each man count too.
  - A first version that only called more of the plays that throw to him gained nothing and was dropped.
  - Measured with rosters, calls mixed at random, one defender at 15, this caller with the read off (`matchup.pull` 0) against on. A weak first corner: 0.186 to 0.236 expected points a snap over 400 games a side (standard error 0.014), and 0.184 to 0.228 over 330 in the reviewer's own run (0.016): a real gain, about 0.05. A weak nickel back: 0.135 to 0.165 in the first, 0.153 to 0.135 in the second: no gain shown.
  - Throws at the weak corner rise only from 22.7% to 23.2%: the passer already looked for whoever was open.
  - Approximate: the men are read from the formation the staff first called, or the standard one in the screen's own loop, for every play it weighs; a lineman reporting eligible counts as a slot man.
