# A person's ball speed (throw speed input)

- **What** (J, 2026-12-12, item 12b, "important for gameplay"): the person's `throw` and `throwAt` inputs take an optional `speedYdsPerS`, the ball's speed out of his hand in yards a second (the engine's unit; 1 mph = 1760/3600 yd/s). Engine QBs never send it.
- **Held to his arm** (`qb.inputSpeed`, `inputBallSpeed` in `engine/src/sim/throwBall.ts`): at most `ballSpeed` × his arm (throw power) × `topFactor` 1.35 (his bullet; about 29.7 yd/s, 61 mph, for an average arm), at least `minYdsPerS` 12 (about 25 mph, a soft lob); the arm's top wins if it's lower. On the move it still comes out slower (`qb.pocket.throwSpeed`, `movingSpeedShare`).
- **What it moves**: the flight time (and so the arc, drawn from the flight time), the lead on a receiver (`aimAt`), and the wind's push (its time aloft). The style (touch/bullet) still sets the miss and the catch bonus; the speed doesn't change those. The arm's range under gravity (`rangeYds`) is unchanged.
- **Absent** (or 0, NaN, negative): the engine's own speed for the style, bit for bit: no fingerprint or `PLAY_LOG.engineVersion` change.
- **Play log**: `fact_input.e` carries it on `throw`/`throwAt` rows (0 = none), so a snap replays exactly. No schema bump: rows from before read 0.
- **Next** (game_screen): the flick sends its mph as `speedYdsPerS` and takes its top from the engine's (`inputBallSpeed(qb, Infinity, config)`).
- Tests: `engine/test/throwSpeed.test.ts`, `test/league/playlog.test.ts` ("a person’s ball speed").
