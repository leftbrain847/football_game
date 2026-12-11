# Camera

- **Camera:** runs zoom in on the play; passes stay wide until the ball is thrown. J (2026-12-04, `cameraInput` in `src/game/camera.ts`, settings `CameraConfig.frame`): frame the 22 and their routes plus a margin, never the field's width or the throw range (a test holds the shot equal on a 40 to 120 yd field); a pass widens with the ball to its target and tightens on the catch; your run is the box ±1 yd from the call, reached fast (`quickEaseS`); once someone carries, see **Ball in the middle** below (the carrier ±1 yd shot is gone). Auto/Tight/Wide (`withCameraMode`) sit on top. Edge pointers (`src/game/pointers.ts`, always on): a receiver off the screen gets an arrow at the edge, gold when his dot is lit; a slingshot aimed off the screen toward one throws to him. The all-22 radar (gear sheet, `football-game.radar.v1`, SVG in `hud.ts`): tap a receiver to throw. Sideways with the sideline shot on (`landscapeSideline`), your carrier stands `carryAtX` (0.4) across (`fitCarry` → `fitCarrySideline`, `screenAcross`). Catch dots (J: "the throw target spots go off camera"): `FramingInput.catchPoints` (the screen's dots, every mode) are kept in the wide shot with a `frame.catchPadYds` box round each. `test/game/screen_camera_harness.ts` runs the moving rig tick by tick as the screen does; `test/game/carry_frame.test.ts` (the ball in the middle and the carry shot's width, below) and `test/game/throw_dots.test.ts` (slants, the tutorial's read lesson: every dot on screen every frame).
- **Tight and Wide held sideways** (J, 2026-12-11, PR #245): *superseded the same day by **The broadcast camera** below.* It reached J's framing numbers (line 55–60% down, 10 behind to 60–65 ahead, players 3–4%) with a low, close camera and a wide lens (16 m back, 22 m up, 61°), which gave a steep view with heavy convergence; J asked for the TV camera's height and angle instead.
- **The broadcast camera** (J, 2026-12-11: "Fix cameras to match their height and angle"; `CameraConfig.broadcast`, `broadcastShot` / `broadcastPlace` in `src/game/camera.ts`). Every shot stands the camera where the TV's all-22 camera stands: high and far behind the offense with a long lens. Estimate (no TV photo was available to the session, so from J's description and broadcast frames: the field 30 yd past the line about 0.7 as wide on screen as 10 yd behind it, a 5 yd strip near the bottom about 1.8–2x as tall as one 30 yd out): the line seen from 25° up, 100 m away (42 m up, 91 m back: a press-box / high end-zone camera), a 14° vertical lens sideways holding 60 yd across at the line (both sidelines from either hash). Sideways that puts the line 60% down, ~21 yd behind to ~58 past it, players ~7% of the screen tall (were 3.7%), width ratio 0.73 and strip ratio 1.8 (were 0.46 and 4.5). Upright the same camera at 25° cannot hold the field's width without the frame's top going over the horizon (the dark band J saw), so upright it stands higher: 42° up, 120 m away (as steep as the field's width allows: steeper and the 11 px player floor in `framing.test.ts` fails); the line 60% down, about three times as much ground past it as behind, the frame's top 16° under the horizon so it lands on the field or in the far stands, never over them. **Wide** is that shot all play in both orientations, held (not re-aimed at the ball), every player kept (led 0.5 s, 1 yd pad), following the ball once it is 15 yd past the line. **Tight** is Wide's frame shrunk by `modes.tight.distK` (0.65) round the ball, from 0.65 of the distance: the same angle and lens, closer (it replaces the low close box shot upright and `tightSideways`). **Tight holds your receivers sideways** (third #253 review: Tight on a pass is unplayable without them; main's sideways Tight test restored): with `modes.tight.keepOffense.landscape` the lens widens before the snap to hold your whole offense where it stands (both widest receivers, the backs) and the box defenders, all of them 0.14-0.74 down, the QB and backs below the line, and all play the catch dots and a lesson's points where they really are. At midfield that is a 17.8° lens against Wide's 14.4°, the pitch within 0.4°, players 1.25x Wide's (were 1.3x+ with the receivers off the screen). Upright it is off (`keepOffense.portrait`): the splits span the field's width (the widest receivers at 0.02 and 0.98 across, as in Wide's frame), so holding them gave a 63° lens against Wide's 43° and players 1.000-1.003x Wide's, Tight no tighter than Wide; upright Tight frames the box as main's did and split ends fall outside with their edge pointers (J's call whether upright Tight should hold them anyway). **Auto** is J's framing rule as before, the camera at the broadcast angle and distance and the lens doing the zooming (the carry shot no longer drops lower and closer). **The stands** (revised after the #253 review): the stands are a box round the field (end and sideline stands, three tiers each a seat surface from its front edge to its back, the back solid behind it; `CameraConfig.stands`, held to the venue bowl by a test). Walking out along the line of sight, the line stays 2.5 m over the seats (the crowd's heads) and the camera stops 3 m short of the first place it wouldn't: in front of a tier's front edge, never between the decks or at head height. Sideways this brings the camera in from your own 1 to about your own 30 (at your 30 the 100 m camera would sit inside the third tier); upright (42°) it clears the stands. The rig's widest lens is 100° (`rig.fov.max`) so it widens instead of dollying back past the clamp. **The frame's top** never passes over the far stands' top (8 m under it, for the rig's lag): Wide and Tight look nearer when a deep route or a short field would carry it there (`topOnStands`). **The fit's cost** (second review): Wide and Tight work the rig out at rest in closed form (`restShot`, held to the rig by a test) and search the look-ahead from a closed-form guess (`aheadFor`, then false position), about 6 tries instead of 30-60 rig builds: 0.04-0.11 ms per frame for the whole camera step (framing, mode, aim) in Node under load, main 0.01-0.04 ms on the same run (before: 1.0-1.9 ms for the mode step alone). **The throw stick** (#255) sits on the QB before the snap, so the framing places it: in every mode and orientation the QB is where the stick fits whole inside the safe area, clear of the corner controls (tested). **The dark wedge** upright was the stadium's ground plane (one quad, two triangles 170 m each way, 3 cm under the turf) drawing over the far turf: the far camera stands over it, so one triangle runs behind the camera and is clipped at the near plane, and its interpolated depth comes out centimetres short; the edge was the quad's diagonal. Found by hiding meshes one at a time at a wedge frame (only `stadium_ground` cleared it). The stage now cuts that plane into 16 x 16 squares after building the stadium (`StageConfig.groundGrid`, `gridQuad` in `src/client/game/stage.ts`); 24 frames over three thrown passes upright showed no wedge (it showed in about a third of frames before). Tested in `test/game/broadcast_camera.test.ts`.
- **The camera as the player's view** (J, 2026-12-11: "Camera should just be zoomed and dragged pre-snap like it will be in replay; post-snap the angle remains the same and the distance only zooms if a very specific action happens (zoom after catch etc). And then the next snap starts back where they'd left the prior. Perhaps a run default and a pass default could be set."; `src/game/user_view.ts`, settings `CameraConfig.view`). A `UserView` is a camera on a sphere round a focal point: zoom (times the broadcast distance), yaw, tilt (on the broadcast elevation), pan (yards from its anchor: the line, or the QB's snap spot), and where the focal point sits on the screen; the lens is the broadcast camera's. Set before the snap (pinch/orbit/drag helpers, clamped to `view.limits`), frozen at the snap (`startPlay`), the distance changed only by `view.triggers` (a catch: 0.65 of the distance, on the carrier), the next snap from where the player left it (`rememberView`), a run and a pass each remembered, kept per device (`src/client/game/camera_views.ts`). Defaults: a pass anchors on the QB 10% of the screen from the bottom, in the middle (J: flick-to-throw starts from him), the rest downfield; a run 0.8 of the distance with the line half way down, so the bottom corners (`view.thumbCorners`, the run thumbs) stay clear. Wide and Tight are presets of it (`presetView`: Tight follows the ball from 5 yd, like the Tight mode). After the #253 review: the pass default is 5° steeper and 0.8 of the distance (the look tipped up to put the QB at 0.9 carried the frame's top over the far stands upright); the distance is fixed at the snap (`viewDistanceM`) and brought in only on a frame where the stands would be in the way (`playCamera` checks every frame: turned 60° round, a play carried to a sideline otherwise took the camera into the sideline stands); a catch centres the carrier whatever the pan; the focal point stays within 5 yd of the field; with any yaw the camera stays out of the end and sideline stands. **For J:** zoom and tilt are relative to each orientation's broadcast camera (its distance and elevation), so a stored view looks different after the phone turns (zoom 1 is 100 m sideways, 120 m upright); yaw and pan are in field terms and read the same either way. Not wired into the screen yet (see `docs/areas/game_screen.md`, Next). Tested in `test/game/user_view.test.ts`.

## Classic beside TV, and removing the TV camera (#253)

**Two cameras, one interface** (J, 2026-12-11: keep Classic intact beside TV so TV can be removed without breaking later PRs):
- **The interface:** `src/game/camera.ts`. The screen, the replays and every later camera feature (the user view, Custom 1/2/3, a reel's camera track) call only this. Never call `camera_tv.ts` or `camera_classic.ts` internals (`broadcastShot`, `restShot` and the rest). It provides:
  - the dispatched `cameraInput`, `withCameraMode`, `aimShot`, `ballTrimStep`;
  - `rigFor`, `rigVariantFor`, `shotVariantFor` and `quickFor` (the rig's overrides and variant, the ball-centering gate, the quick ease: each camera's own config);
  - `viewBasis` and `standsClear` (what the user view stands on);
  - `withCameraStyle` and `cameraStyleFromQuery`;
  - the helpers both cameras share unchanged.
- **The switch:** `CameraConfig.style` (`src/game/config.ts`), `'tv'` by default, `'classic'` the emergency fallback.
  - **For every player** (J, 2026-12-11: "a light for when all other lights go out"; this replaces the same day's "break-glass only, no UI"):
    - Settings has a row, "Camera style: TV / Classic" (`cameraStylePanel` in `src/client/camera_mode.ts`).
    - It is stored on the device under `football-game.camera-style.v1`, with the other settings. Unset means the config's default, TV.
    - The game screen and the 3D replay (pause menu, Film Room's Watch in 3D) read it as they open.
  - Flipping everyone's default is still a one-line config change in a PR.
  - A tester can compare without a change: `?camera=classic` (or `tv`) in the URL wins over the setting. Every 3D view reads it once as it opens: the game screen (`cameraFromQuery` in `runGame`), the pause menu's replay and Film Room's Watch in 3D (`screenForPage` in `replay3d.ts`). Any other value means the config's style.
  - The style reaches the pure camera through the config (`withCameraStyle`), not a global.
- **TV:** `src/game/camera_tv.ts`, with its keys in `CameraConfig` (listed below).
- **Classic:** `src/game/camera_classic.ts`, main's `camera.ts` from before #253, verbatim apart from its config import. Its own config is `src/game/camera_classic_config.ts`: main's `CameraConfig` type as `ClassicCameraConfig`, and main's `DEFAULT_SCREEN.camera` values as `CLASSIC_CAMERA`.
  - Frozen, no new features. It ignores later tuning of `CameraConfig`.
- **The user view under Classic:**
  - `viewBasis` is null, and so are `viewDistanceM`, `viewCamera` and `playCamera`.
  - The screen shows Wide (`withCameraMode(..., 'wide', ...)`) in place of a saved view. Stored views are kept untouched for when TV is back.
- **Tests:**
  - `test/game/classic_camera.test.ts` is the guard. With style `'classic'`, 4 snaps (fourVerticals before the snap and with the ball in the air, outsideZone before the snap and on the carry), each sideways and upright, in Tight, Wide and Auto, give exactly origin/main's shots and rig frame. The 24 expected results and their framing inputs were captured by running main's own code on origin/main at 55ad667 and stored in `test/fixtures/classic_camera_main.json`. A second guard runs main's ball-centering loop (aim, rig, `ballTrimStep`, 4 frames) for the same 24 cases, captured the same way (`test/fixtures/classic_camera_main_trim.json`). The file also holds main's expectations that TV changed, the URL flag test, and the user view under Classic.
  - `test/game/landscape_camera.test.ts` is main's, restored and run under Classic.
- **Rules for later camera PRs:**
  - Go through the interface.
  - Test once, with the default style. Never add a test that runs once per style.
  - Never edit `camera_classic.ts` or `camera_classic_config.ts`.

**What #253 adds for TV** (everything below goes when TV is removed):

*Code*
- `src/game/camera_tv.ts`: the whole file.
- In `src/game/config.ts`, TV's keys on `CameraConfig`:
  - `broadcast.*` (`BroadcastGeometry`)
  - `stands.*` (`StandsTier`)
  - `modes.fit.*`
  - `modes.tight.{distK,followPastYds,keepOffense}`
  - `modes.wide.{followPastYds,padYds,leadS}`
  - `rig.fov.max` (100)
  - `view.*` (`UserViewConfig`)
- `src/game/user_view.ts` (the user view; it stands on TV's camera through `viewBasis`) and its export in `src/game/index.ts`.
- `src/client/game/camera_views.ts`: the views kept per device under the localStorage key `football-game.camera-views.v1`. Not wired yet, so only tests touch it.
- `src/client/game/stage.ts`: `StageConfig.groundGrid` (16) and `gridQuad` (the dark wedge under the far camera). It applies under both styles: it changes how the ground is cut, not what is drawn.
- `src/client/game/3d_engine.d.ts`: the `3d_engine/stadium_plan.js` declaration (the stands test only).

*Tests*
- `test/game/broadcast_camera.test.ts`, `test/game/user_view.test.ts`, `test/client/game/camera_views.test.ts`, `test/client/game/stage_ground.test.ts`.
- TV expectations in `test/game/camera_mode.test.ts`:
  - Tight is distK of Wide's distance.
  - On a carry, Tight and Wide are held broadcast shots.
- TV expectations in `test/game/camera.test.ts`: the carry stays at `broadcastPlace`.
- `test/game/framing.test.ts`: hands the rig the shot's `behind`.

**How to remove the TV camera:**
1. Set `style: 'classic'` in `DEFAULT_SCREEN.camera` in a PR of its own. Ship it; Classic is now what everyone sees. Nothing else changes.
2. In the next PR, check what still uses TV: `git grep -nE "camera_tv|user_view|camera_views|viewBasis|standsClear|keepOffense|view\.defaults" -- src test`.
   - Anything outside the list above is later work. It should already go through the interface; under Classic, `viewBasis` is null for it.
   - Unwire or adapt it first (the user view falls back to Wide).
3. Delete:
   - `src/game/camera_tv.ts`, `src/game/user_view.ts` (and its line in `src/game/index.ts`), `src/client/game/camera_views.ts`;
   - their tests (`broadcast_camera`, `user_view`, `camera_views`);
   - the TV keys listed above from `CameraConfig` and `DEFAULT_SCREEN.camera`;
   - the Settings row and its storage (`CAMERA_STYLE_CHOICE`, `cameraStylePanel`, `load`/`saveCameraStyle` in `src/client/camera_mode.ts`, its line in `src/client/difficulty.ts`, `chosenCameraStyle`, and the `loadCameraStyle(storage())` and `chosenCameraStyle()` arguments in `screen.ts` and `replay3d.ts`), whose stored value becomes dead data like the views';
   - `CameraConfig.style`, `CAMERA_STYLES` and the URL flag (`cameraStyleFromQuery`, `withCameraStyle`, `cameraFromQuery`, `screenForPage`, and their lines in `runGame` and `replay3d.ts`).
4. In `src/game/camera.ts`:
   - re-export the shared helpers from `camera_classic.ts`;
   - make each dispatched function call Classic with `CLASSIC_CAMERA`;
   - have `rigFor`, `rigVariantFor`, `shotVariantFor` and `quickFor` read `CLASSIC_CAMERA`;
   - drop `viewBasis` and `standsClear`.

   Callers don't change.
5. The TV expectations in `camera_mode.test.ts` and `camera.test.ts` go. Classic's are already in `classic_camera.test.ts`, and `landscape_camera.test.ts` stays.
6. Keep `groundGrid`/`gridQuad` unless the camera that comes back sits low again; the grid is harmless.
7. The stored views under `football-game.camera-views.v1` become dead data. Leave them, or remove them with one `removeItem` at start.
8. In this file, mark the broadcast entries superseded (do not delete them). Then run the pre-commit checks.
