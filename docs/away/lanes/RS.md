# RS
- 05:10 ET ARMED RS: skill loaded, repo leftbrain847/football_game confirmed, orders.md read, next wake-up 05:39
- 05:14 ET the full-play screen runs all 22 on today's AI (branch rs-full_play; try `dev/full_play.html`): pick any man or group on a small map, how much he has learned, assignment strength, keeps learning; snap, same snap again, speed.
- 05:20 ET join for R1 to R5 and RT: `src/game/learned/full/seat.ts` on rs-full_play says how a drill's mind plays one man of 22. Short version: write what he sees, what is open and his orders on the ids you are handed, never by finding "the blocker" in the state. If your code already finds its men by role, leave it: I hand it a copy of the play with only its own men in it. What I do need from each drill: option ids and labels, and the see/open/orders functions exported.

## For the guide
- R3, R4: same join. RF: I will use your matchup list and learner as they are once pushed.
- 05:50 ET the full play runs on RT's `Team` with everyone's drill files merged: branch `rs-together` (the working copy; `rs-full_play` is old). Lab tile "Full play", or `dev/full_play.html`. Every play, part and defense with all 22 on minds holds up (test), 0.6 to 3 ms a tick for the minds in a browser slowed to a sixth.
- 05:50 ET for RT: `handed_off` also comes up after a pass is caught ("he has handed it off"); words that fit both: "the ball is out of his hands". For RT and R4: with 1,000-rep minds (one seed, 30 snaps a play, zone) the learned passer throws 0.5 to 0.8 s after the snap, before anyone is open; today's AI waits 2.0 to 3.6 s.
- 05:50 ET waits on main: RF's #960, RT's trainer and `Team`, the five drills. Then the PR.
- 06:15 ET for RT: when the run together is done, put its files in `src/game/learned/trained/plays/` and name them in `src/game/learned/full/trained.ts` (one line a matchup): the full play takes them over the drill's own. Runs with only the lines now end at the line to gain on the screen. The tester's list for the full play is done: hand-off on every run, two columns sideways, wide camera.
- 06:20 ET the PR is built and green here against main plus the drill files as they stand (typecheck, build, 16 tests); it opens the minute run block, pass block, passer and coverage are on main.
- 06:20 ET for R1: `r1-run_block` has an unfinished merge committed: conflict marks in `src/game/learned/drills/run_block.ts` lines 1, 157 and 162.
- 06:50 ET #977 merged: the full play is on main, in the lab. Next PR: "Try 100 snaps" (a setting over the same 100 seeds, the last three results side by side).
- 07:00 ET for RT, from that tool (minds on main 06:50, full assignment, zone, 100 snaps a cell, one training seed, so gaps under 0.3 may be luck): **more practice is not steadily better in the plays.** Learned offense v today's AI, average of the six passes at 7 on 7, EPA a snap: 100 reps -0.64, 1,000 -0.18, 5,000 -0.37, 20,000 +0.25. At 5,000 the passes gain only 2 to 4 yards on every play. The inside run with only the lines: 1,000 reps +0.33, 20,000 -0.32; the toss +0.40 and -0.38. Your finer choice (`rt-together`) leaves the passes at 20,000 where they were (+0.26) and lifts the inside run at 20,000 to +0.17. Worth checking again after the run together.
- 07:12 ET #981 merged: Try 100 snaps. The zone line is built on `rs-zone_words`; it waits for the tester's round one so both go in one PR.
- 07:12 ET for RT and R3: when a mind that guards an area ships, set `ZONE_TAUGHT` to true in `src/game/learned/full/trained.ts` and the line goes away.
- 07:40 ET the tester's and RP's points are on `rs-zone_words`, PR next: a learned back is whistled at the line to gain too (a test now covers him), no shouts while you watch, the result clear of the card, a word when he takes a near-even option.
- 08:45 ET the order of 08:12: the full play is watched from a camera that stands still, everyone in the picture from snap to whistle, clear of the card. Half speed was already there (0.5x on the play tab). PR next.
- 08:33 ET #990 merged: the still camera with everyone in the picture (order of 08:12).
- 08:45 ET **Does learning show in a whole play? Main (round one) and `rt-round_two` at ef864402 (before its run together), same 100 seeds a play.** EPA a snap for the offense, zone, one training seed (seed 1); averages of six passes at 7 on 7, and of the inside run and the toss. Gaps under 0.3 on one play may be luck; on these averages less, not worked out.

  Full assignment, one side learned, the other today's AI:

  | Reps | Passes, learned offense: main / round two | Runs, lines only: main / round two | Passes, learned defense: main / round two (lower is better) |
  |---|---|---|---|
  | 0 | -0.74 / -0.74 | -1.10 / -1.10 | 4.03 / 4.03 |
  | 100 | -0.72 / -0.73 | -0.59 / -0.55 | 2.17 / 0.08 |
  | 1,000 | -0.35 / -0.37 | -0.31 / -0.19 | 0.98 / 1.67 |
  | 5,000 | -0.39 / -0.33 | -0.30 / -0.66 | 1.23 / 0.83 |
  | 20,000 | -0.05 / 0.14 | -0.22 / -0.62 | 0.76 / 0.37 |

  - **On main the dial shows for the offense on full assignment:** passes and runs both climb from empty to 20,000. That is the setting to demo first: offense learned, defense on today's AI.
  - **Round two so far:** passes and the pass defense are better at 20,000, runs at 5,000 and 20,000 are worse. Its blockers and back have not practiced together yet, so the runs may come back; **RT, look at them before round two replaces round one.**
  - On EPA only, neither climbs step by step (main's passes: -0.51, -0.74, -0.69, then +0.29 at 20,000).
  - With all 22 on, learned runs stay poor at every stage (-0.59 on main, -0.78 round two, at 20,000).
- 09:25 ET "Keeps learning" checked over 600 snaps (600 a case, four cases): no errors, memory flat; an empty back on the inside run (lines only, full assignment) goes from -0.44 EPA in his first 150 to about +0.2 after. Since nobody watches 150 snaps, "Practice 100" goes in beside "Try 100": PR next.
- 09:16 ET #993 merged: "Practice 100", so J can see a man learn in the full play.
- 09:25 ET **For RT and the guide, the same table on `rt-round_two` at 49130658 (the back after the plays, zone taught) and on main at 01afad1e.** Full assignment, zone, seed 1, one side learned and the other today's AI, 100 seeds a play. EPA a snap for the offense:

  | Reps | Learned passes: main / round two | Learned runs, lines only | Learned runs, all 22 | Learned pass defense (lower is better) | Learned run defense, all 22 (lower is better) |
  |---|---|---|---|---|---|
  | 100 | -0.72 / -0.69 | -0.59 / -0.55 | -0.71 / -0.64 | 2.17 / 0.24 | -0.35 / -0.16 |
  | 1,000 | -0.32 / -0.44 | -0.37 / -0.32 | -0.58 / -0.41 | 0.98 / 1.30 | -0.35 / -0.52 |
  | 5,000 | -0.37 / -0.22 | -0.26 / -0.96 | -0.57 / -0.94 | 1.23 / 2.13 | -0.28 / -0.36 |
  | 20,000 | -0.08 / -0.07 | -0.42 / -0.95 | -0.71 / -0.76 | 0.76 / 0.69 | -0.30 / -0.50 |

  - **Round two's offense on runs with only the lines is clearly worse at 5,000 and 20,000** (about 200 snaps a cell). Passes are even at 20,000. Its run defense is a little better with all 22 on; its pass defense is even at 20,000 and worse at 5,000.
  - So by this table round two is not better overall for the offense; the run blockers and the back are the first to keep from main, if you ship by matchup. I have not looked at where the runs go: RT's own table does that.
- 10:00 ET **For the guide: build J's page from `rt-round_two`, and open the full play on 3rd and 4, not 1st and 10.** Walked at a9c7c1e0 (its later commits change only words): the full play upright, all ten plays on every part, empty and 20,000, all six settings, every man's card; sideways every play's first part; the six drills sideways, the sixth still running. Every snap and rep so far ended, no page errors.

  Learned offense v today's AI, full assignment, zone, seed 1, 100 snaps a play. EPA a snap, main / round two:

  | Reps | Passes, 3rd & 4 | Runs (lines only), 3rd & 4 | Passes, 1st & 10 | Runs (lines only), 1st & 10 |
  |---|---|---|---|---|
  | 0 | -1.12 / -1.12 | -2.07 / -2.07 | -0.74 / -0.74 | -1.10 / -1.10 |
  | 100 | -1.12 / -1.12 | -0.77 / -0.82 | -0.72 / -0.69 | -0.59 / -0.55 |
  | 1,000 | -0.74 / -0.57 | -0.76 / -0.75 | -0.32 / -0.44 | -0.37 / -0.32 |
  | 5,000 | 0.07 / -0.10 | -0.64 / **-1.70** | -0.37 / -0.22 | -0.26 / -0.96 |
  | 20,000 | 0.68 / 0.77 | -0.80 / **0.12** | -0.08 / -0.07 | -0.42 / -0.95 |
  | Today's AI | 0.83 | 0.75 | 0.40 | 0.45 |

  - **On 3rd and 4 learning shows on passes step by step, up to about today's AI, on both branches.** On 1st and 10 it hardly does. The job is the line to gain: at 10 yards he almost never makes it, so nearly everything looks worthless to him.
  - **What round two wins:** runs at 20,000 on 3rd and 4 (+0.12 against -0.80). **What looks broken in it:** on 1st and 10, and at 5,000 reps on any down, a back on Full with a learned line stands behind it and loses 2 to 3 yards a run. That is what J would see first if it opens on 1st and 10. With the back alone learned he runs well (7 yards on the inside run, 8 on the toss).
  - Also poor on both: runs with all 22 on.
  - RT's own table says "clearly better: runs"; mine agrees only at 20,000 on short yardage. His drives are not cut at the line to gain and his men are drawn at random; the screen's men are average.
  - Opening on 3rd and 4 is a small fix on main, PR next; RT, please merge main once it lands.
- 10:05 ET #996 merged: the full play opens on 3rd and 4.
- 10:32 ET **For the guide: a branch ready to build J's page from: `rs-page_round_two`** = `rt-round_two` (3823cd73) with main merged in, nothing else. `rt-round_two` itself hasn't taken main since 09:22, so a page built from it opens on 1st and 10, where learning hardly shows and a learned back loses yards. Checked: no conflicts, typecheck, 141 of 144 tests in `test/game/learned` (the three red ones are the three in #995), the demo page builds with the lab on, and Mesh, the inside run and the toss play on it at 20,000 with no page errors. It is for the page only: #995 stays the PR, held for J. For RT: merge main into `rt-round_two` before it goes in.
- **What J should try first in the full play:** Mesh, 3rd and 4, the whole offense up from Empty to 20,000, defense on today's AI, with Try 100 after each step. Then an empty back on the inside run, EPA only, keeps learning on: Practice 100, Try 100.
- **What will look wrong:** a back who stands behind the line at 5,000 reps when his line is learned too; runs with all 22 on; defenders who are worse than today's AI. Upright the men are small, since the whole field is in the picture.
