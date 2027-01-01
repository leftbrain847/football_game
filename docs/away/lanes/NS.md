# NS: the two sliders

- 19:55 ET, 12-31 | ARMED NS: skills loaded, repo and push access confirmed, NF's switch (#810) on main, wake-ups every 30 minutes.
- 20:10 ET | Item 1 built: the Players slider. At 1.0 it is classic's own setting; 0 is a man's own tries only.
- 20:08 ET | Item 1's pull request opened (#836). NF's own film (#822) is on main, so the Coaches slider now does something.
- 20:15 ET | Item 2 built: the screen. Item 3 started: leagues playing two at a time.
- 20:50 ET | #836 merged (its first run was red: my own test was too slow, now smaller). The screen had a fresh review, pictures included: pass with nits, all but the smallest fixed.
- 21:40 ET | The screen merged (#848).
- 21:45 ET | For NF, on the 32-team leagues: `scratch/ns/` on `ns-slider_values`. A jobs file with `1 1 2027 6 big` and `2 1 2027 6 big` (then seeds 11 and 12), played by `scratch/ns/run.sh <jobs> <runs folder>`; `table.mjs` reads it. It is pinned to main as of 20:20 ET plus the Players slider: please play it from that branch as it is, so your leagues and mine are the same game. All of them are yours; I play none.
- 22:50 ET | All leagues started again on main at `a91a087c0`, as ordered: Coaches 1, 2, 0 first, then 0.5 and 1.5, then Players. The 20:00 build's lines are in `scratch/ns/results_2000/` on `ns-slider_values`.
- 01:20 ET, 1-1 | The rest plays on `bfdfd717`, as ordered, with Coaches 1.0 again there. I put 2.0 right after it: it is the comparison J asked for.
- 05:35 ET | The Players 0.5 and 1.5 leagues are dropped: that build isn't the one J would get. Instead both sliders are tried on the proposed setup (`8a0030ee`, matrix off, offenses acting on their film): Coaches 2.0 first, seeds 11, 12, 13 and 2027, ten seasons, beside PL's 1.0 leagues, then Players 0 and 2.0. Bar written first: `scratch/ns/proposed/README.md` on branch `ns-proposed`.
- 08:30 ET | Item 3 done, and with it the lane's queue. Both sliders stay at 1.0, in leagues of 12 (here) and of 32 (NF's log). Nothing of NS is open or held. Idle wake-ups from here.

## What is measured, written down before the coaches results

- **Leagues:** 12 teams, 10 games each plus playoffs, full-length quarters, 8 seasons, New with every part on main at 20:00 ET (own film and the matrix; honest practice, borrowing and fading not in yet). Seeds 2027, 11 and 12, the same three in every row.
- **One slider at a time:** Coaches at 0, 0.5, 1, 1.5 and 2 with Players at 1, then Players the same with Coaches at 1. Then the pairs that look interesting, and 32 teams at Coaches 1 against 2.
- **Counted:** points a game and a drive (first two seasons, last three); how alike teams' plays and calls are (the share of snaps two teams' mixes have in common); how many teams run a new play in its first season and two seasons on; how spread out win shares and margins are.
- **The bar:** two settings differ when the gap between leagues from the same seed is more than twice its standard error and at least: 5 points a game, 5 points of alikeness, 5% of teams on a new play, or 2 points of win share. Smaller is "not shown". Three leagues a row can only show big differences.

## The Coaches slider in leagues of 12: 1.0, 1.5 and 2.0 (04:55 ET)

Build `bfdfd717`, whole leagues on New, ten seasons, seeds 11, 12, 13 and 2027, Players at 1.0. "Late" is seasons 8 to 10. Each gap is against 1.0 from the same seeds, ± its standard error. Classic is NM's, same seeds and build.

