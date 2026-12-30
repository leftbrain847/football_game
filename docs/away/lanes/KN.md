# KN: the kneel and the spike

- 23:45 PT | started; #606 is on main, no KN order
- 00:05 PT | both plays built in the engine, off; goldens and the 138 related tests pass
- 00:20 PT | #619 merged: both plays are in the engine, nothing calls them yet
- 00:25 PT | computer teams' rules built, off; your Kneel card built on kn-your_kneel (to be held); measuring what each is worth on 400 games
- 00:55 PT | #632 open: computer teams, off. An independent review found two real faults before the switch: a spike under a "ball on the ground is a turnover" rule gave the ball away, and with 5 or 6 downs a team could start kneeling and not be able to finish. Both fixed, each with a test that fails on the old code
- 01:35 PT | the switch-on is built on kn-clock_plays_on, to be held: two results and the stamp move, everything returns with the switch off (long check included)
- 01:35 PT | measured on 480 games: kneeling changes no winner (153 of 153 won either way), spike +0.08 ± 0.18 points, kicking at once +0.73 ± 0.56

## Questions

- Should computer teams kneel and spike? Recommend yes: it changes nobody's chance of winning that I can measure, and a finished game looks finished. Default taken: built, held.
