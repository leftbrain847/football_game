# The camera before the snap (J, 2026-12-21)

J: "let's have the presnap camera adjustment auto default to 3 seconds before turning back to center on both runs and passes with a 3 that pops up in a dial and can be scrolled up or down", counted from the snap, and every snap starts centered at 3. No throw, stick touch or yards trigger (dropped). `src/game/presnap_camera.ts` (`DEFAULT_PRESNAP_CAMERA`: default, min, max, step, easing, turn speed, dial size); screen wiring in `screen.ts` (`presnapCamStep`). Tests: `test/game/presnap_camera.test.ts`.

- Your ball, lined up: the run stick turns the camera. A turn made before the snap (stick or right-hand dial) holds for the dial's seconds from the snap, then eases to center. The seconds are wall time and stop while the game is held.
- Every new snap, theirs too: centered, seconds back to 3. Change play is the same snap.
- After the snap the stick steers as before, up on the screen staying up while the camera is turned and easing.
- Presentation only: nothing of the camera reaches the engine, the play log or a replay. (A held stick's steer is re-read as the camera moves, as with the dial: those are ordinary logged inputs.)

Defaults J did not name (open to change):
- Center is the picked view's own saved turn (square for Tight, Medium, Wide).
- A turn made after the snap with the right-hand dial, or a view picked then, stays: the timer lets go.
- Stick right turns the field clockwise, the same way as dragging the dial. Speed by how far it is pushed, 60 degrees a second at the rim, held within the dial's 60 degrees.
- The seconds: 0 to 10 by 1; scroll up for longer. The dial sits over the run stick and shows once the camera has been turned, until the snap.
- A thumb still on the stick at the snap does nothing more until lifted (as a press before the snap did).
- A tap on the stick over a receiver still opens his routes.
- The run stick takes 1.5 s of holding still to be picked up and moved (others 0.6 s).
- This ends the dial's turn carrying over from snap to snap (camera.md).
- A thumb that stays on the stick through the snap steers nothing until it lifts and lands again. On a run nobody is stuck: the back runs on at full speed as if the stick were never touched, to the whistle, and the d-pad's moves still work.
- The seconds dial sits over the run stick, else under it, else beside it: the first spot on the screen clear of the d-pad (and its words) and the camera dial (`holdDialCentre`).
- 2026-12-31: one step past 10 is a lock (`HOLD_LOCK`): it stays the whole play; a view saved with it starts every snap locked. The dial covers zoom, height and slide as well as the turn (camera.md).
- 2026-12-31: the right-hand dial is gone; a swipe on open field does what it did here (camera.md).