| | Coaches 1.0 | 1.5 | 2.0 | Classic |
| --- | --- | --- | --- | --- |
| Points a game, late | 60 | 63 (+3 ± 7) | 55 (-5 ± 5) | 67 |
| Each league (11, 12, 13, 2027) | 57, 49, 59, 74 | 46, 69, 66, 71 | 47, 58, 56, 59 | 62, 63, 59, 83 |
| Climb since seasons 1-2 | 18 | 22 (+4 ± 7) | 16 (-2 ± 5) | 24 |
| Points a drive, late | 2.58 | 2.70 (+0.12 ± 0.18) | 2.54 (-0.04 ± 0.20) | |
| New plays' share of snaps, late | 53% | 62% (+9 ± 8) | 59% (+5 ± 4) | 79% |
| Different new plays in use, late | 17 | 18 (+2 ± 3) | 21 (+4 ± 1) | |
| Plays copied a summer | 7 | 10 (+3 ± 1) | 11 (+3 ± 1) | |
| Teams' plays alike | 46% | 62% (+17 ± 7) | 61% (+15 ± 4) | |
| Teams' defensive calls alike | 46% | 67% (+21 ± 2) | 79% (+33 ± 2) | |
| Win shares, spread between teams | 20 | 20 (0 ± 1) | 20 (0 ± 1) | |

- **Scoring doesn't pick a setting.** No gap is near twice its error. One league ends anywhere from 46 to 74 a game at any setting, so four leagues can only show a gap of 10 or more.
- **What the slider surely does is how alike teams are.** Up from 1.0, teams copy more, and their defenses call more and more the same game: 46%, 67%, 79%.
- **Scoring still climbs at all three,** by 16 to 22 a game over ten seasons. No setting of the slider settles it.
- **Recommendation: keep 1.0** in leagues of this size. It gives teams of their own character, and nothing here says it costs anything in an all-New league. What it does cost is against classic staffs (NM: 2.0 wins there, 1.0 loses), who never share a league with New ones.
- **32 teams** is NF's table, finished since: 1.0 stands there too (the one seed quoted here before, 62 against 47, was the odd one out).
- Checked: PD's 1.5 leagues and NM's 2.0 leagues, played by their own scripts, end at the same points league for league.

## Both sliders on the proposed setup (07:45 ET)

What J would be saying yes to: New with the matrix off and offenses acting on their film. Build `8a0030ee`, leagues of 12, ten seasons, seeds 11, 12, 13 and 2027. The 1.0 leagues are PL's. "Late" is seasons 8 to 10; each gap is against 1.0 from the same seeds, ± its standard error.

| | Both 1.0 | Coaches 2.0 | Players 0 | Players 2.0 |
| --- | --- | --- | --- | --- |
| Points a game, late | 60 | 66 (+6 ± 4) | 60 (0 ± 6) | 57 (-3 ± 3) |
| Each league (11, 12, 13, 2027) | 54, 57, 69, 62 | 67, 52, 75, 72 | 61, 58, 52, 71 | 46, 52, 64, 65 |
| Climb since seasons 1-2 | 17 | 27 (+9 ± 5) | 19 (+2 ± 6) | 16 (-1 ± 2) |
| Points a drive, late | 2.76 | 2.96 (+0.21 ± 0.13) | 2.61 (-0.14 ± 0.08) | 2.61 (-0.15 ± 0.07) |
| New plays' share of snaps, late | 65% | 78% (+12 ± 3) | 61% (-4 ± 5) | 61% (-4 ± 4) |
| Different plays in the league's books, late | 33 | 38 (+5 ± 5) | 35 (+2 ± 2) | 35 (+2 ± 3) |
| Plays copied a summer | 8 | 10 (+3 ± 1) | 8 (0 ± 1) | 7 (-1 ± 2) |
| Teams' plays alike | 31% (PD's seeds 14 to 17) | 58% | 32% | 34% |
| Teams' defensive calls alike | 41% (the same) | 81% | 45% | 47% |

- **The bar was that 2.0 had to score at least 5 a game less. It scores more, if anything,** so Coaches stays at 1.0. My reading, not tested: once offenses act on their film as well, more film helps them as much as it helps defenses.
- **The alikeness gap is the largest yet:** 81% of defensive calls in common at 2.0, about 41% at 1.0. The 1.0 figure is from other seeds, because PL's script doesn't count it.
- **Players at 0 or 2.0 makes no difference that shows.** At 2.0 it is 3 a game less here and was 7 more on `bfdfd717`: that earlier gap was most likely luck.

