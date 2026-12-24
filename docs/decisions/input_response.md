# Input to response

Lane PF of the 2026-12-23 away run: "count ticks and frames from touch to visible motion; remove any that aren't needed."

- **A fresh press does not wait for its tick, while Next gameplay is on.** The engine ticks every 50 ms, so a press used to wait up to 50 ms to reach it. A snap, move, lateral, scramble, throw or defender's take-over or action now runs the next tick on the next frame, and the clock owes the time back. No tick is added, nothing moves faster on screen, and the camera stays on the plain clock. Timed snaps (their snap count) run early too.
- **What is the same, and what is not.** A press by itself reaches the engine on the same tick number, so the play is the same. An input that arrives while the tick is owed goes into the tick after: up to a tick more than on the plain clock, longer in real time at slow game speeds (200 ms a tick at 0.25x). So in a drag through a press (a thumb on a stick while a move or snap goes in, or after a flick the run stick reads as a move), later samples can land a tick later and the play can differ. The log records what the engine took, so it still replays bit for bit.
- **Off by default** (`DEFAULT_INPUT_RESPONSE`: `early` false, `withNext` true): it changes how the game feels, so J picks. Never in Oklahoma Run, shared-score games or a league snap played back.
- **The sticks never bring a tick forward.** Tried first: the run stick, pocket stick and defender stick ticked early on their first push. A touch in the dead zone spent it on "straight ahead" (run stick, push 16 ms after the touch: median 63 ms to the engine against 28). Counting only a thumb outside the dead zone fixed that, but a drag that curves has its first sample off the final way, and ticking on it left the final way a tick behind (median 73-82 ms against 57-62, all three sticks). Waiting for two samples to agree was not built: a thumb that pushes and holds sends no second sample. Cost of leaving them out: a stick is no quicker than before.
- **Also left waiting:** gestures that need the lift or a hold (HIKE is also a swipe pad, tap to throw is also a hold for a bullet). Acting on the press would change what they mean.
- **Not done:** drawing your man's turn ahead of the engine; the two would disagree.

## Measured (headless, fake clock, 16 ms frames; no browser or display delay)

Milliseconds, min / median / max, 29 press phases, from the press to the engine.

| Input (finger lifts at) | Off | On |
| --- | --- | --- |
| Hike (64) | 66 / 88 / 123 | 65 / 73 / 80 |
| Juke (32) | 33 / 60 / 96 | 33 / 41 / 48 |
| Tap to throw (80) | 81 / 102 / 128 | 81 / 89 / 96 |
| Run stick, pressed already pushed | 4 / 27 / 61 | same |
| Defender stick, pressed already pushed | 2 / 25 / 46 | same |

Touch the centre, then drag (16 press phases, push 8, 16, 24, 40 or 80 ms after the touch): median / max from the first sample outside the dead zone, the range over the five delays. On equals off in every case, input for input and tick for tick.

| Stick | Straight push, off and on | Curve from 60 degrees off, final way, off and on |
| --- | --- | --- |
| Run | 27-30 / 54-64 | 59-62 / 88-96 |
| Pocket | 25-28 / 45-48 | 57-60 / 77-90 |
| Defender | 25-28 / 46-48 | 57-60 / 77-80 |
