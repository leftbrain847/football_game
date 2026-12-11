# game_screen

Read this before working in this area; update it in every PR that changes the area's code (CI checks). Keep it short: this is the handoff to the next session, not a log. History goes in `docs/decisions/`.

## Owns
- `src/game/`
- `src/client/game/`

## Contract with other areas
Depends on: client_shell, engine, franchise, league, teams. Used by: client_shell, franchise, league.
Files other areas import (changing these can break them; typecheck and tests catch it in CI):
- `src/client/game/screen` (used by client_shell, franchise, league)
- `src/client/game/throw_control` (used by client_shell)
- `src/client/game/control_places` (used by client_shell)
- `src/client/game/watch3d` (used by client_shell, franchise, league)
- `src/client/game/pick` (used by client_shell, franchise)
- `src/game/staff_calls` (used by franchise, league)
- `src/client/game/audio` (used by client_shell)
- `src/client/game/diagram` (used by league)
- `src/game/camera` (used by client_shell)
- `src/game/coach_suggest` (used by league)
- `src/game/difficulty` (used by client_shell)
- `src/game/field_look` (used by client_shell)
- `src/game/pace` (used by client_shell)
- `src/game/rep` (used by league)
- `src/game/run_realism` (used by client_shell)
- `src/game/session` (used by league)
- `src/game/two_thumbs` (used by client_shell)

## Current state
- `runGame(…, { run })`: given a league `GameRun` (`startJob`/`startGame`, log on), the screen plays that game (`src/game/league_game.ts` `LeagueGame`). No caller passes `run` yet; `run` with the tutorial or reps throws; no Play again.
  - Played (the default): `lineUp` peeks the snap (`run.peek`, nothing taken) with your call, `YOU_PLAY` on your ball, your clock (timeout/hurry-up as `SnapOverride.timeout`/`hurry`) and the screen's layers (`leagueLayers`: difficulty by the offense's play type and your side, pace, realism) as `SnapOverride.layers`. The screen steps the engine itself; `TakenInputs` keeps each tick's inputs; at the whistle (your try picked first after your TD) `playYours` takes the step through `run.live` with them. Its row is the snap you played (`matched`), replays bit for bit, and has your layers in `dim_layer`. Fourth down is your staff's call (a punt or field goal comes back from `lineUp` as the kick, taken as a step); `fourth: 'go'` only rides on a snap it was going for. A go-for-it button is J's call. While your try picker is up the engine isn't stepped and nothing is recorded; inputs at or after the whistle's tick aren't logged. Tests: `test/game/league_game_played.test.ts`.
  - Watched (Watch ▸): each step is taken whole (`LeagueGame.next`), its snap drawn as the row's replay (`SnapPlayback`), tries/kicks as banners. Sim ▸▸ = steps until the ball changes hands. Take over (T) during a drawn snap waits for its whistle (`lgTakeOver`), because that step is already taken. Parity: `test/game/league_game.test.ts`.
