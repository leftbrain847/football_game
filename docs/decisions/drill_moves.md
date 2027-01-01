# Moves in the lessons and drills

**In since 2026-12-31 (J, 19:44 ET: OK to merge #816).** From "What changed today": "The fix is real contact and timing in the drill. Then hits land on touch and spins go around the tackler." Default taken: good timing always wins, bad timing doesn't.

## What was wrong
In the running lesson a won truck or stiff-arm landed at the end of the tackler's reach (1.6 yards apart on Pro and up) and moved him 0.8 to 1.2 yards in one 50 ms step. A won spin ran on through the edge of him (0.9 yards apart, centre to centre). A move also won up to 0.9 s early.

## What it does now
- `moves.touch` (`engine/src/config/moves.ts`, `engine/src/sim/touch.ts`): the shove waits until the two men touch (1.15 yards centre to centre, or as near as they get), then takes 0.2 s. A won spin carries the runner round him, 1.35 yards to the side, the way you flicked. No odds change.
- It is left out of the engine's defaults, so no game and no league has it. Set by `DRILL_TOUCH` (`src/game/tutorial.ts`) in the running lesson, Two in a row and Fight free.
- A move pressed right after waits for the hit to finish, so a quick second one can't cancel the first. A spin with no way asked for (the R key) goes away from him, or the other way if that is out of bounds.
- A move wins in the last half second before he gets there (`SURE_MOVE`); sooner is wasted. The second of Two in a row may go up to 0.9 s early, as before: the first has slowed you. Running flat out, a man comes into range about 0.4 s away, so there only a press before he is in range (6 yards) is too soon; at a jog the half second is what bites.

## Questions for J
1. **Tighter timing in the running lesson?** With each move's real best moment (truck and stiff-arm the last 0.3 s, spin and hurdle 0.35 s, juke 0.5 s) a flick at 0.45 s would fail for all but the juke. Existing tests say such a press must win (`lesson_run_features.test.ts`, 450 ms and up), and tonight's rules don't let a test's answer change. Recommendation: play this first; if early flicks still feel too easy, say "real timing in the drill".
2. **The real game.** The same early, one-step shove is there, and spins have no way round. Turning `moves.touch` on in games moves men, so it moves league results: it needs its own measured step (points, yards a carry, broken tackles over several leagues) and pinned results re-made. Recommendation: do it, on its own, after the new learning is settled.
