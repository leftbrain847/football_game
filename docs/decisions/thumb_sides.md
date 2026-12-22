# Thumb sides: run stick left, d-pad and camera right (J, 2026-12-21)

J: in all game modes the running stick goes to the left thumb, the d-pad and camera to the right thumb. HIKE is small, in the center of the d-pad, on pass and run plays only. Replaces `stick_right_flick_pad_left.md`, the default side in `stick_left_or_right.md`, and HIKE's places in `flick_throw.md` and `tap_only.md`.

- The d-pad is the moves pad (flick_pad.ts), renamed "D-pad" in Place controls. The camera dial sits over it.
- Same sides on runs, passes and defense. On defense the d-pad is not drawn (as before); the stick and dial keep their sides, and the action button takes the bottom corner away from where the run stick is (bottom right; bottom left with Stick right).
- HIKE: one circle (`FlickThrowConfig.hike.padR`, `dpadHike`), drawn over the pad. Not on the stick. None on defense, while watching or in Oklahoma Run (it snaps itself).
- Everyone starts on the new layout once: new keys `football-game.controls-side.v2`, `.control-places.v2`, `.control-places.pass.v2`. The v1 values stay stored, unread.
- The left-handed mirror stays in Settings ("Stick and d-pad"): Stick left (standard) or Stick right.
- Decided in the build: a pass's and a run's default spots are the same (each still saves its own). The off throw stick's pass spot is the d-pad's corner, so the camera framing reads the same numbers as before. The portrait safe top (162) is unchanged: moving it would gain nothing for the defaults.
- After review (2026-12-21): inside HIKE's circle HIKE always wins (a man standing there never takes the tap). Where the controls can't all fit apart (the field beside the route card on a small phone held sideways), the camera dial gives way (not drawn, not hit) rather than covering the d-pad; the camera toggle stays. A dial or stick you placed by hand is not moved out of the action button's way.
