# NM: why scoring climbs

## For J: the answer, in one table (08:00 ET, January 1)

Classic is today's game. "New as it ships" is the new learning as it stands on main. "The proposed setup" is new with the two held changes: the matrix off (#902) and offenses acting on their film as defenses do (#914). Eight leagues each, the same eight, twelve teams, ten seasons, both sliders at 1.0, one build (`8a0030ee`). Points are both teams' together.

| | Classic | New as it ships | The proposed setup |
| --- | --- | --- | --- |
| Points a game, seasons 1 and 2 | 43 | 42 | 43 |
| Points a game, seasons 8 to 10 | 66 | 59 | 61 |
| **The climb** | **23** | **17** | **17** |
| Climb less than classic's | | 7 ± 4 | 6 ± 3 |
| Snaps from new plays, seasons 8 to 10 | 80% | 52% | 68% |
| Different plays in the league after ten seasons | 55 | 38 | 37 |
| Against classic teams in one league, points a game | | **-1.7 ± 0.7, worse** | -0.2 ± 0.7, level |

1. **Scoring still climbs on all three.** Nothing built tonight stops it. The bar, written before any result, was 10 points less climb and more than twice the error; neither setup meets it.
2. **New probably climbs somewhat less than classic.** On this build neither gap is quite twice its error. On the midnight build, with eight leagues as well, it was 7 ± 2. New ends lower in seven leagues of eight, the proposed setup in six.
3. **The proposed setup looks like the better of the two new ones.** Shipped new loses to classic head to head, by the bar written beforehand. The proposed setup is level with it. Seed against seed the proposed setup does 1.5 ± 0.7 points a game better than shipped new, right at twice its error, so nearly shown and not quite. It scores and climbs about the same (2 ± 3 and 1 ± 2 apart), with more new plays on the field (68% of late snaps against 52%, a gap of 15 ± 4).
4. **New costs variety:** about 37 different plays in a league after ten seasons against 55.
5. **Why it climbs:** new plays. With none drawn up the climb all but stops (3 points), and they gain about 3.7 yards more a snap than the opening passes even against a defense that knows them. The defense has a call that stops most of them, a different one for different plays.

Each league, points a game in seasons 8 to 10 (seeds 11, 12, 13, 14, 15, 16, 17, 2027):
- Classic 62, 60, 61, 67, 63, 75, 61, 81
- New as it ships 53, 42, 73, 57, 58, 67, 57, 62
- The proposed setup 54, 57, 69, 65, 52, 60, 66, 62

Whose leagues: classic NM; the proposed setup PL (11, 12, 13, 2027) and PD (14 to 17); new as it ships NM (11, 12, 13, 2027) and PD (14 to 17). PD played classic 14 to 17 too, and every number matched NM's. Head to head, all on the same build: NM for shipped new, NE and ND for the proposed setup, 16 leagues and about 2,800 games each; the error is over leagues. Shipped new's loss is all offense, 1.8 ± 0.4 points a game behind classic's; its defenses are level. How long summers take is in NR's log.

## Log

- 17:50 ET, 12-31 | ARMED NM: skills loaded, repo and push access confirmed, orders.md read, wake-ups every 30 minutes.
- 17:51 ET | Item 1 started: 16 leagues, two at a time, on the machine this lane runs on. No game code is touched.
- 19:10 ET | Two leagues a row done. Invention is what climbs. Early table below.
- 19:25 ET | Tried the new plays one snap at a time in both control leagues: they are better plays, and the defense has calls that stop them.

