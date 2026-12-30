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
- **What's left:** the toss cut up after 0.9 seconds still pays about +0.4 to +0.5. One likely part, not settled: a defender playing the run curves round where a runner or a man in coverage plants his foot (lane B2’s log, 2026-12-30).
- Like the rest of the alley both are only against a carrier a person steers (`personOnly`), so league and watched games do not move.
