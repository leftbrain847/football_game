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

With `next.du.ai.enabled` on, `resolveConfig` lays these **under** every other layer as the new defaults (`withJumpPhysics` in `engine/src/config/game.ts`, after `withEvPhysics`; `evScaled`): a value nobody changed becomes the new one; one a league, a difficulty level or a drill changed keeps its proportion to the old default (an old default of 0 has no proportion: the changed value stands). They are the contest's for **everybody**, a person's man included. Off, nothing is read and nothing moves (pins hold).

| value | old | new | why |
| --- | --- | --- | --- |
| flat-footed (`next.du.flat`, new): off the contest score of a defender who plays the ball without going up | 0 | 0.4 | the ordinary play no longer stands in for a jump nobody made. A man playing the receiver (`catchPoint` man) is not playing the ball: untouched |
| swat `bonus` (timed right) | 1.3 | 0.5 | with `flat`, a perfect swat is 0.9 over a man standing (it was 1.3), 0.5 over the old ordinary play |
| swat `reachScale` | 0.5 | 0.25 | a swat reached half again as far; now a quarter |
| pick `bonus` | 0.4 | 0.35 | catching it is harder than batting it |
| pick `reachScale` | 0.2 | 0.1 | |
| pick `interceptChance` (a perfect one, neutral hands) | 0.5 | 0.4 | `hands` still moves it (`playBall.perHands`) |
| gone up too soon (outside the window): `-earlyPenalty` | −0.35 / −0.9 | also `-flat` | he has come down: flat-footed like a man who never went up, and out of position besides (`jumpBoost`) |

Unchanged: what a miss costs (`beatenStunMs`), the timing window, the engine-run man's timing error (the carrier's, by `awareness`), the contest's temperature and weights.

`ai.beatenEpa` re-measured under these: **pick 1.19, swat 0.12** (was 1.12, 0.08). 80 league games: 55 catches over a beaten pick (65.2 points), 171 over a beaten swat (19.9). A second 48 games played with those values: 1.07 (32 catches) and 0.13 (89); pooled 1.14 and 0.12. The pick number is good to about ±0.2.

## Calibration (labelled targets: real NFL, a game, both teams)

Completions 60 to 66%; interceptions 2 to 2.5% of passes; passes defended 10 to 12% of passes; points 43 to 46.

48 full-length standard league games, same seeds on and off (two sets of 24), carrier switch (`moves.ai.ev`) off:

| | off | on, old physics (12 games; #533's 16) | **on, these physics** | target |
| --- | --- | --- | --- | --- |
| completions | 64.9% | 59.5% (58.7%) | **62.5%** | 60 to 66% |
| passes intercepted | 2.0% | 2.3% (2.7%) | **2.25%** | 2 to 2.5% |
| passes a defender got a hand on (he won or tipped the contest, or batted it at the line) | 9.8% | 15.9% | **12.1%** | 10 to 12% |
| points | 40.2 | 35.1 (37.3) | **37.4** | 43 to 46 |
| jumps a game: pick / swat | 0 | 6.6 / 23.9 | 8.7 / 20.5 | |
| sacks / forced fumbles / missed tackles | 4.3 / 2.5 / 41.5 | | 3.9 / 2.6 / 40.8 | |

- **Points are below the target on and off**: off is 40.2 on these seeds (39.1 in the switch-on run), and the two 24-game sets differ by 9.5 points off (44.9 and 35.4), so the −2.8 here is inside what 48 games can tell (about ± 4). Nothing was tuned at points. The carrier's switch moves them:
- **Both switches on** (`moves.ai.ev` too; 24 games): points 43.3, completions 59.7%, intercepted 2.4%, a hand on 13.4% of passes, missed tackles 17.4. Completions sit at the low edge there; not tuned further on 24 games.
- The second set alone: completions 62.0%, intercepted 2.3%, a hand on 11.9%.

## What he weighs now, and who goes up

On 3,101 throws (48 games) 38% had a man deciding. Of 1,767 calls: 49% play it as always (3.3 yd off the spot), 32% swat (2.4 yd), 20% go for the pick (2.4 yd). The expected points he weighed, from the offense's side (lower is better for him), averaged over the calls that chose each:

| he chose | play | pick | swat |
| --- | --- | --- | --- |
| play it as always | **−1.94** | −2.77 | −2.00 |
| pick | −2.06 | **−1.40** | −1.84 |
| swat | −2.38 | −2.50 | **−1.89** |

(Rows are different situations, so read across.) A jump is no longer always right: the far man stands. What the snaps then paid the defense (league EPA a call, every throw he was near): play 0.37, pick 0.87, swat 0.06.

- **`hands`** decide pick or swat (a pick held: `playBall.perHands`): the same 80 throws with the man's hands at 100, neutral and 0 give 24, 16 and 3 pick jumps (20, 28, 38 swats).
- **`awareness`** is his timing (`moves.ai.timing`): at 100 he goes up on 60 of 80, at 0 on 31.
- **Height** raises what both jumps are worth where the league plays with height (`body.height.highPointPerInch`, the contest's own high point): 4 inches taller, both values rise; 4 shorter, both fall (`engine/test/next/duAi.test.ts`).

## The two tests that went red with the switch on (run untouched, switch on in a scratch copy)

- `test/league/player_learning.test.ts` "a defender whose man play pays…": **passes**. Catch-point calls in 12 games 58 (it needs more than 50; 49 on the old physics, 225 off): share 0.052 with no record, 0.193 when it has paid, 0.000 when it has cost. Fewer than off because a man who goes up is not at the catch point playing the man; more than on the old physics because fewer go up.
- `test/league/lab.test.ts` "with every forward pass incomplete…": **fails**, on one line: `|WR here| < WR standard / 4`, 0.07 against 0.047 (WR standard 0.187; off 0.314; the old physics 0.215; "here" is 0.07 on or off). Checked: it is the lab's 100-snap sample, not what receivers are worth. The same lab at 400 snaps gives WR standard 0.324 on and 0.237 off (the other way round) and 0.011 with no passing. The test's 4-to-1 ratio sits inside that noise at 100 snaps, and a no-passing WR "worth" 0.07 is itself noise. The expectation was not edited. For J or the league area: the lab's sample or that line, in its own PR.

## Switch-on (its own re-pin PR, unchanged: `DEFAULT_NEXT_DU.ai.enabled` → true)

Moves `games`, `long` and the stepper's `standard full length`; `plays`, `inputs` and the other stepper rows stand. With it on over main at 19b7f465 plus this change (scratch copy, `LONG=1`):

- `games`: `253f1b853864528aaf2621572f89eeea` → `d1d26841717faeeca0086488cec058f8`
- `long`: `b978859c0d6254040df91e558c5aa6a4` → `e648c3be8a3cb04ec5418279ffc19f72`
- stepper `standard full length`: result `3a129769c67be0c3:17146` → `8b52a5713e224ca3:16576`, log `4c4a20b4dbca0bb7:61436` → `fe90cbb16ee971c0:56145`

## Open

- Points with defenders on alone (37.4) and off (40.2) are both under 43 to 46; with the carrier's switch on too, 43.3.
- The lab test above.
- A season of an adaptive league with it on (do offenses throw away from the men who go up?) has not been run.