## The Players slider: 0, 1.0 and 2.0 (06:10 ET)

Build `bfdfd717`, whole leagues of 12 on New, Coaches at 1.0, eight seasons, seeds 11, 12 and 2027. The 2.0 leagues are NE's, played with this lane's script. "Late" is seasons 6 to 8; each gap is against 1.0 from the same seeds, ± its standard error.

| | Players 1.0 | 0 | 2.0 |
| --- | --- | --- | --- |
| Points a game, late | 53 | 55 (+2 ± 2) | 60 (+7 ± 4) |
| Each league (11, 12, 2027) | 49, 50, 61 | 55, 52, 59 | 58, 50, 73 |
| Points a drive, late | 2.30 | 2.44 (+0.14 ± 0.11) | 2.50 (+0.20 ± 0.09) |
| New plays' share of snaps, late | 45% | 52% (+7 ± 6) | 53% (+8 ± 5) |
| Different new plays in use, late | 15 | 16 (+1 ± 2) | 16 (+1 ± 2) |
| Teams' plays alike | 45% | 45% (0 ± 4) | 45% (0 ± 1) |
| Teams' defensive calls alike | 48% | 46% (-2 ± 3) | 42% (-6 ± 1) |
| Win shares, spread between teams | 20 | 20 (0 ± 1) | 21 (+1 ± 1) |

- **This slider does little that three leagues can show.** Neither end differs from 1.0 by the bar in scoring, and both ends sit above it, which looks more like 1.0's leagues landing low than like the slider.
- The one gap past the bar: at 2.0 teams' defensive calls are a little less alike. I have no reason for it, and one in a dozen rows can come up by luck.
- **Recommendation: keep 1.0.** It is classic's own weight, and nothing here argues for another.

## Coaches 1.0 against 2.0 on `bfdfd717` (02:50 ET)

The build where defenses act on what they know and the matrix tries plays as they are really run. 12 teams, 8 seasons, seeds 11, 12 and 2027, three leagues a side. The gap is against 1.0 from the same seeds, ± its standard error.

| Seasons 6-8 | Coaches 1.0 | Coaches 2.0 | Gap |
| --- | --- | --- | --- |
| Points a game | 53 | 52 | -1 ± 2, not shown |
| Points a drive | 2.30 | 2.42 | +0.12 ± 0.08, not shown |
| New plays' share of snaps | 45% | 49% | +4 ± 3, not shown |
| Different new plays in use | 15 | 17 | |
| Teams running a new play two seasons on | 30% | 40% | +10 ± 3 |
| Teams' plays alike | 45% | 62% | +17 ± 2 |
| Teams' defensive calls alike | 48% | 78% | +30 ± 1 |
| Win shares, spread between teams | 20 | 20 | 0 ± 2, not shown |

- **Two builds, the same answer.** 1.0 and 2.0 score the same. What 2.0 does is spread new plays faster and make teams alike, defenses most of all.
- **1.0 looks right as the default, on leagues of 12:** teams keep their own character and it costs nothing in scoring. 32 teams is NF's to answer, and there a staff at 1.0 sees a far smaller share of the film.
- **Not answered here:** whether staffs at 1.0 play as well as classic's. These leagues have one kind of staff each. NM and PB's mixed leagues test that.
- Playing now: 1.5 and 0.5 on this build, then Players, then the 1-point rule. After 08:30, 1.0 against 2.0 once more on the morning's main, since that is what J will play.

## All five Coaches settings on `a91a087c0` (finished)

An older build; not to be mixed with the table above. Same seeds, three leagues a row, 8 seasons, each gap against 1.0.

