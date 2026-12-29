# Where completions go when defenders play the ball

The question (J's queue, 2026-12-28): with engine-run defenders going up for the ball (`next.du.ai.enabled`, off) a standard league was said to complete 55 to 57% of passes against 60 to 66% intended. Where do the missing completions go? Measured on main at 6855d862, after the contact and bodies switch-on (#551). Nothing was tuned.

## The answer

1. **In the leagues the app makes, none are missing.** Every league the app makes has staffs that learn (`worldOf` in `src/league/saved.ts`). Three of those, 179 games each way, complete 65.2% with it off and **64.4% with it on**. What it costs there is **points: 42.8 a game off, 38.0 on**.
2. **In a standard league (no staffs; used for measuring) about 2 points are missing, not 4 to 9.** 61.1% off, **59.0% on**, 537 games each way. The 56.8% in [switch_on_4](switch_on_4.md) had two faults: 48 games (which move by a point or so either way by luck), and a counter that calls a pass complete only when the man it was thrown to caught it. On the same 48 games that counter says 56.3% where the box score says 57.4% (58.7% and 60.2% with the switch off).
3. **Those 2 points go at the catch, on covered throws, to men who go up.** Below.

| 179 games a league | complete off / on | intercepted off / on | points off / on |
| --- | --- | --- | --- |
| standard, seed 7 | 60.6 / 58.6% | 2.44 / 2.69% | 39.0 / 38.4 |
| standard, seed 11 | 61.4 / 59.3% | 2.50 / 2.47% | 41.2 / 38.2 |
| standard, seed 13 | 61.3 / 59.0% | 2.41 / 2.38% | 39.4 / 40.6 |
| learning staffs, seed 7 | 65.5 / 65.8% | 1.99 / 2.09% | 43.8 / 36.1 |
| learning staffs, seed 11 | 65.0 / 64.2% | 2.04 / 2.06% | 41.7 / 40.5 |
| learning staffs, seed 13 | 65.0 / 63.1% | 2.09 / 1.82% | 42.8 / 37.5 |

One league's completions are good to about 0.5 points and its points to about 1 (standard errors over games; two learning leagues also differ because their staffs learn different things).

## Throw by throw, same seeds

Nothing reads the switch before the ball is in the air, so each throw can be played on from the moment it leaves his hand, both ways, on the same draws (`test/league/du_catch_measure.ts`; 32 standard games, 2,183 throws, 12 draws each). "Standing": the physics of the switch, but nobody goes up.

| nearest defender as it lands | share of throws | caught off | standing | on | share of the loss |
| --- | --- | --- | --- | --- | --- |
| under 1 yd | 11% | 35% | 44% | 30% | 24% |
| 1 to 2 yd | 11% | 40% | 52% | 34% | 31% |
| 2 to 3 yd | 10% | 63% | 66% | 53% | 43% |
| 3 to 4 yd | 12% | 77% | 77% | 76% | 2% |
| over 4 yd | 56% | 70% | 70% | 70% | 0% |
| all | | **63.3%** | 65.8% | **60.9%** | |

- 98% of the loss is on the 31% of throws with a defender inside 3 yards. Standing flat-footed gives the offense 2.5 points back; going up takes 4.9.
- It is not mainly hurried throws: two thirds of the loss is on throws with no pressure.
- **The passer is not overrating throws in general:** as he decides, he gives his throws 63.7% on average, and 63.3% are caught (switch off).

## Is it the passer not knowing?

Tried (branch `sd-both_know`, not merged): the passer works out, for each defender near a throw, which way of playing it pays that man best on his usual timing, with the defenders' own arithmetic, and counts that in his odds. Standard league, the same 537 games: 59.0% became 59.2%, passes intercepted 2.51% both ways, points 39.1 and 39.6. Learning leagues: 64.4% both ways, points 38.0 and 39.0. All inside chance. When he lets go he cannot tell which defender will get there, so knowing what that man would then do moves his odds by 1 point where the jump takes 3. It is not the cause, and it is not worth its code.

## Is it the defender choosing wrongly?

Partly, and against himself. Each choice he made was played out all three ways on the same draws (936 choices):

- He put a pick at 0.36 points less, against standing, than it paid. The swat he had about right (0.03 too high).
- The cause: he weighed a simpler contest than the one that is played. He left out how the receiver goes for the ball, where the passer put it, and the men's styles. Fixing that is its own PR.
- So a defender who chooses better does **not** hand completions back. Those 2 points are what going up for the ball does.

Repeat: `LONG=1 npx vitest run test/league/du_catch_measure.test.ts --silent=false`.
