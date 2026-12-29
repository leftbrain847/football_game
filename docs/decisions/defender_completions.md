# Where completions go when defenders play the ball

The question (J's queue, 2026-12-28): with engine-run defenders going up for the ball (`next.du.ai.enabled`, off) a standard league was said to complete 55 to 57% of passes against 60 to 66% intended. Where do the missing completions go, and what is the cause? Measured over main at 6855d862, after the contact and bodies switch-on (#551). No number was set to reach a rate.

## The answer

- **In the leagues the app makes, about 1.6 points are lost and completions stay inside football:** 65.5% off, **63.9% on**. Every league the app makes has staffs that learn (`worldOf` in `src/league/saved.ts`).
- **In a standard league (no staffs; used for measuring) 3 points are lost:** 61.1% off, **58.1% on**.
- **They go at the catch, on throws with a defender inside 3 yards, to men who go up.** Nothing before the throw changes.
- **What to weigh before switching on is interceptions and points, not completions:** 2.75% picked in learning leagues (1.98% off), and 39.5 points a game (42.3 off).

| 179 or 180 games a league, both teams | complete | intercepted | points |
| --- | --- | --- | --- |
| learning staffs (seeds 7, 11, 13, 17): off | 65.5% | 1.98% | 42.3 |
| on, the defender as he chose before | 64.4% | 1.98% | 38.0 |
| **on, as he chooses now** | **63.9%** | **2.75%** | **39.5** |
| standard (seeds 7, 11, 13): off | 61.1% | 2.45% | 39.9 |
| on, the defender as he chose before | 59.0% | 2.51% | 39.1 |
| **on, as he chooses now** | **58.1%** | **3.42%** | **39.9** |

One league's completions are good to about 0.5 points and its points to about 1 (standard errors over games). Learning leagues also differ because their staffs learn different things: the four with it on are 65.6, 64.1, 61.0, 64.9% complete and 2.73, 2.43, 3.33, 2.52% intercepted.

**The 55 to 57% had two faults.** 48 games move by a point or so by luck; and the counter behind it (`simPlays`) calls a pass complete only when the man it was thrown to caught it. On the same 48 games with it on that counter says 56.3% and the box score 57.4% (58.7% and 60.2% off).

## Throw by throw, same draws

Nothing reads the switch before the ball is in the air, so each throw can be played on from the moment it leaves his hand, both ways (`test/league/du_catch_measure.ts`; 32 standard games, 2,183 throws, 12 draws each). "Standing": the switch's physics, and nobody goes up.

| nearest defender as it lands | share of throws | caught off | standing | on | share of the loss |
| --- | --- | --- | --- | --- | --- |
| under 1 yd | 11% | 35% | 48% | 29% | 24% |
| 1 to 2 yd | 11% | 41% | 53% | 33% | 30% |
| 2 to 3 yd | 10% | 63% | 67% | 51% | 44% |
| 3 to 4 yd | 12% | 77% | 77% | 76% | 2% |
| over 4 yd | 56% | 70% | 70% | 70% | 0% |
| all | | **63.3%** | 66.3% | **60.4%** | |

Standing flat-footed gives the offense 3 points back; going up takes 5.9. Three fifths of the loss is on throws with no pressure.

## Is it the passer not knowing? No

Tried (branch `sd-both_know`, not merged): the passer works out which way of playing each throw pays each defender best, with the defenders' own arithmetic, and counts it in his odds. With the defender as he chose before: standard league 59.0% → 59.2%, intercepted 2.51% both ways, points 39.1 → 39.6; three learning leagues 64.4% both ways, points 38.0 → 39.0. All inside chance. When he lets go he cannot tell which defender will get there, so it moves his odds by about 1 point where the jump takes 3. Not worth its code.

He does have one blind spot, older than this: he gives a pick 0.7% on throws that are picked 2.2% of the time with the switch **off**. Why: [below](#why-the-passer-expects-so-few-picks).

## Is it the defender choosing wrongly? Yes, and against himself

Each choice was played out all three ways on the same draws (936 choices, standard league). He put a pick at 0.36 points less, against standing, than it paid. Two causes, about half each:

1. **He weighed a simpler contest than the one played.** `duAiValues` now also counts the receiver's catch plan and edge, the ball's placement, the men's styles and a ball hawk's hands. His error on a pick: −0.36 → −0.24.
2. **What a beaten jumper costs was out of date or a little off** (`ai.beatenEpa`). Measured again the same way: **pick 0.83, swat 0.09** points a catch (was 1.13, 0.17); 112 full games, 117 catches over a beaten pick (97.6 points), 192 over a beaten swat (18.1). The pick's is good to about 0.2, so this alone is not a clear change; that #551 is why is a guess. His error: −0.24 → −0.11.

| | before | now |
| --- | --- | --- |
| his error on a pick, against standing | −0.36 ± 0.03 points | −0.11 ± 0.02 |
| his error on a swat | +0.03 ± 0.02 | +0.03 ± 0.02 |
| what his choices earned over standing | 0.323 | 0.346 |
| play / pick / swat | 437 / 202 / 297 | 363 / 287 / 286 |

He chose otherwise on 165 of them, worth 0.12 ± 0.04 points more each.

**Still left out of what he weighs:** that he or a teammate may play the man at the catch (`defense.catchPoint`), a teammate winning the ball as a pick, a ball knocked up for anyone, a hit that jars it loose, feet out of bounds, the breakup when the top two are level (`tipMargin`), and the person's own jump. He guesses where everyone will be from how they are running. The last −0.11 may be some of these (a guess).

**So the cause is the jump itself.** A defender who chooses better does not hand completions back; he picks off more. Picks go over real football's 2 to 2.5% because the jump's numbers were set (2026-12-27, [defender_jump_physics](defender_jump_physics.md)) with a defender who undervalued picks, and sat in range partly by his mistake. Moving them now would be setting a number to reach a rate, so they are left alone: J's call.

## Why the passer expects so few picks

He forecasts the coverage by rules it no longer plays by. Judging a throw he takes each defender to keep running the way he is, or to turn and run at the ball if it comes down near him (`threatMargin` in `engine/src/sim/windows.ts`). Since then zones learned to pick up a man and run with him (`next.cv`), and men in man coverage turn with theirs.

Traced on the same 2,183 throws, switch off, 12 draws each:

- 71% of picks are by a man he had out of reach as he decided, 35% by one he had more than 3 yards out. 19% are by a man he counted, 11% come off a tip.
- Of 259 zone men who were in reach when the ball came down, he had 200 more than 4 yards away. Of 58 men covering the receiver himself, 51.

**Tried, in a throwaway build that is not in the repo:** he forecasts each defender by playing the coverage on for 2.6 seconds as if he held the ball. That is close to a perfect forecast, so it is the most this could give. Per league, 179 games:

| | complete | intercepted | yards a throw | sacks | points |
| --- | --- | --- | --- | --- | --- |
| standard, seed 7, off | 60.6 → 62.1% | 2.44 → 2.16% | 6.67 → 7.05 | 5.0 → 6.3 | 39.0 → 38.2 |
| standard, seed 7, on | 58.7 → 59.0% | 3.41 → 2.84% | 6.56 → 6.94 | 5.6 → 6.1 | 38.8 → 40.6 |
| learning, seed 7, off | 65.5 → 65.7% | 1.99 → 2.07% | 6.73 → 7.00 | 5.1 → 6.4 | 43.8 → 41.4 |
| learning, seed 7, on | 65.6 → 65.4% | 2.73 → 2.22% | 6.45 → 6.60 | 3.7 → 4.5 | 39.6 → 39.7 |
| learning, seed 11, off | 65.0 → 64.9% | 2.04 → 1.91% | 6.66 → 7.01 | 4.7 → 5.8 | 41.7 → 44.3 |
| learning, seed 11, on | 64.1 → 64.5% | 2.43 → 2.44% | 6.45 → 6.65 | 3.0 → 4.4 | 40.3 → 39.8 |

- He gains about 0.3 yards a throw in every league. With the switch on, picks fall in two of three.
- He holds the ball longer for it: about one more sack a game. Points do not move clearly either way.
- It makes a league sim several times slower as tried, and it would change today's game. **So it is not built.** If J wants it, the way in is a cheaper forecast (each man's own job, not the whole play), behind a switch.

## Repeat

- Throws and choices: `LONG=1 npx vitest run test/league/du_catch_measure.test.ts --silent=false`
- Whole leagues: the same with `LEAGUES=7,11,13` (box scores, off and on, standard and learning). "As he chose before" needs the commit before this one.
- A beaten jumper's cost: `LONG=1 ONLY=on GAMES=48 npx vitest run test/league/ai_defender_moves.test.ts --silent=false`, and again with `GAMES=64 SEED=5000`.
