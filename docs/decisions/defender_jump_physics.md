# Defender jump physics

J, 2026-12-27: behaviour follows expected points honestly; physics is fixed at the cause, never tuned toward a count; one physics for a person and the AI. Follows [AI defender moves](ai_defender_moves.md) (#533, engine-run defenders pick or swat by expected points) and uses the method of [the carrier by expected points](carrier_by_expected_points.md) (#536).

## The finding: the chooser was right about physics that were wrong

With engine-run defenders choosing by expected points on the old jump physics the pass was crushed (the switch-on run, standard league: completions 64.2% → 55.1%, passes intercepted 2.37% → 3.37%, points 39.1 → 32.6). Counted on 12 full-length standard league games, same seeds (`LONG=1 test/league/ai_defender_moves.test.ts`, which now also prints who weighed each throw):

- **Not too many men.** 65% of throws had nobody deciding; 26% one man, 9% two or more. 398 calls on 743 throws: 197 swats (from 2.5 yd off the spot on average), 69 picks (2.6 yd), 132 "play it as always" (3.2 yd, the far men).
- **A jump was pure addition.** The ordinary contest was tuned to real football with nobody going up, so it already stood for the jumps real defenders make. A jump then went on top: a swat added 1.3 to his contest score at a contest temperature of 0.3, about 76 times his weight when timed right and still about 11 times at an engine-run man's usual timing (a guess at his average quality, 0.56, from his 220 ms error), and half again his reach. By his own honest arithmetic a swat, where he chose one, was worth 0.62 expected points more than standing; a pick 0.58 more.
- **And nearly free.** A beaten swatter cost 0.08 to 0.19 points a catch (300 ms down). So going up was right nearly every time a man was near, which is what he did: passes a defender got a hand on went from 10.3% to 15.9% of throws, completions 64.0% → 59.5%.
- The same was true of a person's man (your_defender.md: left alone 49% caught, a timed swat 27%).

So the cause is in the contest, not the chooser and not his timing: the base play and the jump both carried the jump's worth.

## The fix (`next.du.ai.physics`, laid under by `withJumpPhysics`)

With `next.du.ai.enabled` on, `resolveConfig` lays these **under** every other layer as the new defaults (`withJumpPhysics` in `engine/src/config/game.ts`; `evScaled`): a value nobody changed becomes the new one; one a league, a difficulty level or a drill changed keeps its proportion to the old default (an old default of 0 has no proportion: the changed value stands; since 2026-12-27 a value set to 0 or 1 also stands as stated). They are the contest's for **everybody**, a person's man included. Off, nothing is read and nothing moves (pins hold).

**The rule** (`jumpBoost` in `sim/next/du_ball.ts`, `contestantsAt` in `sim/contest.ts`):

- A defender who plays a thrown pass without going up is **flat-footed**: `flat` off his contest score. Only on a ball a man could have gone up for (`Flight.jumpable`: never a tipped ball or a lateral), and never a man playing the receiver (`defense.catchPoint`, by who he is in `playMan`, not by what the league pays for it).
- A jump is worth `q × (bonus + flat) − flat`, `q` its timing quality (1 at the ideal moment, 0 at the edges of the window). **A jump with no timing in it is worth exactly what standing is; timing earns the rest, evenly.** No cliff inside the window, nothing for mashing. (The first build of this, f81ca89b, let any jump in the window shed `flat`: 0.4 for pressing at all. Review caught it.)
- Gone up too soon (outside the window): `−earlyPenalty − flat`. He has come down, flat-footed and out of position. This step at the window's edge is the one the jump always had.

| value | old | new | why |
| --- | --- | --- | --- |
| flat-footed (`next.du.flat`, new) | 0 | 0.4 | the ordinary play no longer stands in for a jump nobody made |
| swat `bonus` (timed right, against the old ordinary play) | 1.3 | 0.75 | a perfect swat is 1.15 over a man standing (it was 1.3); one at half quality 0.575 (it was 0.65) |
| swat `reachScale` | 0.5 | 0.25 | a swat reached half again as far; now a quarter |
| pick `bonus` | 0.4 | 0.5 | 0.9 over a man standing at its best, so less than the swat: catching it is harder than batting it |
| pick `reachScale` | 0.2 | 0.1 | |
| pick `interceptChance` (a perfect one, neutral hands) | 0.5 | 0.35 | `hands` still moves it (`playBall.perHands`) |

Unchanged: what a miss costs (`beatenStunMs`), `earlyPenalty`, the timing window, the engine-run man's timing error (the carrier's, by `awareness`), the contest's temperature and weights.

`ai.beatenEpa` (0.83 and 0.09 since 2026-12-29, [measured again](defender_completions.md)) re-measured under these: **pick 1.13, swat 0.17 shipped** (was 1.12, 0.08), from 72 league games played with 1.19 / 0.12: 51 catches over a beaten pick (57.5 points), 146 over a beaten swat (24.5). The 48 games of the table below, played with the shipped values: 0.97 (36 catches) and 0.15 (85). Pooled 1.06 and 0.16. The pick number is good to about ±0.2 (a guess from the spread between batches).

