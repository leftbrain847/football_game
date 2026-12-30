# Runs that pay too much, and why

J, 2026-12-29 (away run, lane B2): break the game on the ground, find the cause before fixing, never a rule against one play. The hunt: `test/realism/next/money_run.tune.ts` (every run by 38 ways to carry it, every pass play by 14 ways for the passer to keep it) and `run_game.tune.ts` (one habit over whole games against the defense that learns). Points are expected points a snap.

## The toss held flat for the sideline

- **What a person does:** calls the toss, holds the stick flat toward the sideline for 1.5 seconds, then turns up. 300 fresh snaps a level, every ready feature on:

  | | Pro | All-Pro | Legend |
  | --- | --- | --- | --- |
  | held flat 1.5 s | 9.8 yards, +0.65 | 9.8, +0.65 | 8.7, +0.51 |
  | the computer's own back, same play | 5.8, +0.18 | 5.0, +0.04 | 3.7, -0.09 |

  Each ± 0.05.
- **Why:** the corner's job on a run outside is to come up outside the ball and turn it back in. He waited out his read of any run first, about 1.3 seconds from the snap, while the safety beside him reads an outside run in about half that (`next.rf.alley`: the pitch and the ball going his way are plain to see). By the time the corner believed it the ball was round him.
- **The fix** (`next.rf.alley.corners`, **off** until its switch-on): the corner on that side reads it when the safety does. No new number. Same 300 snaps, off to on:

  | run | off | on | change |
  | --- | --- | --- | --- |
  | toss, flat 1.5 s, Pro | +0.75 | +0.36 | -0.39 ± 0.06 |
  | toss, flat 1.5 s, All-Pro | +0.64 | +0.32 | -0.32 ± 0.06 |
  | toss, flat 1.5 s, Legend | +0.46 | +0.13 | -0.33 ± 0.05 |
  | sweep, flat 0.9 s | +0.56 | +0.45 | -0.10 ± 0.05 |
  | toss, flat 0.9 s, then the best way he sees | +0.52 | +0.53 | +0.01 ± 0.05 |
  | inside zone, outside zone, power, counter, an ordinary toss | | | none over 0.04 |

- Like the rest of the alley it is only against a carrier a person steers (`personOnly`), so league and watched games do not move.
