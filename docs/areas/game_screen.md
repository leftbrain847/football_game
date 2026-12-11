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
- `runGame(…, { run })`: given a league `GameRun` (`startJob`/`startGame`, log on), the screen draws that game (`src/game/league_game.ts` `LeagueGame`): each step taken whole (`run.step()`), its snap re-run from its row (`snapOf`) with the sim's inputs, tries/kicks as banners, Sim ▸▸ = steps until the ball changes hands. Watch only on this path (no Take over, no Play again). No caller passes `run` yet. Parity: `test/game/league_game.test.ts` (equals `playJob` bit for bit, Sim drive mixed in, injuries/rotation).
- Without `run`, every mode still uses the screen's own loop (`session.ts`): franchise games' AI is its staff (`staffCaller`); your staff (`yourStaff`) calls your side only while you watch or Sim drive. Not snap-for-snap the same as `match.ts` (see Gotchas).

## Next
1. (b) Played snaps on `run`: `run.live()` with J's override and inputs. The difficulty layer (only built in `screen.ts`), `YOU_PLAY`, pace and run realism must reach the stepper (a `SnapOverride` field or a stepper option) so the played snap is its row; flag what difficulty changes. Also J's timeout/hurry-up, his try pick after his touchdown, and a non-committing preview (`peek`) for audibles/Change play. A full draft (league `peek` + `layers`/`timeout`/`hurry`, screen wiring, tests; full suite passed) is parked as `1b_rest.patch` with the orchestrator: it crosses into league and franchise, so it splits into PRs.
2. (c) No-franchise modes (quick play, tutorial, reps, Daily Drive, gauntlet) via `PlayGameOptions.lineups`; say which can't (tutorial's scripted lessons, reps) and why.
3. Franchise-area PR: season.ts passes its `GameJob`+context (`startJob`), hub.ts exhibition `startGame` with both staffs; use `GameResult.injuries` instead of `liveInjuries`.
4. Franchise (item 2 of #241): `yourStaff` with season film; the log doesn't mark who called a snap (`liveFilmOf(log, 0)` films watched snaps as yours).

## Gotchas
- `run` path: never step the engine for a watched snap with anything but the row's inputs; `tick` drops presses (`watchedInputs`) and holds at tick 1 until the snap shows (`holdForSnap`), or the drawn snap won't be its row (a console warning says so).
- League sim quarters are 15 min (`DEFAULT_LEAGUE_SIM_CONFIG.game.engine`), the screen's 5: a decision for J once franchise games pass `run`.
- `screen.ts` already has a `yours()` (is it your snap); your staff's caller is `yourCaller`.
- Own loop vs match.ts: different seed schemes (`playSeed` vs `snapSeed`), salts (`Math.imul` vs `s * 13`), no familiarity/lateral layers, no mid-game rotation or injuries.
