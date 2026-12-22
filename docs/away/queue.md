# Queue: lane FG (J's UAT list, 2026-12-21)

J's decisions are final. Work top to bottom. The order puts work that should not need a gate first. "Lead" lines are from the guide reading `main` at 9ba5000, not from a test: confirm before relying on them.

## [x] FG1. Toy soldier paint at every detail level (J's item 1): #395
- J: zooming in brings back the team uniform (the closer, more detailed model drops the paint). Same coat of paint at every detail level. No mechanics change.
- Lead: `FieldPlay.pickDetail` (`src/client/game/world.ts`) repaints a level built late. That line landed in #391 today, so J's test may predate it. Reproduce on `main` first. Check every path that builds or shows meshes: `buildFigure`, `rebuildFigure`, `prewarmLevels`, `detail.set` in `engine_kit.ts`, the possession-change pre-build, and the replay.
- Keep the deliberate exceptions: the Uniform highlight's followed players, and the replay Close-up's face.
- Done when: a test builds a painted man, switches through every level in both directions, and finds only the paint material each time; the same after a rebuild. If `main` is already right, ship the test alone and say so.

## [x] FG2. Play picker for the d-pad (first part of J's item 4, pure code): #396
- New pure module in `src/game/` plus tests; nothing calls it yet. In: direction, formation, the plays on offer. Out: a play. Rules in a config object:
  - up: deep pass. At least 1 deep route; more deep routes rank higher.
  - up-right: intermediate pass.
  - down: short pass.
  - down-right: short-to-intermediate pass.
  - up-left: outside run or toss.
  - down-left: inside run. Hole between the guards, else between the tackles.
  - left/right: flip the selected play to that side.
- A simple rule, no over-engineering. Expected points only breaks ties, and only if already cheap to read.
- Lead: route depths are in `engine/src/config/playbook.ts`, pass depth and run ids in `engine/src/config/plays.ts`, holes in `engine/src/config/run.ts` (`hole.x`), line spacing in `formation.lineSplitYds`, flip in `src/game/flip.ts`.
- Every direction must always find a legal play in every formation, including a staff book that lacks a type: a documented fallback order ends in a play. Test every direction x every formation x every book the game offers.

## [x] FG3. Tap to pass is the only throw (J's item 3): #398, #399
- Remove flick and pull-back passing from the game and Settings, with the Throw tuning button and anything only they use (settings rows, help, hints, lessons, demo, the throw stick). Keep the code in the repo, unreachable, with a short note on how to bring it back. A stored Flick or Slingshot choice reads as tap.
- Flicks that are runner moves (juke, spin, truck) are not passing: they stay.
- Tap to pass must not change. First PR: tests on unchanged `main` that record the exact inputs tap sends (tap, hold, drift, on a dot, open field, behind the QB, on a control). Second PR: the removal, with those tests untouched and green.
- Lead: `flick_throw.ts`, `sling_ring.ts`, `throw_control.ts`, `throw_tuning.ts`, `flick_draw.ts`, `hike_spots.ts`, `src/client/difficulty.ts`. `flick_draw.ts` also draws the camera dial and hike, so split what is shared. HIKE sits on the throw control on a pass today; until FG6 lands, hike must still work in every mode.

## [x] FG4. Camera trio (J's item 5): #400, #407
- Default trio in every gameplay mode: Tight = zoom x0.26, Medium = x0.39, Wide = x0.68; all at Line 33%, height 1.0 m. Config objects. Current landscape-to-portrait behavior unchanged: only values and names change. See Q1 for the base shot.
- The Custom 1/2/3 slots and the Classic camera stay. A stored old choice maps to a new one, by config.
- Lead: `CAMERA_MODES` in `camera_tv.ts` and `camera_classic.ts`, `src/client/camera_mode.ts`, `src/game/custom_views.ts`, `src/game/camera_adjust.ts`. `test/game/custom_views.test.ts` pins `['tight', 'wide', 'auto']`: likely a gate. `classic_camera.test.ts` must stay untouched and green.

## [x] FG5. Buttons into the pause menu (J's item 6): #402
- J, 16:42: Change play and Flip disappear (the d-pad does them); tapping a receiver still opens routes. They go in the same step as FG7's d-pad, so the game is never without a way to change the play.
- Every button except the camera toggle moves into the pause menu, in every gameplay mode. Learn to play also keeps ?. See Q2 for what counts as a button.
- Lead: the corner buttons are made in the `Hud` constructor (`hud.ts`: leave, ?, pause, sound, gear, camera); the line's buttons in `screen.ts` (Change play, Flip, Take over, Sim). `hud_fade.test.ts` pins the corner buttons: likely a gate.
- Nothing becomes unreachable: list each button and where it went in the PR.

## [x] FG6. Thumb sides and hike (J's item 2): #403
- All game modes: running stick on the left thumb, d-pad and camera on the right. Hike is small, in the center of the d-pad, on pass and run plays only.
- Replaces `docs/decisions/stick_right_flick_pad_left.md`. See Q3 for saved positions and the left-handed mirror.
- Lead: `control_places.ts` (`defaultPlaces`), `flick_pad.ts` (`controlSpots`), `two_thumbs.ts`, `controls_side.ts`. `control_places.test.ts` and `pass_layout.test.ts` pin the old sides: likely a gate.

## [x] FG7. Before the snap (rest of J's item 4; needs FG2 and FG6): #404, #405
- Identical in landscape and portrait.
- Left stick rotates the camera before the snap. The turn holds for a set time, then the camera recenters, the same on runs and passes: 3 seconds by default. The number shows on a small dial the player scrolls up or down (J, 2026-12-21 15:22, replacing the earlier throw, stick-touch and 5-yards-past-the-line triggers: "That way the player can always control it and we don't have to use a game feature as a proxy"). Default, range, step and easing are config; the countdown starts at the snap. Every snap starts centered, with the dial back at 3 (J, 16:42).
- Right d-pad: a tap on the center hikes; a swipe from or through the center never hikes. The eight directions call FG2's picker.
- Two PRs: camera on the stick, then the d-pad. Tests: a swipe starting at, ending at and crossing the center never hikes; each direction in both orientations; the turn holds for the chosen time and then recenters, on a run and on a pass, at the default and at a changed number, with no other trigger.

## [x] FG8. The d-pad after the whistle (J, 2026-12-21 23:51): #411
- Up pressed repeatedly: hurry-up, the last play lined up at once. Down pressed repeatedly: spike. Timeout stays in the pause menu. The d-pad before the snap is unchanged.

## [x] FG9. Defense camera options (J, 2026-12-21 23:51): #412
- Tight, Medium and Wide as everywhere. An option to stand behind the defense, and a tight view centered on the man you control.

## [x] FG10 (not reproduced, no change). League games: a refused audible or carrier change may leave no HIKE button
- Found by reading the code, not reproduced. Reproduce first.

## [x] FG11. Oklahoma Run: chasers and the looping field (J, 2026-12-22 02:10): #413