- 20:13 ET | Sixteen leagues done; item 1's table below. Classic on today's main plays the same two seasons, to the last number, as before the new system landed.
- 20:35 ET | Started whole leagues on the new system as it stands at `a8dfe600` (each team's own film, and the matrix; practice, personnel, borrowing and fading not in yet). An early look only: it runs again once those land.

- 21:00 ET | **Early warning:** the new system as it stood at 20:00 ET climbs more than classic, not less (two leagues). See item 2.
- 21:10 ET | Mixed leagues started on `51f4eca8`: half the teams on new, half on classic.

- 21:44 ET | Mixed leagues on `51f4eca8` done, eight of them: no clear difference between old and new so far.
- 21:44 ET | Started whole leagues on what is about to land: main at `87e39112` joined, on this machine only, with the open branches for practice (`2d40118f`), fading (`b6d1817c`), the league's trial (`2a5d470c`) and evolving defenses (`03cb31cb`). Not in it: `nx-threads` and personnel. Two kinds: new, and new with evolving defenses on.

- 22:45 ET | Two leagues each on the joined build: below. Stopped there, because every part is now on main.
- 22:55 ET | On `a91a087c` (all parts in) a league with nobody on new is still today's classic, to the last number, over two seasons. Started on it: whole leagues on new, the four usual seeds, ten seasons; then the same eight mixed leagues, without and with evolving defenses.

- 23:40 ET | **The four whole leagues on new, everything merged, are done: scoring still climbs, 17 points against classic's 24.** That is under the bar. First table below. The sixteen mixed leagues are playing.

- 01:10 ET, 1-1 | By the guide's order, `a91a087c` stops here: seeds 11, 13 and 2027 are done, seed 12 is not played on it. The same eight mixed leagues start on `bfdfd717` (defenses act harder on what they know, and the matrix tries plays as they are really run). **Written before it starts:** the same bar as before, and seasons 4 and 5 are also read on their own, by the same bar. Evolving defenses are skipped.

- 01:50 ET | The mixed leagues on `bfdfd717` are done: new is not better, and it is **its offenses** that lose the points. Section below.
- 01:52 ET | By the guide's order: the same mixed leagues with new's half at Coaches 2.0, seeds 11, 12, 13 and 2027. Written first: if the gap to classic is smaller at 2.0 than at 1.0 by more than twice the error, seeing less film is why.

- 02:50 ET | **At Coaches 2.0, new beats classic head to head, and passes the bar.** Section below.
- 02:50 ET | Started: whole leagues on new at Coaches 2.0, the four usual seeds, ten seasons, `bfdfd717`. Written first: the same bar as item 1, and new plays' share and the number of different plays beside the points.

- 03:28 ET | The four whole leagues at Coaches 2.0 are done: section below, raw lines in `scratch/nm/results_c2_bfdfd717` for NS's table.
- 03:35 ET | Started: classic and new (Coaches 1.0) in four more whole leagues, seeds 14 to 17, ten seasons, `bfdfd717`. Four leagues a row left ± 4 on the number J reads first; eight will narrow it. **Written first:** the same bar as item 1, over all eight seeds, with NX's leagues at 1.0 for the first four.

- 05:00 ET | Eight seeds of classic against new are in: the first table below. New climbs less for sure, and still climbs.
- 05:15 ET | Started on `8a0030ee`: **new as it would be if J says yes to every recommendation standing now** (the matrix off, honest practice off, offenses acting on their film too), Coaches 1.0. Mixed leagues first, seeds 11, 12, 13 and 2027, five seasons; then the same four as whole leagues, ten seasons. Classic is the same there, to the last number, over two seasons. **Written first:** the same bars. Head to head: better or worse at 1.5 points a game and twice the error. Whole leagues: less climb than classic by 10 and twice the error is settled; and if it climbs more than new as shipped by over twice the error, that is the price of those yeses and gets said first.

- 05:46 ET | The mixed leagues of "yes to everything" are done: table below. Its whole leagues are not played, because strict practice stays and the guide's proposed setup (05:10 ET) is a different one: matrix off, offenses acting, **practice strict**.
- 05:56 ET | **Classic on `8a0030ee` is not the same league for ten seasons.** Seed 14 is the same through season 7 at least, seed 2027 through season 6, then it drifts (71 points a game against 75), most likely from former players taking coaching jobs (#830, a guess). So all eight classic leagues are being played again on `8a0030ee`, for PL's and PD's leagues to be set against. Results as they finish: `scratch/nm/results_classic_8a0030ee`.

- 06:30 ET | For the 10:00 table, new **as it ships** is also played on `8a0030ee`, all eight seeds, after classic: borrowing, fading and personnel went off by default since `bfdfd717`, so the older leagues can't stand in for it. Then all three setups are on one build.

- 08:00 ET | The one table for J is at the top of this file: classic, new as it ships and the proposed setup on one build, eight seeds each.

- 08:05 ET | One gap left in that table: head to head, shipped new was played on an older build than the proposed setup. Started the same eight seeds of shipped new against classic on `8a0030ee`. Written first: the same bar, and shipped new and the proposed setup are called different only past twice the error, seed against seed.

- 09:36 ET | Shipped new against classic on `8a0030ee`, eight seeds, is done and in the table at the top. It is worse than classic by the bar (-1.7 ± 0.7). The midnight build had said -1.3 ± 0.6, just short.
- 09:40 ET | Lane NM's queue is done. Nothing held, nothing waiting for a yes. Hourly wake-ups from here.

## New with the matrix off, honest practice off and offenses acting on film (05:46 ET, `8a0030ee`)

Against classic in one league, four seeds, both halves, five seasons, 1,373 games. Not the proposed setup: practice is off here.

| Points a game, new less classic | 11 | 12 | 13 | 2027 | Average |
| --- | --- | --- | --- | --- | --- |
| This mix | -0.2 | -0.2 | -1.0 | -1.6 | **-0.8 ± 0.9** |
| New as shipped on `bfdfd717`, same seeds | -4.5 | -0.3 | -1.6 | +0.4 | -1.5 ± 1.0 |

- **No clear difference from classic,** and the error is too wide to call it better than new as shipped.
- **It trades one side for the other.** Its offenses are 0.3 ± 0.5 behind classic's, where shipped new is 1.7 ± 0.9 behind on these seeds. Its defenses allow 0.4 ± 0.3 more than classic's, where shipped new allows 0.2 ± 0.5 less. By seasons 4 and 5 its offenses are behind again, 1.4 ± 0.4.

## The same question on the midnight build (05:00 ET, `bfdfd717`, eight leagues a side)

Classic and new, twelve teams, ten seasons, seeds 11 to 17 and 2027, Coaches and Players at 1.0. New's first four leagues are NX's, the other four this lane's. Classic plays the same on every build used.

| | Seasons 1-2 | Seasons 8-10 | Climb | New plays' share, late | Different plays at the end |
| --- | --- | --- | --- | --- | --- |
| Classic | 43 | 66 (59 to 83) | 24 (13 to 38) | 81% | 46 to 67 |
| New | 41 | 58 (43 to 74) | 16 (6 to 34) | 52% | 24 to 46 |
| Gap | | **9 ± 2 lower** | **7 ± 2 less** | | |

- **New climbs less, and that is now sure. It does not settle.** The gap is four times its error, and the climb is smaller in seven leagues of eight. But the bar written first was 10 points, and it is 7. Scoring on new still rises about 16 points a game over ten seasons.
- **Scoring ends lower in all eight,** by less than a point in one and up to 16 in another.
- **The price is variety:** half the late snaps come from new plays against four fifths, and a league ends with about 33 different plays against 57.

## Whole leagues at Coaches 2.0 (03:28 ET, `bfdfd717`)

Four leagues, ten seasons, against classic from the same seeds (11, 12, 13, 2027).

| | Seasons 1-2 | Seasons 8-10 | Climb | New plays' share, late | Different plays at the end | Two teams' books alike |
| --- | --- | --- | --- | --- | --- | --- |
| Classic | 43 | 67 (62, 63, 59, 83) | 24 (23, 22, 13, 38) | 79% | 53, 54, 62, 61 | 33 to 48% |
| New, Coaches 2.0 | 39 | 55 (47, 58, 56, 59) | 16 (7, 21, 14, 22) | 59% | 41, 30, 38, 45 | 46 to 66% |

- **Still not settled by the bar:** the climb is 8 ± 5 less, and the bar is 10 and twice the error.
- **Scoring ends lower in all four leagues, by 12 points on average.** Here better defense is part of it, going by the head-to-head leagues below; fewer new plays is the other part. They aren't separated.
- New at Coaches 1.0 on the same build is NX's run; the three settings side by side are in NS's log.

## At Coaches 2.0 new beats classic (02:50 ET, `bfdfd717`)

The same mixed leagues, seeds and build; only new's half sees more: every league game counts like its own, which is what classic's half sees. Error over leagues, as the bar asks.

| New's points a game less classic's | Coaches 1.0 | Coaches 2.0 | 2.0 less 1.0 (error over pairs) |
| --- | --- | --- | --- |
| NM's seeds 11, 12, 13, 2027 | -1.5 ± 1.0 (-4.5, -0.3, -1.6, +0.4) | **+2.5 ± 1.1** (+1.5, +3.1, +3.9, +1.3) | +4.0 ± 1.2 |
| With PB's 14, 15, 16 (its 17 is still playing) | -1.4 ± 0.7 | **+2.1 ± 0.9** | **+3.5 ± 0.7** |
| Those seven, seasons 4 and 5 | -2.0 ± 0.6 | +2.0 ± 0.9 | +3.9 ± 0.9 |

- **New is better at 2.0, by the bar written before any of this:** at least 1.5 points a game, more than twice the error. New's teams won 55% of 2,456 games, and all seven pairs come out ahead.
- **Seeing less film is why new lost at 1.0.** The gap moves by 3.5 points, five times its error, in the same direction in all seven pairs. By the guide's rule that is the price of the slider, not a fault in new's parts.
- **Given the same film, new's defenses are clearly better than classic's:** they allow 2.7 ± 0.3 points a game less, and 3.5 ± 0.4 less by seasons 4 and 5. At 1.0 that gain was hidden by thin film.
- **New's offenses are still a little behind,** 0.7 ± 0.4, and 1.6 ± 0.7 by seasons 4 and 5. Fewer new plays kept is the likely reason (NP).
- **Not shown here:** whether scoring settles at 2.0 in a whole league. These mixed leagues still rise, from 42 points a game to 54 in season 5, against 55 at 1.0. The whole leagues are playing now.

## Which side of the ball loses the points: new's offenses (01:50 ET)

Mixed leagues hold all four pairings: new and classic offenses against new and classic defenses. Each league is counted with its swap, so better rosters cancel. NM's and PB's seeds together. The split by side was thought of after the head-to-head results, so it has no bar of its own; the errors are over pairs.

| Points a game a team, new against classic | New's offense scores | New's defense allows |
| --- | --- | --- |
| `a91a087c`, 7 pairs, five seasons | -1.2 ± 0.6 | +0.1 ± 0.2 |
| `bfdfd717`, 8 pairs, five seasons | **-1.7 ± 0.4** | -0.4 ± 0.2 |
| `bfdfd717`, seasons 1 to 3 | -0.8 ± 0.5 | 0.0 ± 0.2 |
| `bfdfd717`, seasons 4 and 5 | **-2.9 ± 0.5** | -0.9 ± 0.4 |

- **New's offenses fall behind, in every one of the eight pairs, and further each year.** By seasons 4 and 5 they score about 3 points a game less than classic's against the same defenses.
- **New's defenses are about as good as classic's, a little better on the newer build.** Acting harder on what they know may be worth about a point a game by seasons 4 and 5. Everything built before it shows nothing.
- **So the smaller climb on new is mostly weaker offenses, not better defenses.** That is the trade the guide ruled out as a win at 23:55.
- **Likeliest cause, still a guess:** fewer new plays kept and copied. On `51f4eca8`, before honest practice landed, new's offenses were 0.8 ± 0.6 behind over four pairs, and not further behind in seasons 4 and 5 (0.5 ± 1.0). NP's runs with the easier bar are the test, and Coaches 2.0 is the test of copying.

Head to head on `bfdfd717`, points a game for new less classic, error over leagues as written beforehand:

| | NM's four seeds (11, 12, 13, 2027) | With PB's four (14 to 17) | By the bar, all eight |
| --- | --- | --- | --- |
| Five seasons | -1.5 ± 1.0 (-4.5, -0.3, -1.6, +0.4) | -1.3 ± 0.6, 2,810 games | no clear difference |
| Seasons 4 and 5, the split written before these were played | -2.0 (-5.3, -0.1, -2.2, -0.4) | **-2.1 ± 0.5**, 1,111 games | **worse** |

New's teams won 46% of all those games and 44% in seasons 4 and 5.

## The same on an older build (23:40 ET, `a91a087c`, four leagues a side)

Every part that was on main at 22:40 ET, defaults as shipped inside new: coaches 1.0, players 1.0, evolving defenses off. Four leagues, ten seasons each, against the same four on classic.

| | Seasons 1-2 | Seasons 8-10 | Climb (seeds 11, 12, 13, 2027) | Points a drive, early and late | New plays' share of snaps, late |
| --- | --- | --- | --- | --- | --- |
| Classic | 43 | 67 | 24 (23, 22, 13, 38) | 1.94, 2.97 | 79% |
| New | 42 | 59 | 17 (11, 9, 19, 28) | 1.87, 2.63 | 56% |

- **Not settled.** New climbs 7 points a game less, ± 4. The bar, written first, was 10 and twice the error. Three leagues of four climb less, one climbs more.
- **It ends lower in all four but one:** 52, 51, 62 and 71 points against 62, 63, 59 and 83.
- **Part of the gain is fewer new plays, not better defense.** Staffs try just as many ideas, but honest practice keeps under a third as many (12 to 21 a league over ten seasons, against 41 to 69), and they copy less than half as often. Teams' books end up more alike: 27 to 36 different plays in the league against 53 to 62. How much of the 7 points that explains isn't separated.
- **A summer takes longer:** 32 to 47 seconds on this machine against 8 to 14 on classic, for 12 teams.

## What is measured, written down before any result

- **Leagues:** 12 teams, 10 games each plus playoffs (63 games a season), 10 seasons, full-length quarters, the game as shipped at `b4907154`.
- **One thing changed at a time**, seeds 2027, 11, 12 and 13, the same four leagues in every row:
  1. Control: nothing changed.
  2. Recognition off: a defense reacts the same to a play it knows and one it has never seen.
  3. Offense adaptation speed Off.
  4. Invention off, copying on.
- **The climb** is points a game (both teams) in seasons 8 to 10, less seasons 1 and 2. Three seasons at the end because one season strays a lot.
- **The bar:** a change counts as slowing the climb when its leagues climb at least 10 points a game less than the control's from the same seeds, on average, and that gap is more than twice its standard error. At least 10 points but a wobblier gap is "maybe". Under 10 is "not shown", which is not the same as "no effect".
- **How sure four leagues can be:** not very. Two leagues of today's game ended ten seasons at 62 and 87 points. More seeds follow the first table.
- Expected points are shown but not judged by: they are refit every summer, so a boom partly hides in them.

## Item 1: four leagues a row (20:30 ET)

Points a game, both teams. "Climb" is seasons 8 to 10 less seasons 1 and 2; each league is in brackets (seeds 11, 12, 13, 2027). ± is one standard error over the four.

| | Seasons 1-2 | Seasons 8-10 | Climb | Less than the control's | Points a drive, early and late | Yards a snap | New plays' share of snaps, late | Top play's share, late |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Control | 43 | 67 | 24 (23, 22, 13, 38) | | 1.94, 2.97 | 5.2, 6.9 | 79% | 16% |
| Recognition off | 47 | 71 | 24 (19, 21, 28, 27) | 0 ± 6 | 2.11, 3.12 | 5.5, 7.0 | 71% | 26% |
| Invention off, copying on | 42 | 45 | 3 (3, 6, 1, 4) | **20 ± 5** | 1.92, 2.22 | 5.1, 5.3 | 0% | 28% |
| Offense speed Off | 35 | 37 | 2 (0, 3, 0, 6) | **22 ± 4** | 1.39, 1.46 | 4.4, 4.7 | 0% | 9% |

- **The climb is the new plays.** With none drawn up, seven eighths of it is gone, in every one of the four leagues. That clears the bar set beforehand; so does offense speed Off, which also draws up none.
- **Recognition is not it.** Off, leagues climb just as far. Defenses slow to know new plays make them pay a little more at first; they are not why scoring runs away.
- **Not separated:** copying. With nothing drawn up there is little to copy, so this table can't say how much faster copying makes the climb. Leagues with new plays and no copying are next.
- **How sure:** four leagues. The direction is the same in all four for both rows that clear the bar. How big the climb is varies a lot, 13 to 38 points.

## Why new plays win, tried one snap at a time

The most-run new plays of both control leagues' last seasons against the opening book's passes: the same opening rosters, situations and seeds. 14 new plays and 8 old, 200 snaps a cell (each play's own error is about 0.08 points a snap).

| Points a snap (yards) | The defense hardly knows it | Knows it well |
| --- | --- | --- |
| Opening passes | 0.04 (5.9) | -0.03 (5.1) |
| New plays | 0.57 (10.8) | 0.39 (8.8) |

- **They are better plays, not just strangers.** Known well, they still gain about 3.7 yards more. Being unfamiliar adds about 0.18 points a snap to them (0.07 to an opening pass), on top of about 0.4.
- **The package is not it.** Nickel or the base defense makes no real difference to them (0.45 and 0.48 on average). 6 of the 14 split a back out wide, and the league tends to answer those with the base defense.
- **The defense already has an answer to most of them.** Five new plays from each league against all 33 calls (11 coverages, 0 to 2 blitzers) in both packages. Against the standard mix of calls they earn 0.38 a snap; against the best call found for each, scored on fresh snaps, -0.12 (the opening passes: 0.02 and -0.19). That call differs by play: poach and sink most often, sometimes with a blitzer or two.
- **In the league, staffs half find it.** On the league's film of the six most-run new plays, league 2027 answered with poach on 25 to 33% of snaps, its most or second most used call; league 11 on 7 to 15%. Poach with a blitzer or two has 0 to 14 snaps of film on any of them, out of 240 to 1,820, far too few to learn from when one snap swings about a point.
- **Not tested:** later rosters, the staffs' own learned mix in place of the standard one, and a defense that has to guess which play is coming. A call that stops one play can lose to the next, so the league would not get all of that half point back.

## Item 2: how old and new will be judged, written down before any result

- **Same league, half each:** every other team learns by the new system, the rest by classic; then the same league again with the halves swapped, so better rosters cancel out. Seeds 2027, 11, 12 and 13, five seasons each, eight leagues. Only games between the two halves count.
- **New is better** if its teams outscore classic's by at least 1.5 points a game in those games, and that is more than twice its standard error (over the eight leagues). **Worse** is the same the other way. Anything between is "no clear difference".
- **Whole leagues on new:** ten seasons, the four seeds above against their controls. **Scoring settles** if they climb at least 10 points a game less than the controls, by more than twice the standard error: the same bar as item 1.
- **How the mixing is done:** each summer is worked out once by each system, and every team keeps the staff its own system made. Rosters follow classic's summer for everyone, so only the coaching differs. With nobody on new, the mixed league is the classic league to the last number (checked over two seasons); with everybody on new, its first season is the new league's.

### Old and new in one league, at `a91a087c`: still no clear difference

Every part in, same way of playing it. Three seeds, both halves each, 1,048 and 1,040 games between the halves.

| New's points a game less classic's | 11 | 13 | 2027 | Average | New's teams won |
| --- | --- | --- | --- | --- | --- |
| New as shipped | -1.1 | -1.2 | -1.0 | **-1.1 ± 0.9** | 48% |
| New with evolving defenses | -1.2 | -1.0 | +0.4 | **-0.6 ± 1.8** | 48% |

± is over the six leagues, as written beforehand. Lane PB played four more seeds on the same build and puts the two halves together in its own log: -1.3 ± 0.5 as shipped, over seven pairs. New does not beat classic on this build.

### Old and new in one league, at `51f4eca8`: no clear difference

In new: each team's own film, the matrix, the players slider, lab values expiring. Not yet: practice, personnel, borrowing, fading, the trial. Games between a new team and a classic one only; points a game for new less against.

| Seed | New on one half | New on the other half | The two together |
| --- | --- | --- | --- |
| 11 | -3.4 | +1.8 | -0.8 |
| 12 | -0.2 | 0.0 | -0.1 |
| 13 | +4.6 | -5.9 | -0.6 |
| 2027 | -3.1 | -0.2 | -1.6 |
| All, 1,379 games | | | **-0.8 ± 1.2** |

- Under the bar both ways, so "no clear difference". New's teams won 47% of these games.
- The error is over the eight leagues, as written beforehand. Most of their spread is one half simply having better players; over the four pairs, where that cancels, it is ± 0.3, and new comes out a little behind in every pair. Read it as "not better yet, perhaps slightly worse", before the parts still to land.

### Whole leagues on new so far: two leagues each, three builds

Seeds 13 and 2027. Not the answer yet: that is four leagues on `a91a087c`, playing now.

| | Seasons 1-2 | Seasons 8-10 | Climb | Points a drive, late |
| --- | --- | --- | --- | --- |
| Classic | 46 | 71 | 25 (13, 38) | 3.15 |
| New at `a8dfe600`: own film, first matrix | 40 | 76 | 35 (24, 47) | 3.16 |
| New joined at 21:38 ET: also borrowing, fading, honest practice, the trial | 42 | 65 | 22 (18, 27) | 2.78 |
| The same, with evolving defenses | 44 | 62 | 18 (16, 20) | 2.72 |

- The parts added since 20:00 ET look like they help. Two leagues can't say how much, and even the best row still climbs 18 points.
- On `a8dfe600`:

- It starts lower and climbs further, in both leagues. Two leagues can't size it, but nothing here says scoring settles yet.
- The matrix doesn't tell calls apart much. Against the top new play of league 2027 it puts the best call at 0.10 and the worst at 0.32; tried one call at a time (above), plays like it ran from about 0 to about 1. Its pooling pulls each play toward its kind. Whether that is what holds the defenses back is a guess.

### Would defenses stop it if they trusted their film more?

The four classic leagues after ten seasons, one more season each, with only the defense's way of choosing a call changed. Points a game less than the same season unchanged:

| The defense's chooser | Each league (11, 12, 13, 2027) | Average |
| --- | --- | --- |
| Film moves a call 2.5 times as hard (`perEpa` 25) | 6, 2, 1, 8 | 4 ± 2 |
| 5 times as hard (`perEpa` 50, `maxShift` 8) | 8, -1, 4, 11 | 5 ± 3 |
| Explores 2% of the time, not 8% (`explore` 0.02) | -3, 2, 7, 2 | 2 ± 2 |

Some, not enough: even with the film trusted 5 times as hard, these leagues sit 17 to 35 points above where they began. In league 2027 the sharper defense called poach 60% of the time instead of 36% and the league still scored 80. So the better use of today's calls is part of the answer, and the rest probably has to be defenses that don't exist yet (that last part is a guess; NE's evolving defenses are the test).

## For the guide and the other lanes

- **PB:** the script and how to run it are in `scratch/nm/README.md` on branch `nm-scoring_climb`. Take seeds 14 to 17, both halves each. **The commit is `a91a087c`**, so your half and mine measure the same football: check it out, don't use a later main. `mix_a` and `mix_b` first, then `mix_evolve_a` and `mix_evolve_b`. Five seasons each, results to your own branch.
- **NE, NX:** ten-season leagues to try things on, ready to load: `scratch/nm/worlds/` on branch `nm-scoring_climb` (four classic, two new). `FROM=<league folder> node climb.mjs control <seed> 11 <out>` plays one more season in about two minutes.
- **NX:** the answers exist and film is too thin to find them. Calls with one or two blitzers are where film is thinnest. The plays and calls tried are in `scratch/nm/plays/` on branch `nm-scoring_climb`.
- **NP:** honest practice should cut lucky ideas, but the plays that drive the climb are truly good, so it may not slow scoring by itself (a guess; measured once it lands).
- **ND:** seeing personnel better may not slow it either, since the package hardly matters to these plays. That fits the prototype, where it did not stop the climb.

## Questions for J

None. An earlier version asked whether Coaches should start at 2.0. NS's table answers it: in a league that is all on new, 1.0 and 2.0 score the same, and at 1.0 teams keep more of their own character. 2.0 wins only against classic staffs, which never share a league with new ones outside these tests. 1.0 can stay as you set it.
