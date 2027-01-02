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
