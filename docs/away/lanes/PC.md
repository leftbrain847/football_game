# PC: player cards and coaches

- 18:08 ET, 12-31 | Armed: away-run and ship-pr loaded, push access confirmed, no orders for PC.
- 18:45 | Merged #812: a new league's made-up draft picks are one draft a year, and a full draft's pick stays on the man.
- 18:46 | #815 open, held for J: the line under his name that says where he was drafted, and as what.
- 18:58 | #819 open, held for J: kickers' and punters' numbers on Roster.
- 19:10 | Former players who coach, rebuilt on today's main and switched off. A fresh reviewer found nothing that moves with it off, and four bugs with it on; all fixed.
- 19:20 | #827 open, held for J: kicks count in league games. Every moved pin gives back its old value once the kicking entries are taken out.
- 19:38 | #823 merged (the coaches, switched off). #830 open, held for J: the switch-on.
- 20:10 | J approved #815 and #819 (19:44); both are in.
- 20:10 | #830 went red: three existing tests compare whole leagues, and the rule had put "your team" into the league itself. Your team now goes to the summer directly; those tests pass untouched.
- 20:43 | #839 merged: your team goes to the summer directly.
- 20:51 | #847 open, held for J: a saved season may be 1.2 KB bigger, for the four kicking boards. #827 stays red on that one test until it is in.
- 21:05 | #830 brought up to date, with four real seasons played with and without coaches: nothing that can be told from luck.
- 21:15 | Built on `pc-who_teaches`, to be held for J: the card says why he passes down as much as he does.
- 22:30 | #847 closed: the kicks are stored smaller in #827 instead, and the size limit stays as it was. #854 (why he passes down as much as he does) and #827 green, held.
- 02:31 ET, 1-1 | On J's 01:57 go: #827, #830 and #854 are in. #830's pin was worked out again on top of #827 and proved both ways.
- 04:40 | Pictures for J's page, from a league really played (12 teams, 13 seasons, every snap): [kicking leaders](https://raw.githubusercontent.com/leftbrain847/football_game/de919ea2648aab93bb24b80f8f3664bf8a65fdde/real_kicking_leaders.png), [a staff with a former player as head coach](https://raw.githubusercontent.com/leftbrain847/football_game/de919ea2648aab93bb24b80f8f3664bf8a65fdde/real_staff.png), [his page](https://raw.githubusercontent.com/leftbrain847/football_game/de919ea2648aab93bb24b80f8f3664bf8a65fdde/real_coach_page.png). First hire after season 6, first head coach after season 11.
- 04:45 | Playing 32-team leagues at Coaches 1.5, seeds 12 and 13, on `bfdfd717`, for NF's table. Season lines on branch `pc-big_leagues`, `scratch/ns/results_big/`.
- 05:10 ET, 1-1 | Both 32-team leagues at Coaches 1.5 finished (`bfdfd717`, six seasons). Points a game in seasons 4 to 6: seed 12, 51.2; seed 13, 53.8. The table is NF's.
- 07:25 | **A league saved on Classic stays Classic in the test build, and plays the same** (order of 06:25). In the app at 390 px: a 32-team franchise made and simmed for a season on main (`5978f9725`), its save opened in the same browser storage by `nx-all_held` (`567619f08`, cut from that very main). League rules says [Classic](https://raw.githubusercontent.com/leftbrain847/football_game/073b7bd2332f3208a087a46a2ba6e4b0ddf606fe/classic_on_test_build.png). Then both builds played on, two summers and a season: the two exported saves (5.8 MB) differ in one value, the time they were saved. The same again for a save taken two weeks into a season, exported from main, imported into the test build and played a week further. No page errors on either, no bugs found. One league, standard rules, the summers left to the staff.

## Questions for J

1. (Answered 1-1, 01:57: #830 is in.) Former players go on to run sides and teams.
2. Should hard work and years in the league also decide how much a man passes down, beside leadership? Built, both at 0. At a quarter each a lesson is worth 13% more and the league is no different that we could measure. Recommend yes, later: it moves a pinned result for a small effect. Default taken: 0.
3. A kicker's or coach's numbers start the day these switches go on; older seasons aren't filled in. Recommend leaving it so, and saying so on the page, as it does now.
4. Is 7,500 bytes still the right limit for an old season in a save? The test's one small league passes by 46 bytes; of 30 seasons in six such leagues, 7 were over before kicks were counted and 19 are now. No save breaks. Default taken: left alone.
