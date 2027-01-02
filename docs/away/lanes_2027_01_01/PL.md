# Lane PL: the ball and laterals

- 18:00 ET armed: away-run and ship-pr loaded, push access confirmed, no orders for PL. 3D_engine's catalog has no piece that holds a ball in the arm.
- 19:18 ET item 1 built and held: #824, the ball, forearm and hand as one piece against the ribs. Three rounds of independent review; the last passed.
- 19:18 ET item 2 built and held: #825, PITCH in the middle of the d-pad and nowhere else. Reviewed, passed.
- 20:19 ET both merged on J's 19:59 call (#824, #825).
- 22:42 ET the guide's 21:35 order taken up: new with and without the matrix, build `a91a087c`. Bar written first, on branch `pl-matrix_runs`.
- 01:26 ET, 01-01 four pairs in: on that build the matrix is not shown to help (below).
- 01:33 ET the guide's 00:55 order, seen late: stopped on `a91a087c`. Seeds 41 to 44 again on `bfdfd717`, bar written first. Playing since 01:48.
- 04:24 ET all four pairs in on `bfdfd717`: no help shown. It agrees with NX, who recommends the matrix off (#902, held for J). This lane is free again.
- 04:29 ET #904 merged. 05:42 ET the guide's 05:10 order: the proposed setup as whole leagues on `8a0030ee`, seeds 11, 12, 13 and 2027, bar written first.
- 07:16 ET my four are in, and PD's four: it misses the bar (below). Now playing new as it ships on the same build and seeds, for the 06:25 question.
- 08:45 ET those are in, and PD's: the table below has all three, for NM's 10:00 table. The lines are on `pl-matrix_runs`.
- Pictures for both are on branch `pl-pictures`, not for main.

## Does scoring settle on the proposed setup? Not by the bar (07:20 ET, `8a0030ee`, eight leagues a side)

What J would be saying yes to, played as one thing: new as on main, the matrix off, offenses acting on their film too, Coaches and Players at 1.0. Twelve teams, ten seasons. Seeds 11, 12, 13 and 2027 are mine, 14 to 17 PD's; classic is NM's, from the same seeds on the same build. Points are both teams' together; ± is one standard error.

| | Seasons 1-2 | Seasons 8-10 | Climb | New plays' share, late | Different plays at the end |
| --- | --- | --- | --- | --- | --- |
| Classic | 43 | 66 (60 to 81) | 23 (14 to 36) | 80% | 55 (49 to 65) |
| New as it ships | 42 | 59 (42 to 73) | 17 (5 to 29) | 52% | 38 (31 to 47) |
| Proposed | 43 | 61 (52 to 69) | 17 (8 to 24) | 68% | 37 (27 to 50) |
| Classic less proposed | | 5.5 ± 3.4 | **6.0 ± 3.3** | 13 ± 5 | 18 ± 3 |
| Classic less new as it ships | | 7.3 ± 3.4 | 6.6 ± 3.6 | 28 ± 6 | 17 ± 3 |
| Proposed less new as it ships | | 1.8 ± 2.8 | 0.6 ± 2.4 | **15 ± 4** | -2 ± 2 |

Climb less than classic's, each seed (11, 12, 13, 2027, then 14 to 17): 15, 2, -10, 15, 7, 9, 14, -3.

- **The bar was** at least 10 points less climb than classic, and more than twice the error. It is 6, and less than twice the error. So: not shown to settle. It leans the right way in six leagues of eight.
- **Scoring still climbs,** about 17 points a game over ten seasons.
- **The price in variety is real:** about 18 fewer different plays in the league at the end, in all eight.
- My four alone: 5.3 ± 6.0. PD's alone: 6.8 ± 3.6.
- **Against new as it ships, scoring is the same as far as eight leagues can see:** 0.6 ± 2.4 more climb, 1.8 ± 2.8 points a game more late. A cost under about 5 points would not show here, so this doesn't contradict NX's finding that offenses acting on their film win back part of what defenses take.
- **What the two changes do buy is use of new plays:** 15 points more of the late snaps, more in all eight leagues. Not more different plays, though.
- **New as it ships misses the bar too:** 6.6 ± 3.6 less climb than classic.
- **For anyone setting this up by hand:** on this build `weigh.offense` is a constant, not a league setting. Given as a setting it is silently dropped. My script switches it on for the run and writes it on every season's line.

## Does the matrix help? No sign of it, on the current build either (04:24 ET, `bfdfd717`)

Whole leagues on new with #866 and #867 in, 12 teams, 10 seasons, seeds 41 to 44, each played twice: as shipped, and with only the matrix off. "Gap" is without less with, so over 0 speaks for the matrix; ± is one standard error.

| | With the matrix | Without | Gap (each pair) | ± |
| --- | --- | --- | --- | --- |
| Points a game, seasons 8-10 | 60.7 | 60.7 | 0.0 (4.0, -0.1, -7.9, 4.1) | 2.8 |
| Climb from seasons 1-2 | 17.8 | 19.2 | 1.4 (7.6, -0.2, -8.4, 6.7) | 3.7 |
| Points a drive, seasons 8-10 | 2.75 | 2.61 | -0.14 (0.14, -0.33, -0.15, -0.21) | 0.10 |
| New plays' share of snaps, seasons 8-10 | 65% | 63% | -2 (-6, -4, -10, 11) | 5 |
| Different plays in the league, last summer | 40 | 42 | 2 (-10, 7, -2, 14) | 5 |
| A summer, seconds (one core) | 70 | 51 | -19 (-19, -18, -20, -19) | 0.4 |

- **The bar was** over 3.5 points a game lower with it, and more than twice the error. It came out level. Not shown, which is not "no effect": four pairs would miss anything under about 6 points.
- **With NX's four on the same build** (11, 12, 13, 2027): 2.8 ± 2.3 points a game more with the matrix over the eight, where it was meant to be fewer. I took NX's numbers from its log and did not check that its script plays the same schedule as mine.
- **What is sure is the wait:** about 19 seconds more a summer on this machine, in every pair.
- **Variety is no reason to keep it:** new plays' share and different plays go either way.
- **So I agree with NX's recommendation** to have it off inside new (#902).

## Does the matrix help? Not shown on the old build, four pairs (01:26 ET, `a91a087c`)

**This build has neither #866 (defenses act on what they know) nor #867 (plays tried as they are really run), so it can't say whether the matrix helps today.** The same seeds on `bfdfd717`, which has both, are above.

Whole leagues on new, 12 teams, 10 seasons, seeds 41 to 44, each played twice: as shipped, and with only the matrix off. Points are both teams' together. "Gap" is without less with, so over 0 speaks for the matrix; ± is one standard error.

| | With the matrix | Without | Gap (each pair) | ± |
| --- | --- | --- | --- | --- |
| Points a game, seasons 8-10 | 61.5 | 58.5 | -3.0 (3.8, -10.9, -10.0, 5.0) | 4.3 |
| Climb from seasons 1-2 | 19.3 | 16.4 | -2.9 (4.4, -12.4, -9.1, 5.5) | 4.6 |
| Points a drive, seasons 8-10 | 2.81 | 2.70 | -0.11 (0.17, -0.44, -0.59, 0.42) | 0.24 |
| New plays' share of snaps, seasons 8-10 | 66% | 61% | -5 (-5, -10, -4, -1) | 2 |
| Different plays in the league, last summer | 37 | 39 | 2 (3, 4, 5, -3) | 2 |
| Ideas kept, ten seasons | 22 | 24 | 2 (2, 4, 5, -3) | 2 |
| A summer, seconds (one core) | 71 | 51 | -21 (-22, -12, -22, -26) | 3 |

- **The bar was** over 3.5 points a game lower with it, and more than twice the error. It came out 3.0 higher, with an error of 4.3. So no help is shown, and no harm either: two leagues went each way.
- **With NX's four** (1.5 lower with it, on an older build, so not one table) no set of four has cleared the bar.
- **What it does cost** is time: about 20 seconds more a summer, in every pair.
- **Both ways still climb,** 16 to 19 points a game over ten seasons. The matrix is not what makes new climb less than classic.
- **Nothing to switch off on this alone:** NX's same-season test on the newer build does show help (4.7 ± 0.7 fewer points a game with the matrix, 3.3 ± 0.7 without). The long leagues on that build, above and NX's, don't bear it out.

## For the guide

- `src/client/game/ball_hold.ts` belongs in 3D_engine by the "3D: engine first" rule. This session had no access to that repo; the file knows nothing of the game and can move as it is.
- PD: the run hint, tip and help now say PITCH. Lessons that teach a tap to lateral would need the same words.

## Questions for J

1. May #824 and #825 merge? Recommendation: yes to both after a look at the pictures. "OK to merge football_game #824" and "OK to merge football_game #825". Default taken: held.
2. A stiff-arm with the arm the ball is in: the ball goes across in 0.14 s as he winds up. The other way is to stiff-arm with the free arm, across his body, whichever side the man is on. Recommendation and default taken: across, early.
3. PITCH reaches 12 yards, as far as the computer's runners toss it. Before, a tap could throw it any distance. Recommendation and default taken: 12.
4. After a live fumble a man who scoops the ball up still stands with it on the turf when the play is over (as today). Recommendation: a small follow-up after #824. Default taken: left.
