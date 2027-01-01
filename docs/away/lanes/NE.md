# NE: defenses that evolve

- 21:00 ET armed; away-run and ship-pr loaded; push access confirmed; started at 21:00 as ordered.
- 21:12 ET main joined into #801 with no clash, on branch `ne-801_current`; it goes onto #801 once GitHub's machines are free. Every pin it moved still holds. Why it is red, file by file:
  - `league_run`: green now. That was main's own bug, fixed by #811 (lane PB).
  - `ingame` ("a defense that shows one coverage"): **a real gap.** A staff's own book gets half its snaps whatever is in it, so a staff set on one coverage showed it on 43% of snaps, not nearly all. Fixed in the new system's version (`byStyle`), not in #801, whose pins it would move.
  - `defense_design`, "an illegal design is never used": **a real gap**, small: an illegal one handed over also cost the staff its own book. Fixed on main (nothing moves while it is off).
  - `defense_design`, "no design, no layer"; `peek`; `height_value`: they assume a defense with no layers of its own, or one random league coming out one way.
  - `speed`: a defense practices with its own men, and an offense set to Off drafts others. True of plays too (`adaptation_speed.md`).
  - New with today's main: two in `learning_switch` ("classic goes on studying..."). With evolving on in classic, the memory not in use keeps film of every defense, the one in use only of its own.

- 21:24 ET the switch, off: #851. 21:30 a fresh review: pass with nits; fixed the real ones (ideas were practiced against its own offense's plays too; the copying bar went by the offense's speed; wording; more tests).

- 23:00 ET main joined into #801 itself. Red there, all explained above, plus `play_recall` (one random season keeps no play of your team's) and `defenses.test.ts` (it took classic's setting from the default; it says it now).
- 00:15 ET the guide's question, why a defense that wins in practice doesn't win in games: answered below. What came of it is built, off: one tryout for the whole league.

- 02:35 ET the league-wide tryout missed its bar: #885. Queue done.
- 03:07 ET new order: Players at 2.0, three leagues. Done 03:40 ET, below.
- 04:08 ET new order: 32 teams, seed 13, Coaches at 1.0 and 2.0. Done 04:48 ET, below.
- 05:10 ET new order: the proposed setup against classic in one league. Done 05:57 ET, below.
- 06:25 ET new order: a 32-team league on `nx-all_held`, in the app. Done 07:22 ET, below; one bug fixed.

## Why a defense that wins in practice didn't win in games

Two 12-team leagues after six seasons (seeds 2027 and 11), frozen; 220 games each way, same seeds. "In the cell": first and second and long with the nickel on, more than half of all snaps.

1. **It beat the wrong thing.** An idea was held against the defense it came from. Much of what it won by was calling another coverage, which the staff could have done anyway. Beside the best a staff has, a random idea is about 0.17 points a snap worse, and few are better (29 ideas, so roughly).
2. **One team's practice is too small.** One snap's difference swings 1.7 points. Ten summers of ideas kept that way changed nothing in games (-0.7 and +2.2 points a game, each ±2).
3. **It was hardly called.** A new defense was one of fourteen sharing half the snaps.
4. **Part of it really is lost in games.** The best of each team's book over 600 snaps, called every time: practice said 0.29 and 0.19 a snap saved; games gave 0.12 and nothing. With offenses not reading the defense during a game, the nothing became 0.03 (one league): offenses seeing it coming is part of what is lost, about a quarter there. The rest I didn't find.
5. **Nobody else learned of it.** One team in league 2027 already had the answer, and played it on 233 snaps in all.

**One tryout for the whole league** (every defense anybody holds, 480 snaps for the best, 50 s) found that answer, and the same games with two of the best in every book:

| League | Points a game without | with | In the cell, points a snap |
| --- | --- | --- | --- |
| 2027 | 72.1 | 57.5 (-14.6 ± 1.5) | 0.07, -0.22 |
| 11 | 55.1 | 52.9 (-2.2 ± 1.2) | 0.09, 0.08 |
| 2027, with 96 fresh ideas in it | 72.1 | 55.2 (-16.9 ± 1.4) | 0.07, -0.24 |
| 11, the same | 55.1 | 58.0 (+2.9 ± 1.3) | 0.09, 0.06 |

