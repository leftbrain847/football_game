# game_screen

Read this before working in this area; update it in every PR that changes the area's code (CI checks). Keep it short: this is the handoff to the next session, not a log. History goes in `docs/decisions/`.

## Owns
- `src/game/`
- `src/client/game/`

## Contract with other areas
Depends on: client_shell, engine, franchise, league, teams. Used by: client_shell, franchise, league.
Files other areas import (changing these can break them; typecheck and tests catch it in CI):
- `src/client/game/screen` (used by client_shell, franchise, league)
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
- Franchise games: the AI opponent is its league staff (`staff_calls.ts` `staffCaller`). Your side gets your staff (`runGame` option `yourStaff`) only while you watch or Sim drive: plays, defenses, fourth downs, tries. Snaps you play are yours.
- `aiSnapOf` takes one caller per team (`AiCallers`); `simTheirDrive(…, ai, yours)`.
- Camera held sideways (aspect ≥ `modes.landscapeAspect`): Wide is the TV all-22 view (`broadcastShot`), Tight before the snap keeps the offense and the box between the score bar and the controls (`tightSideways`), Tight on a carry is the Auto carry shot from closer. Upright unchanged. `test/game/landscape_camera.test.ts`.
- Watched games are not yet snap-for-snap the same as `src/league/match.ts` with the same seed and staffs (see Gotchas).

## Next
1. Franchise (item 2 of #241): pass `yourStaff` (with season film) from `src/client/franchise/season.ts` and `hub.ts`.
2. The play log doesn't mark who called a snap, so franchise `liveFilmOf(log, 0)` films watched and simmed snaps as yours (it already did before staffs). Excluding them needs a marker, or a filter on the franchise side.
3. Watch vs league-sim parity waits on J's call (decision file `the_ai_staff_on_the_game_screen.md`).
4. Auto held sideways on a run before the snap is as tight as Tight was (the box with a 5 m strip: players ~29% of the screen tall, 10 off it). Waits on J: give Auto's run box the `tightSideways` treatment sideways?

## Gotchas
- `screen.ts` already has a `yours()` (is it your snap); your staff's caller is `yourCaller`.
- Held shots (`CameraShot.held`) skip `aimShot`'s ball centering; `ballTrimStep` knows a held frame by its `FramingInput` (a WeakSet filled by `withCameraMode`), so the screen must keep passing the same framing object to both.
- Before the snap the ball sits 5 yd behind `view.losY` (in the QB's hands): measure the line from `losY`, not the ball.
- Parity with match.ts breaks on snap 1: different seed schemes (`playSeed` vs `snapSeed`), salts (`Math.imul` vs `s * 13`), match.ts's familiarity and lateral layers, and its mid-game rotation and injuries.
