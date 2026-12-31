# KN: the kneel and the spike

- 23:45 PT | started; #606 is on main, no KN order
- 00:05 PT | both plays built in the engine, off; goldens and the 138 related tests pass
- 00:20 PT | #619 merged: both plays are in the engine, nothing calls them yet
- 00:25 PT | computer teams' rules built, off; your Kneel card built on kn-your_kneel (to be held); measuring what each is worth on 400 games
- 00:55 PT | #632 open: computer teams, off. An independent review found two real faults before the switch: a spike under a "ball on the ground is a turnover" rule gave the ball away, and with 5 or 6 downs a team could start kneeling and not be able to finish. Both fixed, each with a test that fails on the old code
- 01:20 PT | the switch-on is built on kn-clock_plays_on, to be held: two results and the stamp move, everything returns with the switch off (long check included)
- 01:20 PT | measured on 480 games: kneeling changes no winner (153 of 153 won either way), spike +0.08 ± 0.18 points, kicking at once +0.73 ± 0.56
- 01:24 PT | #632's first run failed one test that is not its doing: `test/league/clock_presets.test.ts` ("play one clock") took 32.9 s against a 30 s limit. Same time with and without the change here; on main it has taken 29.99 s in a green run
- 02:27 PT | #673 (computer teams on) and #674 (your Kneel card, a real spike) open, both held for J
- 02:53 PT | #674: two reviews found its card untrue before halftime, under house rules and where it leaned on fourth down; fixed, 167 of 167 counts come true over 160 league games
- 03:26 PT | #632's only reds are `clock_presets` and `league_run` running out of time; left red by the 01:55 order
- 04:24 PT | #674 green. #673 had two real reds: teams practicing a rule change were spending practice on kneels (fixed, they are passed over), and the weather count (kneels are on no film)

## For the guide

- FC: `test/league/clock_presets.test.ts` sits on its 30 s limit (15 to 30 s on GitHub's runners, main included) and will fail any pull request that draws a slow one. Its time goes on starting six league years. No limit touched here.

## Questions

- Should computer teams kneel and spike? Recommend yes: it changes nobody's chance of winning that I can measure, and a finished game looks finished. Default taken: built, held.
- #673 moves one practice test to another league (a hurdle rule: learned in 14 of 16 leagues with the kneel, 15 of 16 without; the test's league is now one of the misses). Recommend yes. Default taken: held with the PR.
