# Too easy from the 2-yard line (2026-12-30)

Found by the away run's lane B4: a scripted person at Pro, every ready feature on, real rosters. `test/realism/next/goal_line.tune.ts`.

From the 2 (a two-point try, or fourth and goal) one habit, used every time, scored about four times in five. Computer teams make 45% (1,047 tries). At 80% going for two is worth 1.6 points against about 0.95 for the kick.

| Habit, every time | Scores from the 2 (fresh snaps) |
| --- | --- |
| Slant to Z, thrown half a second after the snap | 82% ± 1 (800) |
| Slant to X, the same | 79% ± 1 (800) |
| Toss, outside zone or inside zone, steered for the edge | 75 to 79% ± 2 (600) |

The defense that learns does not answer it: tries are kept off its film, and filming them changed nothing over 12 games.

## The runs: cause and fix

The corner who turns an outside run back in waits 2.5 yards past the ball. Every other defender's depth shrinks near the goal (`defense.compress`); his did not, so from the 2 he waited past the goal line while the runner crossed it. `next.rf.edge.cornerNearGoal` gives him the same shrink. **On** with #693 (J, 2026-12-30, asked whether both should go in together: "Yes to both"); off in the engine's own defaults.

| From the 2 | Off | On |
| --- | --- | --- |
| Toss to the edge against man (60 snaps) | 92% | 12% |
| Best run habit found, any run and any of 7 carriers | 79% (toss, edge) | 57% (power, lowering the shoulder) |
| Computer teams' two-point tries (240 league games) | 44.8% ± 1.5 | 45.1% ± 1.5 |
| Computer teams, touchdowns inside the 5 | 49.0% ± 1.9 | 48.3% ± 1.9 |

No number was tuned: it is the shrink the others use. It fades out by the 30, where the shrink does.

**With the corner who reads the run sooner** (`next.rf.alley.corners`, lane B2, #646): on alone he makes the goal line worse, because he gets to that wrong spot earlier. Toss to the edge from the 2 against cover 3: 8% now, 95% with it alone, 13% with this fix as well. So the two belong together, this one first. #693 turns the sooner corner on; it needs this fix on with it.

Measured again on main with both built (200 fresh snaps a cell, toss to the edge / inside zone to the edge, share that score):

| | From the 2, cover 3 | From the 2, man | From the 5, cover 3 | From the 5, man |
| --- | --- | --- | --- | --- |
| As shipped | 12% / 23% | 92% / 88% | 9% / 7% | 66% / 73% |
| #693 alone (sooner corner, safety inside) | **97% / 63%** | 100% / 82% | 80% / 40% | 65% / 76% |
| #693 with this fix | 15% / 47% | 6% / 8% | 34% / 37% | 24% / 10% |
| This fix alone | 7% / 34% | 7% / 10% | 9% / 10% | 7% / 10% |

## The slants: open

No call stops both (Z scores 55% to 88% by coverage, X 39% to 92%; cover 3 and tampa are the best answers). Cause not found yet.
