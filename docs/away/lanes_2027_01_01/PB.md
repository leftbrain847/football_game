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
- 02:00 ET | The guide's 01:55 order: the same leagues with new's half at Coaches 2.0. The rule for reading them was committed to `pb-mixed_leagues` first.
- 02:45 ET | Done, no failures. Seeing more film is the answer. Below.
- 02:55 ET | The guide's 02:55 order: the same leagues at Coaches 1.5. The rule was committed to `pb-mixed_leagues` first.
- 03:39 ET | Done, no failures. Below.
- 04:41 ET | The guide's 03:55 order: one 32-team league, seed 14, at Coaches 1.0 and 2.0, six seasons. The guide's rule was copied to `pb-mixed_leagues` first.
- 05:29 ET | Done, no failures. Below.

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

### New's half at Coaches 2.0: now it beats classic

`bfdfd717`, the same eight pairs of leagues, mine (14 to 17) and NM's (11, 12, 13, 2027), all finished. At 2.0 every league game counts like a staff's own, about what classic's staffs see. Nothing else differs.

| New's points a game less classic's | Coaches 1.0 | Coaches 2.0 | Change, same seeds |
| --- | --- | --- | --- |
| All five seasons | -1.3 ± 0.5 | **+2.2 ± 0.4** (every pair ahead, 1.3 to 3.9) | **+3.5 ± 0.6** |
| Seasons 4 and 5 | -2.0 ± 0.6 | +2.5 ± 0.8 | +4.6 ± 1.0 |
| My four alone, five seasons | -1.1 ± 0.3 | +2.0 ± 0.5 | +3.1 ± 0.4 |

- **By the guide's rule, seeing less film is why new trails at 1.0.** The change is about six times its error. So it is the price of the slider, not a fault in practice or play choice.
- **By NM's bar, new at 2.0 is better than classic**: more than 1.5 points a game and more than twice the error, counted by pair or by league (± 0.8).
- **Which side of the ball** (seasons 4 and 5, all games, all eight pairs; corrected 02:55 ET, an earlier version misread its own numbers). At 1.0 the gap is new's offense: it scores 24.9 against classic's 27.7, and allows about the same, 26.0 against 26.6. At 2.0 its offense has nearly caught up, 25.9 against 26.6, and its defense is the better one, 24.6 allowed against 28.0. These are all games, so each half's own games against itself are in them too.
- **So my guess was wrong.** I had put it on new's thinner books. At 2.0 my leagues' new teams still hold fewer different new plays than classic's (13 against 16), and they win anyway.
- **What it doesn't say:** that 2.0 is the right default. In a mixed league new's half plays against staffs who see everything; in a league all on 1.0 nobody has that edge. How scoring climbs and how alike books get at 2.0 is NS's table. For one player switching his whole league to new, 1.0 is fair to every team in it.

### New's half at Coaches 1.5: level with classic

`bfdfd717`, seeds 14 to 17, the same four pairs at all three settings. Four pairs only.

| New's points a game less classic's | 1.0 | 1.5 | 2.0 | 1.0 to 1.5 | 1.5 to 2.0 |
| --- | --- | --- | --- | --- | --- |
| All five seasons | -1.1 ± 0.3 | +0.7 ± 0.3 (0.1, 0.9, 1.3, 0.5) | +2.0 ± 0.5 | **+1.8 ± 0.3** | +1.3 ± 0.6 |
| Seasons 4 and 5 | -2.1 ± 0.5 | -0.3 ± 0.3 | +2.6 ± 1.5 | +1.8 ± 0.2 | +2.9 ± 1.6 |

- **The guide's question, does 1.5 give at least half of 2.0's move? Yes over five seasons:** 1.8 of 3.1, and six times its error. It is a little over half (58%), not "most", and four pairs can't tell 58% from 50%.
- **In seasons 4 and 5, no:** 1.8 of 4.7, under half. What 2.0 adds there varies a lot from seed to seed (-0.5 to 7.1).
- **Against classic, 1.5 is no clear difference** by NM's bar.
- **Plays:** new's six teams hold 12 different new plays against classic's 16, and 5.7 a team against 7.2. New plays are 50% of snaps in season 5 (44% at 1.0, 53% at 2.0).
- **Points a game:** 40 in seasons 1 and 2, 52 in 4 and 5 (43 and 51 at 1.0; 42 and 55 at 2.0).

## 32 teams, seed 14 (for NF's table)

`bfdfd717`, every team on new, NS's script, six seasons. The guide's rule: 2.0 is better for 32 teams if seasons 4 to 6 score at least 5 points a game less than at 1.0, by more than twice the error, with no fewer different plays.

| Seed 14 | Points a game, seasons 1-2 | Seasons 4-6 | New plays' share, 4-6 | Different plays in the books after 6 |
| --- | --- | --- | --- | --- |
| Coaches 1.0 | 43 | 55.4 | 42% | 70 |
| Coaches 2.0 | 43 | 58.9 | 58% | 55 |

- **Seed 14 goes the other way:** 2.0 scores 3.5 more, with fewer different plays.
- **All five seeds (11, 12, 13, 14, 2027), as pushed by 05:30 ET:** 2.0 scores 3.3 ± 3.1 less in seasons 4 to 6. That misses the bar. Nearly all of it is seed 2027 (47 against 62); the other four average 0.3 less. Different plays: 4.4 ± 3.6 fewer.
- **1.5, four seeds (11, 12, 13, 2027):** 0.9 ± 1.3 more points. It misses the bar too.
- **So 1.0 stands at 32 teams.** NF owns the table; this is the same arithmetic on the lines the lanes pushed (`scratch/pb/tables_big.txt` on branch `pb-mixed_leagues`).

## Questions for J

None open. The 74-yard kick in the snow (#741) is settled: J, 2026-12-31, 19:46 ET, "Idc about the long 74 yard snow fg. It genuinely could go in 1:8.5 times". Kicks stay as they are.
