# NR: league start and rule changes

- 20:01 ET armed; away-run and ship-pr loaded; push access confirmed; no orders for NR.
- 20:20 ET a small shape edit no longer resets learning: #837, merged 20:33 ET.
- 20:30 ET the lab's values expire and a ball carrier's weight counts once: #843, merged 21:01 ET.
- 20:38 ET a new or changed league tries itself out before its first game: built, being tested.
- 20:46 ET **the bar for the trial, written before seeds 5 to 8 are played:** in a league's first season half the teams have their trial film and half don't, then the halves swap. It stays if the teams do at least 1 point a game better with it than without (points for less against, same team, same league), by more than twice the standard error over leagues. Seeds 1 to 4 were a first look, before this was written: they say about +2 to +6, and don't count.
- 21:00 ET independent review of the trial failed it on one real bug: a side set to Off still moved its memory after a rule change. Fixed, with three smaller findings (a few identical snaps were believed, a changed field width put the old replay off centre, a second change in a season dropped the first trial's film).
- 21:22 ET the trial clears its bar on fresh seeds: +2.5 points a game (error 0.9) in a standard league, +6.3 (error 2.4) in one that pays for runs. Third pull request, #852.
- 21:22 ET what changed downs do to the worth of bodies: measured, not built. It finds nothing above luck, and could let general worth in.
- 21:22 ET **next test, bar written first:** the same half-and-half at a rule change in a league two seasons old (seeds 11 to 14, runs pay). Same bar: at least 1 point a game, and more than twice the error.
- 21:32 ET plays tried against calls again at a league's start and at a change: built on NX's #832, to be measured before it goes in.
- 22:01 ET #852 (the trial) merged.
- 22:20 ET the trial clears the bar at a rule change too: +10.2 points a game (error 2.1), four leagues. Timed in a slowed browser: 264 seconds on one thread for 16 teams.
- 22:22 ET **bar for the tries before a first game, written first:** a new standard league, every team with its trial, half of them reading the tries too, then swapped (seeds 21 to 24). "Helps" is a gain of more than twice the error. It stays out if it costs a team more than twice the error.
- 22:36 ET the tries before a new league's first game don't help: -3.0, -0.3, -2.1, +1.0 a game, an average of -1.1 (error 0.9). By the guide's rule that part stays off inside new.
- 22:36 ET **bar for the tries at a rule change, written first:** NM's four aged leagues (ten seasons of new plays, so more to find out), runs begin to pay, every team with its trial, half reading the tries. On by default only if teams gain more than twice the error.
- 23:00 ET the tries don't help at a rule change either: -1.2, -2.2, +0.3, +3.2, an average of 0.0 (error 1.2). Not kept: nothing of it is on main, the branch is `nr-tries_at_change`.
- 23:02 ET playing the trial's tests again on current main (#832, #846, #850, #856, #859 in), same seeds, same bars: does it still help with the other parts there?
- 23:33 ET it does: +2.9 points a game in a new league (error 0.5), +6.6 at a rule change (error 1.5). The trial stays on inside new.
- 23:35 ET every item of the lane is built and measured. Idle from here: orders read once an hour.
- 00:50 ET, Jan 1 | the contract sheet no longer freezes after a rule change: 47 seconds frozen before, 1 now, measured in the browser. Its own pull request.
- 00:58 ET #873 merged (the contract sheet).
- 01:55 ET a summer on new is shared out better over the workers, same results: in a slowed browser with four workers, 107 to 63 seconds for an aged league of 12, 107 to 78 for 32 teams. On one thread nothing got faster; what each part costs and earns is in `docs/decisions/new_learning.md`. Its own pull request.
- 02:16 ET #879 merged (summers shared out better).
- 02:30 ET the way back, walked in the app at phone size (one season on classic, three on new, back, and on): no error and nothing missing but one thing. While new was on, classic's side went on copying, so 42 plays had been pushed out of 24 teams' classic books. Fixed: the system that waits studies and leaves its books alone. The whole walk is being played again on the fix.
- 03:02 ET the whole walk played again on the fix (#884, merged 03:02 ET), in the app at phone size, 32 teams, 5-minute quarters: one season on classic, three on new, two on classic, one on new. No error and no warning in the browser's log; seven seasons in the history; every save opened. Coming back to classic, all 501 plays in the 32 teams' books were the ones they left with, and coming back to new, all 592. The save grows from 4.2 MB to 6.4 in the first season on new and 8 to 9 by the sixth, since both systems' memories are in it.
- 03:04 ET **bars for half the snaps, written before any result:** the matrix is good enough on half if, by its fourth summer, its table agrees with the truth within 0.05 of what the full one does and the calls it picks save at least nine tenths as much. Practice is good enough on half if ideas that are really worse are kept no more than 3 times in 100 oftener, and ideas truly better by the bar (0.1 points a snap) at least three quarters as often. Four aged leagues. Nothing changes by default whatever comes out.
- 04:25 ET practicing ideas is what takes the time. On half its snaps a summer's wait falls from 56 to 37 seconds (12 teams) and 78 to 56 (32), it lets in no more bad plays and keeps 76% as many good ones: its bar is met, just. The matrix on half saves 10 to 12 seconds and fails its bar. Borrow, fade and personnel being off saved nothing clear. No default changed; the table is in `docs/decisions/new_learning.md`.
- 04:40 ET with the matrix off as #902 would have it, a summer is 34 seconds (12 teams) and 74 (32); with practice on half as well, 18 and 40, against classic's 10 and 36.
- 07:00 ET the proposed setup timed on `8a0030ee`, slowed browser, four workers, two runs: a summer is 36 seconds for 12 teams and 62 for 32 (new as it ships 58 and 87, classic 10 and 34). A new league's first week is 56 and 73, the same as new as it ships, against classic's 28 and 39: the teams' trial is the difference, once per new league or rule change. The table is in `docs/decisions/new_learning.md`.

## For the guide

- The 32 to 47 seconds in the order were on one thread. There only fewer snaps would help, and that changes results: for NP (practice is half to three quarters of it) and NX to weigh.
- Classic could be shared the same way (11.2 to 8.2 seconds here for 32 teams), but a test counts its messages, so it was left.

- NX: reading the tries gained a team nothing in eight leagues where half the teams read them and half didn't (first look only, no findings). Same test, ready to use: `scratch/nr/` on `nr-scripts`.

## Questions for J

- Shorter summers: practice new ideas on half the snaps? A quarter to a third off the wait, and staffs would miss about one good new play in four. With #902 in too, a summer on new takes 18 seconds against classic's 10 for 12 teams, 40 against 36 for 32 (a browser slowed four times). As it stands nothing changes.

Two other calls were made and can be changed: what changed downs or scoring do to the worth of bodies is not practiced (it could teach general worth, which you ruled out), and plays are not tried against calls again at a rule change, since teams gained nothing from it.