| Coaches | Points a game, seasons 6-8 | New plays' share | Different new plays in use | Copied a summer | Plays alike | Calls alike |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 50 (-7 ± 4) | 19% | 14 | 0 | 45% | 50% |
| 0.5 | 54 (-2 ± 2) | 47% | 12 | 6 | 50% | 60% |
| 1.0 | 56 | 48% | 11 | 8 | 52% | 58% |
| 1.5 | 59 (+3 ± 5) | 55% | 14 | 9 | 59% | 74% |
| 2.0 | 58 (+2 ± 4) | 54% | 12 | 10 | 68% | 79% |

- No scoring gap passes the bar. On this build 1.0 is no longer the worst of both, as it was on the 20:00 one.
- Fewer new plays than on the 20:00 build at every setting (about 2 kept a summer, against 5). That is honest practice (#846), not the slider, and part of any lower scoring is that.

## The Coaches slider on the 20:00 build (finished; not to be mixed with what follows)

Main as of 20:00 ET plus the Players slider: each team's own film and the first matrix, before borrowing, fading, personnel, honest practice and the aimed matrix. Three 12-team leagues a row, 8 seasons. Each gap is against 1.0 from the same seeds, ± its standard error.

| Coaches | Points a game, seasons 6-8 | Points a drive | Teams' plays alike | Teams' calls alike | Teams running a new play two seasons on |
| --- | --- | --- | --- | --- | --- |
| 0 | 51 (-17 ± 1) | 2.2 (-0.8 ± 0.1) | 42% | 50% | 12% |
| 0.5 | 55 (-14 ± 2) | 2.4 (-0.5 ± 0.1) | 39% | 55% | 19% |
| 1.0 | 69 | 3.0 | 42% | 53% | 25% |
| 1.5 | 55 (-14 ± 3) | 2.5 (-0.4 ± 0.1) | 51% | 76% | 30% |
| 2.0 | 60 (-8 ± 1) | 2.7 (-0.2 ± 0.1) | 53% | 79% | 34% |

Win shares and margins are spread about the same at every setting (no gap passes the bar).

### Why it climbs most at 1.0, and why low settings aren't the answer

| Coaches | Plays drawn up a summer | Copied a summer | Snaps on opening plays, seasons 6-8 | A play he drew up, points a snap | A copied one |
| --- | --- | --- | --- | --- | --- |
| 0 | 5.0 | 0 | 72% | 0.24 | |
| 0.5 | 5.3 | 8 | 49% | 0.21 | 0.19 |
| 1.0 | 4.8 | 10 | 33% | 0.25 | 0.29 |
| 1.5 | 4.6 | 14 | 34% | 0.14 | 0.17 |
| 2.0 | 4.9 | 15 | 29% | 0.19 | 0.21 |

- **Below 1.0, scoring settles because offenses learn less.** As many plays are drawn up and they are worth as much a snap, but they stay with the staff that drew them. Defenses are no better. That is not the answer J wants.
- **Above 1.0, it settles because new plays earn less.** More is copied, and each new play makes 0.14 to 0.21 a snap against 0.25 to 0.29. That fits defenses learning from the whole league's film (my reading: nothing here tests it on its own).
- **1.0 is the worst of both on this build:** enough to copy a good play you were beaten by, too little film to stop it. Borrowing and the aimed matrix are meant to fill that gap, so the same leagues are playing again on main at `a91a087c0`.

## A rule that pays for hurdles works at every setting

- **Worth 6 points:** 98% of ball carriers' moves are hurdles in the first season, at Players 0 and at 1.0 (one league each, 20:00 build).
- **Worth 1 point:** the same. 98% in season 1 and in season 3, at Players 0, 1.0 and 2.0 (three leagues each, `bfdfd717`). Without such a rule it is about 10% in season 1 and 5 to 7% by season 8.
- **Why:** carriers work out what a rule pays by themselves, before anyone has learned anything. J's old trouble, a hurdle rule that changed nobody's play, is gone for that reason, not because of shared film, so Players at 0 doesn't bring it back.
- **Not tried:** something a carrier can't work out for himself, like changed physics. That is where shared film should matter most (a guess).

## Questions for J

None. 1.0 stays on both sliders, as you set it.
