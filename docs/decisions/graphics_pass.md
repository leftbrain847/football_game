# Graphics pass

J, 2026-12-24: "Make the graphics ps5 level or better. Some obvious starting points are qb throwing (he faces the wrong way etc) but in general. Watch a clip, pick a target, make it better and repeat."

How it is worked: `tools/clip/shoot.mjs` saves frames of a seeded snap from the real replay (docs/areas/game_screen.md, "Looking at the graphics"); each target below was seen in frames first and checked in frames after. Changes are always on (no switch) unless a line says otherwise, and are presentation only: the engine and every result are untouched.

- **The throw** (2026-12-24). Seen: the instant the ball left, the passer snapped 180° to face his own end line (the engine's facing, his drop's velocity), and the throwing clip started from its wind-up after the ball had gone, then was cut 0.3 s in. Now: the clip starts cocked just short of its release (`throwFrom` 0.55 s of 3d_engine's `throw`, release at 0.65 s) and plays its follow-through as a one-shot; with the ball away he faces it (`shownFacing`); and no figure on his own feet turns faster than 14 rad/s (`maxTurnRadPerS`), so a facing that flips in one tick is turned through. Not done: turning to the target before the release (live, the throw is only known as it happens; Next gameplay's Movement lane winds up first, behind its switch).