- Without `run`, every mode still uses the screen's own loop (`session.ts`): franchise games' AI is its staff (`staffCaller`); your staff (`yourStaff`) calls your side only while you watch or Sim drive. Not snap-for-snap the same as `match.ts` (see Gotchas).
- Field look: Toy is the default (`FIELD_LOOK.looks[0]`; stored choices kept). Each team paints in one of its two light / two dark kits (`teamKits`), board and colors from `matchupPaint` (floors in `DEFAULT_MATCHUP`); `lookFor` gives the board a matchup look draws (Venue, marks, tints must all take `drawnLook()`, not `fieldLook`). Highlight row (Rings default, Uniform, Tags, Off): `src/game/highlight.ts`, drawn by `FieldPlay.drawMarks`/`setUnpainted` and `Hud.drawTags`. Dev hooks `__game.follow([spots])`, `__game.highlight(id)` show it in quick play. Play rep: `drawnLook()` also runs `lookForRep` (the rep's toy colors pick a board they read on).
- Score bug: TV style, one translucent row (`src/game/score_bug.ts`, `Hud.score`/`setSituation(text, clock, spot)`): bottom centre held sideways, top centre upright; too wide, it drops the spot, then logos, then shortens hurry-up (`Hud.fitBug`); held sideways `Hud.placeBugEl` keeps it clear of the bottom controls, pad, stick and safe area; it and the corner buttons dim to 0.35 from snap to whistle (`hud_fade` role `dim`, no taps). Decision: `docs/decisions/screen_ux_pass.md` (TV score bug).
- Flick to throw is the default pass control, and the moves pad, run stick and throw stick are each placeable (docs/decisions/flick_throw.md; `src/game/flick_throw.ts`, `src/game/control_places.ts`; drawn by `src/client/game/flick_draw.ts`; stored by `src/client/game/control_places.ts`). `screen.ts` `placesNow()` is where every control sits (`dialCentre`/`padCentre`/`throwCentre`); HIKE on all three before the snap (`hikeNow`; hit targets `hike_spots.ts`; no yellow Hike button anywhere); Place controls from the gear or a long press. Slingshot is a Settings choice (`src/client/game/throw_control.ts`). A played flick ends as the same `throwAt`/`throw`/`throwAway` input the slingshot sends, so on the `run` path it is just one more taken input.
- TEMP-UAT: the "Throw tuning" panel (`src/client/game/throw_tuning.ts` + `.css`, `mountThrowTuning`, one import and one call in `screen.ts`, marked TEMP-UAT), in game and Learn to play. J drops it after UAT: delete those two files, the import and the call.
- Camera: every shot from the TV all-22 camera (`CameraConfig.broadcast`: sideways 25° up 100 m back, 14° lens; upright 42° up 120 m back). Wide = that shot held in both orientations (`broadcastShot`), Tight = Wide shrunk round the ball from `modes.tight.distK` of the distance (sideways the lens widens before the snap to hold the whole offense, `tight.keepOffense`; upright off, the box only), Auto = the framing rule from the same camera (the lens zooms). The camera stays in front of and over the stands (end and sideline, `stands`, `standsClearM`; sideways it comes in from own 1 to ~own 30), the rig never dollies back past that (`rig.fov.max` 100), and Wide/Tight frames' tops stay on the field or the far stands (`topOnStands`). Upright dark wedge fixed: the stadium's ground quad is cut into 16 x 16 (`stage.ts` `gridQuad`, `groundGrid`; a near-plane-clipped giant triangle drew over the turf). `test/game/broadcast_camera.test.ts`.
- The camera as the player's view (`src/game/user_view.ts`, `CameraConfig.view`, storage `src/client/game/camera_views.ts`): pure model + presets + tests, not wired. Pass default: QB 10% from the bottom, 5° steeper and 0.8 of the distance so the top never shows the dark over the stands; run default: bottom corners clear (`view.thumbCorners`). Distance fixed at the snap (`viewDistanceM`), `playCamera` per frame (stands re-checked every frame; catch: on the carrier, centred, pan ignored).

## Next
1. `run` path, left from 1b(b): your two-point try snap is your staff's call, simmed (you only pick kick/two/XFL option); playing it needs the live step held open across the try (or a try peek in the stepper). Your rows aren't marked as yours in the log (film credit, Next 4).
2. (c) No-franchise modes (quick play, tutorial, reps, Daily Drive, gauntlet) via `PlayGameOptions.lineups`; say which can't (tutorial's scripted lessons, reps) and why.
3. Franchise-area PR: season.ts passes its `GameJob`+context (`startJob`), hub.ts exhibition `startGame` with both staffs; use `GameResult.injuries` instead of `liveInjuries`.
4. Franchise (item 2 of #241): `yourStaff` with season film; the log doesn't mark who called a snap (`liveFilmOf(log, 0)` films watched snaps as yours).
5. Auto held sideways on a run before the snap is very tight (players ~24% tall; the run box through the long lens): decide with J whether runs use the run default view instead.
6. Highlights: J to pick a style from the screenshots (item 20); quick play has no follow list, so only the men in the play are marked there.
7. Flick 12b (queued, engine): a real throw-speed input, so the flick's mph sets the flight, not only reach and touch/bullet. The camera lane's pass view puts the QB low; the throw stick follows him wherever he is drawn.
8. Wire the user view into `screen.ts` (another lane held it): load `loadViews(deviceStore(), cam)` at start; before the snap, drive the camera from `viewCamera(view, focalPoint(...), ...)` (bypass the rig's placement, or ease toward it with the rig's springs; the rig has no yaw); gestures: pinch = `zoomView`; one finger is the routes/dial before the snap, so two-finger drag = `panView` (both fingers moving together) and two-finger twist/vertical drag = `orbitView` (yaw/tilt), I'd pick twist for yaw and two-finger vertical for tilt; at the snap `startPlay(view, ball.pos, viewDistanceM(...))`, each frame `playCamera(pc, view, ...)`; on the catch `onPlayEvent(pc, 'catch', cam)`; at the whistle `rememberView` + `saveViews`. Auto/Wide/Tight become presets (`presetView`) or go (J's call). `playCamera` re-checks the stands every frame with no easing, so the distance can step in one frame when the blocking tier changes (a guess, not seen): ease it (a config rate) when wiring.

