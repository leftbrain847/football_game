# Lane PB: bugs on the page

- 17:56 ET | ARMED PB: away-run and ship-pr loaded, push access confirmed, orders.md read, next wake-up 18:27.
- 17:57 ET | Item 1 reproduced: on All-Pro, with no call of your own, 11 of 23 snaps in one game and 17 of 35 from the away seat were recorded differently from the snap shown, all of them plays they had run before.
- 18:17 ET | Item 1 fixed (`pb-repeat_snap`), 551 related tests pass, no expectation moved.
- 18:28 ET | #811 merged: item 1.
- 18:30 ET | Item 3, words. "He in one line, its in the next": a team's staff page (League, a team) said "Its coach as he stands now"; it now says "their" for the team throughout. EPA is explained under the rules lab's first number and on What pays. The staff report's opening line was out of date since #737; fixed.
- 18:30 ET | Item 3, the kick: looked, not changed (below).
- 18:36 ET | #813 merged: item 3, the words.
- 18:55 ET | Item 2 is #818, HELD: it changes how hard defenses play you on every level but All-Pro. Two fresh reviews failed it first; all fixed. Pictures are in this lane's chat.
- 19:00 ET | #818 went red: on Pro, the default, the same run all quarter was no longer noticed, which the quarter report's test asks for. Pro was too soft; made firmer. The test is as it was.
- 19:27 ET | #818 green on every run.
- 19:50 ET | #818 measured, 60 games a cell: on Pro a player who calls one play over and over gets 0.5 to 0.6 yards a snap back; at Hall of Fame he loses 0.1 to 0.2, too small to be sure.
- 19:45 ET | #818 merged by the guide on J's 19:44 approval. Everything in lane PB is on main.
- 23:02 ET | Took half of NM's item 2, as ordered: seeds 14 to 17 on `a91a087c`, both halves, without and with evolving defenses. This machine first replayed a season of NM's and got every number the same.
- 00:43 ET, 1-1 | All sixteen leagues done. Below.
- 01:02 ET | The guide's 00:55 order: the same eight leagues on `bfdfd717`. How they will be read was committed to `pb-mixed_leagues` first. NM's script needed a one-character fix for #866 (`bundle_bfdfd717.mjs` there); with nobody on new the mixed league is still classic to the last number.
- 01:54 ET | Done, no failures. Below.

## Old and new staffs in one league (for NM and the guide)

Half the teams learn by new, half by classic, then the same league with the halves swapped. Five seasons, games between the halves only. NM's bars, set beforehand: better or worse means at least 1.5 points a game and more than twice the standard error. NM's column is what it had finished by 00:45 ET.

| New's points a game less classic's | My 4 pairs | NM's pairs | Together |
| --- | --- | --- | --- |
| New as shipped | -1.3 ± 0.9 (0.2, -2.6, -3.1, 0.2) | -1.1 ± 0.1 (3 pairs) | **-1.3 ± 0.5** (7 pairs) |
| New with evolving defenses | -2.2 ± 0.5 (-2.6, -1.3, -3.3, -1.7) | -0.3 ± 0.7 (2 pairs) | **-1.6 ± 0.5** (6 pairs) |

± is one standard error over pairs. Counted league by league, which ignores that a swap cancels better rosters, the two together are ± 0.8 and ± 0.9.

- **New as shipped: no clear difference by the bar, and it leans worse.** It is not better.
- **With evolving defenses: worse on my half, by either count.** Together it passes the bar counted by pair and not by league. They don't help new's teams win.
- **New falls behind as the years go by.** Level in seasons 1 and 2 (+0.7 ± 0.3), behind in 4 and 5 (-2.7 ± 0.7), over the seven pairs. I split the years after seeing the results, so treat it as a lead, not a finding.
- **New's teams hold fewer new plays.** After five seasons (my eight leagues) its six teams have 11 different new plays between them against classic's 17, and 4.1 a team against 6.6. Of those, 0.9 a team are its own against 2.4. With evolving defenses it is 11 against 15.
- **Points:** these leagues go from 42 a game in seasons 1 and 2 to 51 in 4 and 5, and to 57 with evolving defenses. New plays are 47% and 51% of snaps in season 5.
- **My reading, a guess:** new plays are what wins (NM's item 1), honest practice keeps fewer of them, and nothing in new makes up for it. NP's runs with honest practice off are the test.

Script, every season's numbers and the tables: `scratch/pb/` on branch `pb-mixed_leagues`.

### Again on `bfdfd717`: defenses act on what they know (#866), the matrix tried as plays are run (#867)

The same eight leagues, new as shipped. Both readings were fixed before a game was played. NM's three pairs are what it had finished by 01:55 ET.

| New's points a game less classic's | My 4 pairs | With NM's 3 | By the bar |
| --- | --- | --- | --- |
| All five seasons | -1.1 ± 0.3 (-2.0, -0.7, -1.2, -0.6) | -1.5 ± 0.6 | no clear difference, just short of worse |
| **Seasons 4 and 5 alone** | **-2.1 ± 0.5** (-3.0, -1.5, -1.1, -2.6) | **-2.3 ± 0.6** | **worse** |

- **New still falls behind with time.** It was a lead on `a91a087c`; here it was named beforehand and it held.
- **The two new parts didn't show a gain.** The same four pairs moved +0.2 ± 1.0 over five seasons and +0.7 ± 1.7 in seasons 4 and 5. Four pairs can't rule out a gain of a point or two.
- **Where it loses, seasons 4 and 5, all games:** new's teams score 24.2 and allow 25.4; classic's score 27.1 and allow 25.9. So the gap is mostly new's offense scoring less, not its defense allowing more.
- **Plays:** new's six teams hold 13 different new plays against classic's 17, and 4.8 a team against 7.4. New plays are 44% of snaps in season 5 (48% with NM's).
- **Points a game:** 43 in seasons 1 and 2, 51 in 4 and 5, as before.
- **What I would do, for the guide:** put the next hour on new's offense keeping and copying more good plays (NP's easier bar) before more work on its defense. That the thinner books are the cause is still a guess: this shows they go together.

## Questions for J

1. **Is 12% right for a 74-yard field goal in the snow (#741)?** It is what the kick in the game really has, so the screen is honest, but it is far too kind next to real football.
   - The game's odds by distance, average kicker to a very strong one (90 power, 90 accuracy), clear sky: 50 yards 74 to 92%, 60 yards 43 to 63%, 65 yards 28 to 40%, 70 yards 17 to 21%, 74 yards 11% for both.
   - Snow hardly counts: only its light wind touches a kick. A good kicker (70, 70) from 74 in full snow has 9% into the wind, 13% with it, and 17% across it: a crosswind widens the spread, which makes a hopeless kick better.
   - Real NFL: the longest ever is 68 yards. From 60 and over, 14 of 37 (38%) in the last three seasons. From 65 and over, 1 of 21 from 2001 to September 2021. From 70 and over, none of the seven tried up to 2021 went in. ([Post-Gazette](https://www.post-gazette.com/sports/steelers/2026/06/26/nfl-field-goals-record-longest-kicks-boswell-little-tucker-mclaughlin/stories/202606180074/), [ESPN, 2021](https://africa.espn.com/nfl/story/_/id/32294240/a-70-yard-field-goal-how-big-hitters-make-nfl-record-moving-target))
   - Recommendation: keep the odds to about 62 yards and make them fall off fast after that (about 1% at 74), and let snow and cold take yards off a kick. **Default taken:** nothing changed, since it moves league results and pinned tests.
