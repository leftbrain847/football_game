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
- `runGame(…, { run })`: given a league `GameRun` (`startJob`/`startGame`, log on), the screen draws that game (`src/game/league_game.ts` `LeagueGame`): each step taken whole (`LeagueGame.next`), its snap drawn as the row's replay played back (`SnapPlayback`), tries/kicks as banners, Sim ▸▸ (and T) = steps until the ball changes hands. Watch only on this path (no Take over, no Play again; your calls, routes, audibles and defenders are refused); `run` with the tutorial or reps throws. No caller passes `run` yet. Parity: `test/game/league_game.test.ts` (equals `playJob` bit for bit, Sim drive mixed in, injuries/rotation).
- Without `run`, every mode still uses the screen's own loop (`session.ts`): franchise games' AI is its staff (`staffCaller`); your staff (`yourStaff`) calls your side only while you watch or Sim drive. Not snap-for-snap the same as `match.ts` (see Gotchas).
- Field look: Toy is the default (`FIELD_LOOK.looks[0]`; stored choices kept). Each team paints in one of its two light / two dark kits (`teamKits`), board and colors from `matchupPaint` (floors in `DEFAULT_MATCHUP`); `lookFor` gives the board a matchup look draws (Venue, marks, tints must all take `drawnLook()`, not `fieldLook`). Highlight row (Rings default, Uniform, Tags, Off): `src/game/highlight.ts`, drawn by `FieldPlay.drawMarks`/`setUnpainted` and `Hud.drawTags`. Dev hooks `__game.follow([spots])`, `__game.highlight(id)` show it in quick play. Play rep: `drawnLook()` also runs `lookForRep` (the rep's toy colors pick a board they read on).
- Score bug: TV style, one translucent row (`src/game/score_bug.ts`, `Hud.score`/`setSituation(text, clock, spot)`): bottom centre held sideways, top centre upright; too wide, it drops the spot, then logos, then shortens hurry-up (`Hud.fitBug`); held sideways `Hud.placeBugEl` keeps it clear of the bottom controls, pad, stick and safe area; it and the corner buttons dim to 0.35 from snap to whistle (`hud_fade` role `dim`, no taps). Decision: `docs/decisions/screen_ux_pass.md` (TV score bug).
- Camera held sideways (aspect ≥ `modes.landscapeAspect`): Wide is the TV all-22 view (`broadcastShot`), Tight before the snap keeps the offense and the box between the score bar and the controls (`tightSideways`), Tight on a carry is the Auto carry shot from closer. Upright unchanged. `test/game/landscape_camera.test.ts`.

## Next
1. (b) Played snaps on `run`: `run.live()` with J's override and inputs. The difficulty layer (only built in `screen.ts`), `YOU_PLAY`, pace and run realism must reach the stepper (a `SnapOverride` field or a stepper option) so the played snap is its row; flag what difficulty changes. Also J's timeout/hurry-up, his try pick after his touchdown, and a non-committing preview (`peek`) for audibles/Change play. The league side is done in the league area (`run.peek`, `SnapOverride.layers`/`timeout`/`hurry`; how to use them: docs/areas/league.md Next 1). The screen wiring is in the parked draft `1b_rest.patch` (with the orchestrator); the franchise part is its own PR.
2. (c) No-franchise modes (quick play, tutorial, reps, Daily Drive, gauntlet) via `PlayGameOptions.lineups`; say which can't (tutorial's scripted lessons, reps) and why.
3. Franchise-area PR: season.ts passes its `GameJob`+context (`startJob`), hub.ts exhibition `startGame` with both staffs; use `GameResult.injuries` instead of `liveInjuries`.
4. Franchise (item 2 of #241): `yourStaff` with season film; the log doesn't mark who called a snap (`liveFilmOf(log, 0)` films watched snaps as yours).
5. Auto held sideways on a run before the snap is as tight as Tight was (players ~29% tall, 10 off screen): give Auto's run box the `tightSideways` treatment sideways (asked J).
6. Highlights: J to pick a style from the screenshots (item 20); quick play has no follow list, so only the men in the play are marked there.

## Gotchas
- The score bug is its own element (`.hud-bug`), not in `.hud-top`; `coveredTop` counts it only when it sits in the top half (upright). Held sideways it is placed in JS (`placeBugEl`, from `.hud-bottom`'s buttons/panels and the drawn pad and stick; CSSOM `left`/`max-width`); Watch's row and the final card are CSS (`:has`). It re-fits (fit then place until stable, `settleBug`) on `score`, `setSituation`, `controls`, a resize, and when the pad or stick appears, moves or goes. Below ~347 px wide, upright, the bug (nothing cut, the trade-off) may run under the corner buttons: visual only, left as is.
- `run` path: `tick` never steps the engine; it takes the playback's next state (`played`). Played snaps (b) will need the screen's own stepping back, with the row checked against it.
- League sim quarters are 15 min (`DEFAULT_LEAGUE_SIM_CONFIG.game.engine`), the screen's 5: a decision for J once franchise games pass `run`.
- Uniform highlight: the stand-in kit's dark uniforms nearly vanish on the black board.
- A matchup look's paint is computed once per look change (`figurePaint`), not per frame: `matchupPaint` does bisections.
- `screen.ts` already has a `yours()` (is it your snap); your staff's caller is `yourCaller`.
- Own loop vs match.ts: different seed schemes (`playSeed` vs `snapSeed`), salts (`Math.imul` vs `s * 13`), no familiarity/lateral layers, no mid-game rotation or injuries.
- Held shots (`CameraShot.held`) skip `aimShot`'s ball centering; `ballTrimStep` knows a held frame by its `FramingInput` (a WeakSet filled by `withCameraMode`), so the screen must keep passing the same framing object to both.
- Before the snap the ball sits 5 yd behind `view.losY` (in the QB's hands): measure the line from `losY`, not the ball.