## Gotchas
- The score bug is its own element (`.hud-bug`), not in `.hud-top`; `coveredTop` counts it only when it sits in the top half (upright). Held sideways it is placed in JS (`placeBugEl`, from `.hud-bottom`'s buttons/panels and the drawn pad and stick; CSSOM `left`/`max-width`); Watch's row and the final card are CSS (`:has`). It re-fits (fit then place until stable, `settleBug`) on `score`, `setSituation`, `controls`, a resize, and when the pad or stick appears, moves or goes. Below ~347 px wide, upright, the bug (nothing cut, the trade-off) may run under the corner buttons: visual only, left as is.
- `run` path: watched, `tick` never steps the engine (it takes the playback's next state, `played`); played (`lgMine` set), it steps the engine and `taken.add` records the tick's inputs first. Anything that changes `curr` outside `step` (`applyNow`, `takeDefender`) must also queue the input, or the row won't be the snap played. A step must never be left open: `playYours` checks the inputs and peeks the override before `run.live`, because a throw inside it breaks the run.
- `run` path, your ball before you pick: the field and picker use the league's base config (`cfg0Of()`); a staff's program config holds only its own play.
- League sim quarters are 15 min (`DEFAULT_LEAGUE_SIM_CONFIG.game.engine`), the screen's 5: a decision for J once franchise games pass `run`.
- Uniform highlight: the stand-in kit's dark uniforms nearly vanish on the black board.
- A matchup look's paint is computed once per look change (`figurePaint`), not per frame: `matchupPaint` does bisections.
- `screen.ts` already has a `yours()` (is it your snap); your staff's caller is `yourCaller`.
- Own loop vs match.ts: different seed schemes (`playSeed` vs `snapSeed`), salts (`Math.imul` vs `s * 13`), no familiarity/lateral layers, no mid-game rotation or injuries.
- The broadcast camera is far (up to 120 m): the stage camera's far plane (2500 m) is fine; anything that assumes the camera near the play (fog, LOD) may not be.
- Held shots (`CameraShot.held`) skip `aimShot`'s ball centering; `ballTrimStep` knows a held frame by its `FramingInput` (a WeakSet filled by `withCameraMode`), so the screen must keep passing the same framing object to both.
- Stored views' zoom and tilt are relative to the orientation's broadcast camera: a view looks different after rotating (yaw and pan don't).
- The throw stick defaults onto the QB (`control_places.ts` `defaultPlaces`), held inside the safe area: the pass default view's QB at 0.9 upright (760 of 844) is below where the stick can sit (centre at most 696), so once the views are wired the stick would sit ~64 px above him. J's call: raise `screenY` to ~0.82 or accept the offset.
- Wide/Tight fit the rig at rest in closed form (`restShot`, `aheadFor`, `rootAt`); `restShot` must track 3d_engine's broadcast rig (a test compares them): re-check it when the rig changes.
- Camera tests measure Wide/Tight at midfield (`frames` default ytg 50); from own 1-30 sideways the camera is brought in by the stands, so geometry there differs on purpose.
- Limit: the flick's mph only decides reach and touch/bullet; the engine takes no speed input (flight time is its own `ballSpeed` × arm), so the label reads "NN mph flick · reach NN yd". A real speed input is 12b (engine).
- The screen's pointer handling skips `button`/`a` targets, so the HIKE hit targets are `div role=button` (a press on one must reach `down`). `demo/clip.json` taps `.hike-spot-run`: keep that class if HIKE changes.
- Before the snap the ball sits 5 yd behind `view.losY` (in the QB's hands): measure the line from `losY`, not the ball.
