# Input to response

Lane PF of the 2026-12-23 away run: "count ticks and frames from touch to visible motion; remove any that aren't needed."

- **A fresh press does not wait for its tick, while Next gameplay is on.** The engine ticks every 50 ms, so a press used to wait up to 50 ms to reach it. A snap, move, throw, take-over or a stick's first push now runs the next tick on the next frame, and the clock owes the time back. The engine gets the same input on the same tick number, no tick is added, and nothing moves faster on screen. The camera stays on the plain clock.
- **Off by default** (`DEFAULT_INPUT_RESPONSE`: `early` false, `withNext` true): it changes how the game feels, so J picks. Never in Oklahoma Run, shared-score games or a league snap played back.
- **Left waiting on purpose:** gestures that need the lift or a hold (HIKE is also a swipe pad, tap to throw is also a hold for a bullet). Acting on the press would change what they mean.
- **Not done:** drawing your man's turn ahead of the engine. Steering already shows in one frame, and the two would disagree.

## Measured (headless, fake clock, 16 ms frames, 29 press phases; no browser or display delay)

Milliseconds from the press, min / median / max.

| Input (finger lifts at) | Reaches the engine: before | after |
| --- | --- | --- |
| Hike (64) | 66 / 88 / 123 | 65 / 73 / 80 |
| Run stick | 4 / 27 / 61 | 1 / 9 / 16 |
| Juke (32) | 33 / 60 / 96 | 33 / 41 / 48 |
| Tap to throw (80) | 81 / 102 / 128 | 81 / 89 / 96 |
| Defender steer | 2 / 25 / 46 | 1 / 8 / 16 |
