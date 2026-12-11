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
- `runGame(…, { run })`: given a league `GameRun` (`startJob`/`startGame`, log on), the screen plays that game (`src/game/league_game.ts` `LeagueGame`). Franchise season home games and exhibitions pass it (src/client/franchise/league_run.ts); away games can't yet (team 0 is you, a job's team 0 is home); `run` with the tutorial or reps throws; no Play again.
  - Played (the default): `lineUp` peeks the snap (`run.peek`, nothing taken) with your call, `YOU_PLAY` on your ball, your clock (timeout/hurry-up as `SnapOverride.timeout`/`hurry`) and the screen's layers (`leagueLayers`: difficulty by the offense's play type and your side, pace, realism) as `SnapOverride.layers`. The screen steps the engine itself; `TakenInputs` keeps each tick's inputs; at the whistle (your try picked first after your TD) `playYours` takes the step through `run.live` with them. Its row is the snap you played (`matched`), replays bit for bit, and has your layers in `dim_layer`. Fourth down is your staff's call (a punt or field goal comes back from `lineUp` as the kick, taken as a step); `fourth: 'go'` only rides on a snap it was going for. A go-for-it button is J's call. While your try picker is up the engine isn't stepped and nothing is recorded; inputs at or after the whistle's tick aren't logged. Tests: `test/game/league_game_played.test.ts`.
  - Watched (Watch ▸): each step is taken whole (`LeagueGame.next`), its snap drawn as the row's replay (`SnapPlayback`), tries/kicks as banners. Sim ▸▸ = steps until the ball changes hands. Take over (T) during a drawn snap waits for its whistle (`lgTakeOver`), because that step is already taken. Parity: `test/game/league_game.test.ts`.