- **It is football, not a hole in the engine.** "Copper Ladder" is a man defense with one safety over the middle and the other 10 yards wide and 9 deep, reading the passer. The league's most run play makes 4.9 yards against it and 12.6 against the defense it came from; the second, 5.5 and 6.4; it gives up two more yards to the outside run.
- **Where nothing stands out it doesn't help** (league 11).
- **Not shown by this:** what offenses do next. Those games are one frozen season.

## Whole leagues with that tryout

- **First setting** (two situations, about 35 ideas a summer, half of them where it matters): ten seasons, seeds 2027 and 11, seasons 8 to 10 at 72 and 57 points. NM's leagues on new without it, on a slightly older build: 71 and 52. No help. It kept about one idea in 35.
- **How many ideas it takes,** on those two leagues frozen after season 10 (132 games each way, the two best given to every staff), points a game: none new -1.0 and -4.2, 96 ideas -3.0 and -2.5, 160 over three generations -2.1 and -4.4, 300 ideas **-4.6 and -6.4** (each ± 2).
- **The last setting, and its bar, written at 01:15 ET before it ran:** 240 ideas a summer in the one situation played most. Four leagues (2027, 11, 12, 13), ten seasons, the same build with it and without. It passes if seasons 8 to 10 are at least 5 points a game lower on average, by more than twice the standard error, and new plays' share of snaps isn't more than 5 points lower. If it misses, this stops here and its code stays off main.
- **It missed (02:35 ET).** Points a game, seasons 8 to 10, both teams:

| League | Without | With | Difference | New plays' share, without and with | Different plays in the league |
| --- | --- | --- | --- | --- | --- |
| 2027 | 74.4 | 56.2 | -18.2 | 69%, 55% | 46, 32 |
| 11 | 57.2 | 54.0 | -3.2 | 53%, 55% | 29, 44 |
| 12 | 49.5 | 67.1 | +17.6 | 46%, 60% | 26, 34 |
| 13 | 59.2 | 71.0 | +11.7 | 46%, 60% | 28, 33 |
| Average | 60.1 | 62.1 | **+2.0 ± 8.0** | 53%, 57% | 32, 36 |

- **After two leagues it looked like a win (-10.7).** The other two turned it round. Two leagues are not a result.
- **Why, as far as I can tell.** An answer is found for last season's plays, and offenses bring new ones every summer: which plays a league happens to come up with moves it by 15 to 20 points either way, far more than one good defense a year does. In the frozen tests every staff got the answer at once and nobody replied; in a real league one staff has it, and the others may copy it a year later. (The second half is a reading of it, not measured.)
- **It costs** about 60 seconds a summer for 12 teams on a busy core, against about 30 without.
- **What would have to be true for it to help:** answers found during the season, when the play that needs one is being run, and passed on within weeks. That is a different thing to build. I'd not start it in this run.
- The code is on branch `ne-evolve_tuned`, tested, never merged; the scripts are on `ne-scratch`.

## Players at 2.0 (order of 02:55 ET; for lane NS's table)

Lane NS's script and bar, build `bfdfd717`, Coaches at 1.0, 12 teams, 8 seasons, seeds 11, 12 and 2027. Season lines: `scratch/ne/players_2/` on branch `ne-players_2`. Each gap is against Players 1.0 from the same seeds (NS's leagues), ± its standard error.

| Seasons 6-8 | Players 1.0 | Players 2.0 | Gap |
| --- | --- | --- | --- |
| Points a game | 53 | 60 | +7 ± 4 (by league: +9, 0, +12), not shown, just |
| Points a drive | 2.30 | 2.50 | +0.20 ± 0.09 |
| New plays' share of snaps | 45% | 53% | +8 ± 5, not shown |
| Different plays in the league | 31 | 32 | |
| Teams running a new play two seasons on | 30% | 30% | 0 ± 2, not shown |
| Teams' plays alike | 45% | 45% | 0 ± 1, not shown |
| Teams' defensive calls alike | 48% | 42% | -6 ± 1 |
| Win shares, spread between teams | 20 | 20 | +1 ± 1, not shown |

- **Nothing here argues for more than 1.0.** Scoring leans higher at 2.0 and no league scored less. Three leagues can't settle it.
- Why defenses' calls would be less alike I don't know.

## 32 teams, seed 13, Coaches at 1.0 and 2.0 (order of 03:55 ET; for lane NF's table)

Lane NS's script, build `bfdfd717`, Players at 1.0, six seasons. Season lines: `scratch/ne/big/` on branch `ne-players_2`. One league each way, so a part of NF's answer and not one by itself.

