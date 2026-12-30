# Runs that pay too much, and why

J, 2026-12-29 (away run, lane B2): break the game on the ground, find the cause before fixing, never a rule against one play. The hunt: `test/realism/next/money_run.tune.ts` (every run by 38 ways to carry it, every pass play by 14 ways for the passer to keep it) and `run_game.tune.ts` (one habit over whole games against the defense that learns). Points are expected points a snap.

## The toss held flat for the sideline

- **What a person does:** calls the toss, holds the stick flat toward the sideline for 1.5 seconds, then turns up. 300 fresh snaps a level, every ready feature on:

  | | Pro | All-Pro | Legend |
  | --- | --- | --- | --- |
  | held flat 1.5 s | 9.8 yards, +0.65 | 9.8, +0.65 | 8.7, +0.51 |
  | the computer's own back, same play | 5.8, +0.18 | 5.0, +0.04 | 3.7, -0.09 |

  Each ± 0.05.
- **Against the defense that learns over a game** (Pro, 16 games of 40 snaps, fourth quarter): held flat 1.5 seconds it falls to +0.16. Held flat 0.9 seconds and then cut up the best way he sees, it goes **up**, +0.52 to +0.75 (11 yards a snap), and the sweep the same way +0.48 to +0.74: once the secondary comes sooner, two men run themselves out of the play sooner.
- **Why, two men:**
  1. **The corner** comes up outside the ball and turns it back in. He waited out his read of any run first, about 1.3 seconds from the snap, while the safety beside him reads an outside run in about half that (the pitch and the ball going his way are plain to see). By the time he believed it the ball was round him.
  2. **The safety in the alley** is meant to stay a yard inside the ball, so a cut back runs into him. He aimed a yard inside where the ball *would* cross his path, and for a ball run flat that is the sideline. He ran there, and the cut went in behind him.
- **The fix** (`next.rf.alley.corners` and `.hip`, **on** in the feature's layer since their switch-on, `src/game/next/rf.ts`): the corner on that side reads it when the safety does, and the safety keeps his place on the ball where it is. No new number. 300 snaps, off to on:

  | run, All-Pro | off | corners | hip | both |
  | --- | --- | --- | --- | --- |
  | toss, flat 1.5 s | +0.64 | -0.32 ± 0.06 | -0.36 ± 0.05 | **-0.58 ± 0.06** |
  | toss, flat 0.9 s, then his best way | +0.52 | +0.01 ± 0.05 | -0.12 ± 0.05 | -0.05 ± 0.06 |
  | sweep, flat 0.9 s, then his best way | +0.56 | -0.10 ± 0.05 | -0.27 ± 0.05 | **-0.22 ± 0.06** |
  | inside zone, outside zone, sweep, an ordinary toss | | under 0.02 | under 0.02 | under 0.04 |

  Against the defense that learns, fourth quarter (12 games): the toss held 1.5 seconds +0.16 to -0.28, held 0.9 seconds +0.75 to +0.38, the sweep +0.74 to +0.16.
- **From the left hash** (every row above is from midfield): the toss held 1.5 seconds +0.70 to +0.15, held 0.9 seconds with the best moves +0.58 to +0.53.
- **What's left:** the toss cut up after 0.9 seconds still pays about +0.4 to +0.5. Most of that is the next section.
- Like the rest of the alley both are only against a carrier a person steers (`personOnly`), so league and watched games do not move.

## A defender on a run cannot plant his foot (`defense.plantRun`, off, J's call)

- **What is wrong:** a runner who reverses plants and drives (`sim.turnCost.carrierPlant`), and so does a man in coverage until the catch (`defense.plant`). A linebacker or safety with a job on a run, and everyone chasing the ball, curves round at his turning speed instead: most of a second, drifting yards off his line. So one false step inside takes him out of any run to the edge.
- **Where it shows most:** third or fourth and 1 at midfield, the sweep held flat 0.9 seconds and then cut up with the best move at each man: 11 yards, 90% first downs, +1.0 a snap on third down and +1.5 on fourth (300 snaps, the two edge fixes on).
- **On** (All-Pro, 300 snaps a row, on top of the edge fixes; change against today):

  | | today | with it |
  | --- | --- | --- |
  | third and 1, sweep, flat 0.9 s and the best moves | 10.9 yards, +0.98 | 5.8, **-0.38 ± 0.07** |
  | third and 1, toss, the same | 8.8, +0.86 | 4.9, **-0.38 ± 0.07** |
  | toss, flat 0.9 s | 9.2, +0.52 | 6.1, **-0.30 ± 0.05** |
  | sweep, flat 0.9 s | 9.5, +0.56 | 5.5, **-0.41 ± 0.05** |
  | outside zone, best way and stiff-arms | 7.8, +0.39 | 5.1, **-0.33 ± 0.06** |
  | inside zone, the computer's own back | 6.0, +0.13 | 4.1, **-0.21 ± 0.06** |

- **Its price, and why it is not simply switched on:** it is the same for everyone, so it takes yards off every run in the league too. 24 league games (seed 7), designed runs without kick returns: about 4.5 yards a carry to 3.8, runs of 10 or more from 10% to 6% (football: about 4.3 and 11 to 12%, from memory). The physics gets truer and the totals get further from football, because something else in the run game was measured without it. Nothing was tuned to make up for it.
- **Over a whole game, best habits, against the defense that learns** (Pro, 14 games of 40 snaps, fourth quarter, each ± 0.1):

  | | today | edge fixes | and the plant |
  | --- | --- | --- | --- |
  | toss, flat 0.9 s, then a juke at each man | 15.6 yards, +1.10 | 10.3, +0.54 | 6.4, +0.20 |
  | sweep, flat 0.9 s, then the best move | 15.3, +1.08 | 6.0, +0.15 | |
  | outside zone, best way and stiff-arms | 6.2, +0.20 | 6.7, +0.24 | |
  | read option given to the back, flat 0.9 s, then the best move | 9.0, +0.48 | 9.9, +0.57 | 4.5, -0.10 |
  | inside zone, best way he sees (8 games for today) | 6.5, +0.20 | | 4.1, -0.05 |

  The person here steers and times his moves better than most people do. The last row is the warning: with the plant an honest inside run stops paying on Pro.
- It moves league games, so its switch-on is a golden re-pin and a change in how running feels.