## Calibration (labelled targets: real NFL, a game, both teams)

Completions 60 to 66%; interceptions 2 to 2.5% of passes; passes defended 10 to 12% of passes; points 43 to 46.

48 full-length standard league games, same seeds on and off (two sets of 24), carrier switch (`moves.ai.ev`) off:

| | off | on, old physics (12 games; #533's 16) | **on, these physics** | target |
| --- | --- | --- | --- | --- |
| completions | 64.9% | 59.5% (58.7%) | **62.2%** | 60 to 66% |
| passes intercepted | 2.0% | 2.3% (2.7%) | **2.3%** | 2 to 2.5% |
| passes a defender got a hand on (he won or tipped the contest, or batted it at the line) | 9.8% | 15.9% | **12.2%** | 10 to 12% |
| points | 40.2 | 35.1 (37.3) | **37.7** | 43 to 46 |
| jumps a game: pick / swat | 0 | 6.6 / 23.9 | 9.6 / 19.3 | |
| sacks / forced fumbles / missed tackles | 4.3 / 2.5 / 41.5 | | 3.7 / 2.6 / 41.0 | |

- **Points are below the target on and off**: off is 40.2 on these seeds (39.1 in the switch-on run), and the two 24-game sets differ by 9.5 points off (44.9 and 35.4), so the −2.5 here is inside what 48 games can tell (about ± 4, a guess from that spread). Nothing was tuned at points.
- **Both switches on** (`moves.ai.ev` too; 24 games): points 39.3, completions 59.8%, intercepted 2.5%, a hand on 13.8% of passes, missed tackles 17.0. Completions sit just under the range there and points did not rise on this sample; not tuned further on 24 games.
- A further 72 games on (other seeds mixed in, `beatenEpa` 1.19 / 0.12): completions 62.3%, intercepted 2.4%, a hand on 12.7%, points 38.5.
- Values tried and dropped (12 games each): swat 0.8 / pick 0.65 at 0.4 held: intercepted 3.3%; swat 1.0 / pick 0.6: 3.2%, a hand on 16.1%. "Everybody starts `flat` down, jumper or not, with large bonuses": defenders stood nearly always (intercepted 0.9 to 1.5%).

## A person's man (358 throws, `LONG=1 engine/test/next/duAi.test.ts`)

The man a yard off where a slant comes down, nobody else choosing on either side, old physics against these (caught / picked by anybody):

| he | was | now |
| --- | --- | --- |
| is left alone (nothing pressed) | 34% / 9% | **53% / 4%** |
| swats on time | 6% / 1% | 22% / 1% |
| goes for the pick on time | 28% / 18% | 35% / 16% |
| pick pressed late (50 ms) | 32% / 12% | 47% / 6% |
| pick pressed early (640 ms, the window's edge) | 35% / 9% | 52% / 5% |
| swat pressed early (640 ms) | 33% / 8% | 52% / 4% |
| swat pressed too soon (700 ms) | 38% / 8% | 55% / 4% |

**The un-pressed man gives up 19 points more catches (34% → 53%) and picks less than half as many.** That is the change a person will feel: a man you do not play the ball with no longer plays it for you as well as a timed jump would. A press with no timing in it is now worth what not pressing is (52% against 53%); before, mashing early cost nothing either, but a timed swat was near a sure breakup (6%). (your_defender.md's older table, 49% / 7% left alone, was the nearest man wherever he stood; this one holds him a yard off so the two columns are the same throws.)

## What he weighs now, and who goes up

On 3,159 throws (48 games) 38% had a man deciding. Of 1,809 calls: 51% play it as always (3.3 yd off the spot), 30% swat (2.4 yd), 19% go for the pick (2.3 yd). The expected points he weighed, from the offense's side (lower is better for him), averaged over the calls that chose each:

| he chose | play | pick | swat |
| --- | --- | --- | --- |
| play it as always | **−2.01** | −2.78 | −2.11 |
| pick | −2.04 | **−1.38** | −1.81 |
| swat | −2.43 | −2.46 | **−1.83** |

(Rows are different situations, so read across.) A jump is no longer always right: the far man, and the man whose moment has gone, stand. What the snaps then paid the defense (league EPA a call, every throw he was near): play 0.32, pick 1.15, swat −0.02.

- **`hands`** decide pick or swat (a pick held: `playBall.perHands`): the same 80 throws with the man's hands at 100, neutral and 0 give 17, 8 and 2 pick jumps (21, 27, 31 swats).
- **`awareness`** is his timing (`moves.ai.timing`): at 100 he goes up on 59 of 80, at 0 on 22.
- **Height** raises what both jumps are worth where the league plays with height (`body.height.highPointPerInch`, the contest's own high point): 4 inches taller, both values rise; 4 shorter, both fall (`engine/test/next/duAi.test.ts`).

## The two tests that went red with the switch on (run untouched, switch on in a scratch copy)

- `test/league/player_learning.test.ts` "a defender whose man play pays…": **passes**. Catch-point calls in 12 games 73 (it needs more than 50; 49 on the old physics, 225 off): share 0.041 with no record, 0.153 when it has paid, 0.000 when it has cost.
- `test/league/lab.test.ts` "with every forward pass incomplete…": **fails**, on one line: `|WR here| < WR standard / 4`, 0.07 against 0.042 (WR standard 0.167; off 0.314; "here" is 0.07 on or off). It is the lab's 100-snap sample, not what receivers are worth, and the evidence is checked in (`LONG=1 test/league/lab_noise.test.ts`): the receivers' value under standard rules over six lab seeds (6837 is the lab's own):

| snaps, switch | 6837 | 101 | 202 | 303 | 404 | 505 | mean |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 100, off | 0.314 | 0.05 | 0.145 | 0.257 | 0.323 | 0.361 | 0.242 |
| 100, on | 0.167 | −0.04 | −0.054 | 0.195 | 0.357 | 0.487 | 0.185 |
| 400, off | 0.237 | 0.127 | 0.195 | 0.353 | 0.31 | 0.293 | 0.253 |
| 400, on | 0.322 | 0.108 | 0.169 | 0.309 | 0.319 | 0.241 | 0.245 |

  At 100 snaps the seed moves it by 0.31 off and 0.54 on; the switch moves the mean by 0.06, and at 400 snaps by 0.008. Seed 101 at 100 snaps gives 0.05 with the switch **off**, which already fails that test's `> 0.1` on main. The expectation was not edited. For J or the league area: the lab's sample or those lines, in its own PR, before the switch-on.

  **Settled 2026-12-28** (J: "The 1/4 rule seems like an imperfect proxie for simply confirming passes arent being thrown"; "I think we can drop the neighboring rules and revert to 100 now"): the test now counts the rule itself (`LabResult.passes`: 46 forward passes thrown, 0 completed, 0 yards at the lab's 100 snaps, against 35 completed for 354 yards under standard rules) and the three lines that read it off a group's worth are gone (`|WR here| < 0.1`, `CB here < CB standard / 2`, `|WR here| < WR standard / 4`). The lab stays at 100 snaps (400 took 272 s for the test's two labs, over its 240 s limit). With the switch on in a scratch copy the test passes on the lab's own seed. The lines kept still ride the 100-snap sample: over the six seeds above the whole test passes on 5 with the switch off (101 fails `WR standard > 0.1`) and on 3 with it on (101, 202 and 303 fail a value or sign line).

## An adaptive league's seasons with it on (`LONG=1 SEASONS=4 test/league/ai_defender_moves.test.ts`)

A small adaptive league (8 teams, 6 games and playoffs a season, 5-minute quarters, the league's own game config), four seasons each way from the same start; league averages a team a game:

| season | completions off / on | interceptions off / on | points off / on | run share off / on |
| --- | --- | --- | --- | --- |
| 1 | 64.1% / 64.2% | 0.2 / 0.4 | 8.1 / 9.5 | 41.8% / 35.4% |
| 2 | 63.0% / 65.1% | 0.4 / 0.5 | 7.5 / 12.1 | 42.8% / 22.3% |
| 3 | 68.5% / 66.3% | 0.3 / 0.4 | 11.3 / 12.7 | 32.6% / 23.5% |
| 4 | 67.9% / 66.1% | 0.5 / 0.4 | 13.8 / 13.4 | 23.4% / 25.5% |

**Completions hold with it on** (64 to 66% every season) and neither completions nor points fall as staffs adapt; staffs do not run from the pass (run share falls on both sides). About 30 short games a season, so a season's figure is good to a few points (a guess); what it shows is no collapse and no drift, not a recovery to measure.

## Switch-on (its own re-pin PR, unchanged: `DEFAULT_NEXT_DU.ai.enabled` → true)

Moves `games`, `long` and the stepper's `standard full length`; `plays`, `inputs` and the other stepper rows stand. With it on over main at 19b7f465 plus this change (scratch copy, `LONG=1`):

These values predate the second switch-on (switch_on_2.md), which moved main's pins; the switch-on PR recomputes them over the main of its day.

- `games`: `253f1b853864528aaf2621572f89eeea` → `00bbb53410180311c0e62a09cc7b4634`
- `long`: `b978859c0d6254040df91e558c5aa6a4` → `022572157714c251cea033cb0b219474`
- stepper `standard full length`: result `3a129769c67be0c3:17146` → `a1479d37f3252b82:16212`, log `4c4a20b4dbca0bb7:61436` → `4777ca399f42f2cd:56645`

## Open

- Points with defenders on alone (37.7) and off (40.2) are both under 43 to 46; with the carrier's switch on too, 39.3 on 24 games.
- The lab test above.