- `leaveWarning` (runGame option): words for a confirm when you leave (‹, Menu) before the final whistle; null leaves at once.
- Flip play (`src/game/flip.ts`, docs/decisions/flip_play.md): ⇄ Flip in the picker's clock row (cards redrawn flipped) and at the line beside Change play (lines the call up again, as an audible does). It is one more layer (`FLIP_PLAY`, engine `formation.mirror`): `lineUp({ flip })` on the `run` path (logged in `dim_layer`, replays flipped), the snap's extra layers on the own loop. Your ball only; dropped on every stage the screen enters except Change play back to the same snap (`flipOnEnter`) and at the whistle; not in lessons, reps or while watching. Tests: `test/game/flip_play.test.ts`.
- Pause menu (`src/game/pause_menu.ts`, `openPause` in `screen.ts`, docs/decisions/pause_menu.md): ❚❚ under ? (tappable mid-snap too) or M; a sheet, so the game holds. Play-by-play from the play log's rows (`pauseLog()`: the run's log or `liveLog`), Watch ▸ opens `openReplay3d` over the held game: the last `C.pause.bufferPlays` snaps from the frames drawn (`frames: FrameBuffer`, closed under the row at each whistle), older ones from the row. Box score and depth chart are read-only lists. `LeagueGame.whistle()` now returns the drawn snap's `row`. Tests: `test/game/pause_menu.test.ts`.
- Without `run`, every mode still uses the screen's own loop (`session.ts`): franchise games' AI is its staff (`staffCaller`); your staff (`yourStaff`) calls your side only while you watch or Sim drive. Not snap-for-snap the same as `match.ts` (see Gotchas).
- Field look: Toy is the default (`FIELD_LOOK.looks[0]`; stored choices kept). Each team paints in one of its two light / two dark kits (`teamKits`), board and colors from `matchupPaint` (floors in `DEFAULT_MATCHUP`); `lookFor` gives the board a matchup look draws (Venue, marks, tints must all take `drawnLook()`, not `fieldLook`). Highlight row (Rings default, Uniform, Tags, Off): `src/game/highlight.ts`, drawn by `FieldPlay.drawMarks`/`setUnpainted` and `Hud.drawTags`. Dev hooks `__game.follow([spots])`, `__game.highlight(id)` show it in quick play. Play rep: `drawnLook()` also runs `lookForRep` (the rep's toy colors pick a board they read on).
- Score bug: TV style, one translucent row (`src/game/score_bug.ts`, `Hud.score`/`setSituation(text, clock, spot)`): bottom centre held sideways, top centre upright; too wide, it drops the spot, then logos, then shortens hurry-up (`Hud.fitBug`); held sideways `Hud.placeBugEl` keeps it clear of the bottom controls, pad, stick and safe area; it dims to 0.35 from snap to whistle (`hud_fade` role `dim`, no taps); the corner buttons hide then (role `hide`), all but ❚❚ (part `pause`, role `stay`: 0.35, takes taps, so phones pause mid-play; J 2026-12-11). Decision: `docs/decisions/screen_ux_pass.md` (TV score bug).
- Flick to throw is the default pass control, and the moves pad, run stick and throw stick are each placeable (docs/decisions/flick_throw.md; `src/game/flick_throw.ts`, `src/game/control_places.ts`; drawn by `src/client/game/flick_draw.ts`; stored by `src/client/game/control_places.ts`). `screen.ts` `placesNow()` is where every control sits (`dialCentre`/`padCentre`/`throwCentre`); HIKE on all three before the snap (`hikeNow`; hit targets `hike_spots.ts`; no yellow Hike button anywhere); Place controls from the gear or a long press. Slingshot is a Settings choice (`src/client/game/throw_control.ts`). A played flick ends as the same `throwAt`/`throw`/`throwAway` input the slingshot sends, so on the `run` path it is just one more taken input.
- TEMP-UAT: the "Throw tuning" panel (`src/client/game/throw_tuning.ts` + `.css`, `mountThrowTuning`, one import and one call in `screen.ts`, marked TEMP-UAT), in game and Learn to play. J drops it after UAT: delete those two files, the import and the call.
- Camera held sideways (aspect ≥ `modes.landscapeAspect`): Wide is the TV all-22 view (`broadcastShot`), Tight before the snap keeps the offense and the box between the score bar and the controls (`tightSideways`), Tight on a carry is the Auto carry shot from closer. Upright unchanged. `test/game/landscape_camera.test.ts`.

## Next
0. Seat you as team 1 in `LeagueGame` (state, records, overrides, pause rows and lineups) so franchise away games pass `run` (docs/decisions/franchise_live_games.md).
1. `run` path, left from 1b(b): your two-point try snap is your staff's call, simmed (you only pick kick/two/XFL option); playing it needs the live step held open across the try (or a try peek in the stepper). Your rows aren't marked as yours in the log (film credit, Next 4).
2. (c) No-franchise modes (quick play, tutorial, reps, Daily Drive, gauntlet) via `PlayGameOptions.lineups`; say which can't (tutorial's scripted lessons, reps) and why.
3. Franchise-area PR: season.ts passes its `GameJob`+context (`startJob`), hub.ts exhibition `startGame` with both staffs; use `GameResult.injuries` instead of `liveInjuries`.
4. Franchise (item 2 of #241): `yourStaff` with season film; the log doesn't mark who called a snap (`liveFilmOf(log, 0)` films watched snaps as yours).
5. Auto held sideways on a run before the snap is as tight as Tight was (players ~29% tall, 10 off screen): give Auto's run box the `tightSideways` treatment sideways (asked J).
6. Highlights: J to pick a style from the screenshots (item 20); quick play has no follow list, so only the men in the play are marked there.
7. Flick 12b (queued, engine): a real throw-speed input, so the flick's mph sets the flight, not only reach and touch/bullet. The camera lane's pass view puts the QB low; the throw stick follows him wherever he is drawn.
8. Pause menu follow-ups: a richer box score (team totals, the career page's table) and a jump from the depth chart tab to the hub's editor are J's call; lessons and reps have no play log, so no play-by-play there.

## Gotchas
- `Contacts`' leash (`leashM`) never cuts a tracked man (`track`: the trucked man, a broken tackle's) before the hands land: the sim has him knocked aside at once, so the leash would let him go and the hit would land on air (1.4–4.3 yd short; `test/game/tackle_gap.test.ts`). After the hands land the leash works as before.
- 3d_engine is 0.46 (vendored with `--kits=football,soccer`; the 1924 and modern kits are throwing stubs). Its opt-ins stay off for game figures: `makeFigure({ face, faceDetail, expressions })`, `fig.stepCloth`, the full morph set (`body.morphs_full.*`, 1.8 MB: vendored, not imported, so not bundled). Turning any on is J's call; measure it first.
- For the close-zoom face (later PR): `makeFigure({ face, faceDetail: true })` with the default GPU hair strands threw in render in headless Chromium (TypeError reading 'count' under traverseVisible, 2026-12-11 bench); with `hairStrands: false` it works (~3 s extra build, ~62 MB heap, 170k tris for one figure). Check strands on a real phone before turning them on.
- Flip at the line re-lines the snap up: route changes made at the line before it are dropped (as with an audible). On the `run` path a two-point try snap is your staff's, so it is never flipped.
- The score bug is its own element (`.hud-bug`), not in `.hud-top`; `coveredTop` counts it only when it sits in the top half (upright). Held sideways it is placed in JS (`placeBugEl`, from `.hud-bottom`'s buttons/panels and the drawn pad and stick; CSSOM `left`/`max-width`); Watch's row and the final card are CSS (`:has`). It re-fits (fit then place until stable, `settleBug`) on `score`, `setSituation`, `controls`, a resize, and when the pad or stick appears, moves or goes. Below ~347 px wide, upright, the bug (nothing cut, the trade-off) may run under the corner buttons: visual only, left as is.
- `run` path: watched, `tick` never steps the engine (it takes the playback's next state, `played`); played (`lgMine` set), it steps the engine and `taken.add` records the tick's inputs first. Anything that changes `curr` outside `step` (`applyNow`, `takeDefender`) must also queue the input, or the row won't be the snap played. A step must never be left open: `playYours` checks the inputs and peeks the override before `run.live`, because a throw inside it breaks the run.
- `run` path, your ball before you pick: the field and picker use the league's base config (`cfg0Of()`); a staff's program config holds only its own play.
- League sim quarters are 15 min (`DEFAULT_LEAGUE_SIM_CONFIG.game.engine`), the screen's 5: franchise games now take the run's (the league's Game clock rule), so Standard plays 15 on the screen.
- Uniform highlight: the stand-in kit's dark uniforms nearly vanish on the black board.
- A matchup look's paint is computed once per look change (`figurePaint`), not per frame: `matchupPaint` does bisections.
- `screen.ts` already has a `yours()` (is it your snap); your staff's caller is `yourCaller`.
- Own loop vs match.ts: different seed schemes (`playSeed` vs `snapSeed`), salts (`Math.imul` vs `s * 13`), no familiarity/lateral layers, no mid-game rotation or injuries.
- Held shots (`CameraShot.held`) skip `aimShot`'s ball centering; `ballTrimStep` knows a held frame by its `FramingInput` (a WeakSet filled by `withCameraMode`), so the screen must keep passing the same framing object to both.
- Limit: the flick's mph only decides reach and touch/bullet; the engine takes no speed input (flight time is its own `ballSpeed` × arm), so the label reads "NN mph flick · reach NN yd". A real speed input is 12b (engine).
- The screen's pointer handling skips `button`/`a` targets, so the HIKE hit targets are `div role=button` (a press on one must reach `down`). `demo/clip.json` taps `.hike-spot-run`: keep that class if HIKE changes.
- ❚❚ mid-snap: nothing may cover it. Thumb controls: portrait safe top 162, moved down under a notch by `withHudTop(PL, hud.hudTop())` (`plNow()` in screen.ts). The radar: under the left column upright (`g-top + 156px`), `g-top + 112px` sideways. All held by test/game/hud_fade.test.ts; move one and re-check the others.
- Before the snap the ball sits 5 yd behind `view.losY` (in the QB's hands): measure the line from `losY`, not the ball.
- Pause menu frames: anything that sets `curr` must go through `tick` (which pushes it) or be pushed before the next step, and every snap end must `frames.close(row)` (or `drop`), or that snap keeps no frames (it still replays from its row). A played league snap is kept only when `matched`. While a replay loads or is up (`replay: ReplayGate`, one at a time) the screen takes no keys; while it is up the field isn't drawn. Opening the menu runs `blur()` (held controls released; mid-snap a zero steer, logged at the first tick after Resume).