| Seasons 4-6 | Coaches 1.0 | Coaches 2.0 |
| --- | --- | --- |
| Points a game, seasons 1 to 6 | 40, 41, 44, 44, 48, 56 | 37, 39, 43, 46, 49, 50 |
| Points a game, average of 4 to 6 | 49.6 | 48.4 |
| Points a drive | 2.10 | 2.24 |
| New plays' share of snaps | 35% | 43% |
| Different plays in the league | 45 | 43 |
| Teams' plays alike | 49% | 62% |
| Teams' defensive calls alike | 47% | 84% |

- **No gap in scoring here:** 1 point, where seed 2027 had about 15. Season 6 alone is 6 points apart; that is one season of one league.

## The proposed setup against classic, in one league (order of 05:10 ET)

New with the matrix off and offenses acting on their film too, the rest as shipped, Coaches and Players 1.0. Build `8a0030ee`, 12 teams, five seasons, half the teams on each, then the halves swapped. Lane NM's script and bar: better or worse means at least 1.5 points a game and more than twice the error. Offenses acting on their film isn't a league setting yet, so the script turns it on; no default changed. Checked first: with nobody on new the league is classic's, to the last number, over two seasons.

| Seed | New against classic, points a game | The two halves |
| --- | --- | --- |
| 11 | +2.2 | -0.4, +4.8 |
| 12 | -1.7 | -2.8, -0.7 |
| 13 | +1.4 | +3.9, -1.2 |
| 2027 | -1.1 | -1.9, -0.4 |
| **Average** | **+0.2 ± 1.0** | 1,380 games, 48% won by new |

- **No clear difference:** level with classic, by the bar. Lane ND's four seeds are the other half of the answer.
- **Against new as shipped:** the same four seeds were -1.5 ± 1.0 in NM's leagues, on an older build (`bfdfd717`), so the two can't be set side by side. It points the right way and no more.
- **Which side of the ball:** new's offenses score 1.0 ± 1.1 more, and its defenses allow 0.8 ± 0.6 more. Neither is shown.
- **New plays** were 23 to 72% of snaps in seasons 4 and 5, with 27 to 46 different plays in a league. That is both halves' together, so it says nothing of new alone.
- Scripts and season lines: branch `ne-proposed` (`mix_prop_a`, `mix_prop_b`; `scratch/ne/proposed/`).

## A 32-team league on everything held, in the app (order of 06:25 ET)

Branch `nx-all_held` at `567619f0`, phone size (390 by 844), 5-minute quarters, staff answering the summer questions. Done 07:22 ET.

- **The new league started on New** without being asked, and stayed on it: both saved seasons say so.
- **Two seasons played to the end,** the second with a house rule put in between (a juke and a broken tackle on one snap: 1 point). 180 and 303 seconds on this machine, summers included. The rule was in the save, and the staffs' practice under it showed on the team page. The third season's first week was simmed too.
- **No error in the browser's log.** Save: 5.0 and 5.8 MB. Teams drew up 10 plays the first summer and 21 the second.
- **One plain bug, on main too:** the League page showed the house rule as code. Fixed in the same pull request as this note. **The test branch doesn't have it:** take main in again before J's build is cut.
- **Not looked at:** playing a game by hand, and switching back to Classic (lanes PC and QA).

## The two older branches

- **`as-evo_speed`:** every line of its code is on main (it went in with lane DE's pull requests). Only its test wasn't: #801 has the newer copy.
- **`db-wire_books`:** not on main: staffs picking their 12 starting defenses by their scheme and their men (`defense_start.ts`, its test and its measuring script), in place of a random half. It clashes with main and would need wiring again. **Left:** it only changes where staffs start, and these defenses are off.

## For the guide

- `test/game/presentation/top_play.test.ts` ("a new game (Play again) has no top play until it has one") went red once on #851 and once on a dependabot branch tonight. "Play again" draws a random seed (`screen.ts`, `newGame(randomSeed()...)` by the final card's buttons), so now and then the one snap doesn't end the quarter (my reading of it; not reproduced). Nothing to do with either change. It wants a seed of its own in the test or the screen: a change to a test, so not mine to make tonight.

## Questions for J

1. **#801, evolving defenses for today's learning: close it?** They are good football and they don't stop scoring from climbing, there or in the new learning. Recommendation: close it; the switch inside the new learning (off) keeps everything it has. Default taken: held, untouched beyond bringing it up to date.
