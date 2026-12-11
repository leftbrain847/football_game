# league

Read this before working in this area; update it in every PR that changes the area's code (CI checks). Keep it short: this is the handoff to the next session, not a log. History goes in `docs/decisions/`.

## Owns
- `src/league/`
- `src/client/league/`
- `sims/`

## Contract with other areas
Depends on: client_shell, engine, franchise, game_screen, teams. Used by: client_shell, franchise, game_screen.
Files other areas import (changing these can break them; typecheck and tests catch it in CI):
- `src/league/saved` (used by client_shell, franchise, game_screen)
- `test/league/fixtures` (used by client_shell, franchise, game_screen)
- `src/client/league/job` (used by client_shell, franchise)
- `src/client/league/league.css` (used by client_shell, franchise)
- `src/client/league/play_link` (used by client_shell, franchise)
- `src/client/league/playview` (used by client_shell, franchise)
- `src/client/league/what_changed` (used by client_shell, franchise)
- `src/league/adapt/learn` (used by franchise, game_screen)
- `src/league/adapt/program` (used by client_shell, game_screen)
- `src/league/adapt/staff` (used by client_shell, game_screen)
- `src/league/insight` (used by client_shell, franchise)
- `src/league/lab/playtest` (used by client_shell, game_screen)
- `src/league/livefilm` (used by franchise, game_screen)
- `src/league/myseason` (used by client_shell, franchise)
- `src/league/playlog` (used by client_shell, game_screen)

## Current state
- `src/league/nfldata/` feeds vendored grader 2.1.0; its new projected sacks (EDGE/IDL) and stat lines (QB/RB/WR/TE) fill from the adapter's pfrPass/pfrDef/playerGames with no adapter change (`test/league/nfldata_adapter.test.ts`).
- Film Room data (#241, docs/decisions/film_room.md): every snap's play grade is in the season index (`grade` column, index format 3, `NO_GRADE` = 255 for kicks and ungraded seasons, `SeasonIndex.graded`), written by `digestSeason`; older indexes are graded from their rows on open (`gradeIndex`, called by client_shell's `storeParts`). No query layer or UI yet.
- `src/league/match.ts` is a per-snap stepper (docs/decisions/one_game_loop.md): `startGame`/`startJob` → `GameRun` (`step(override?)`, `live(override?)`, `view()`, `finish()`); `playGame` = start, step until done, finish, pinned bit for bit to pre-split fingerprints (`test/league/stepper.test.ts`, `stepper_fixtures.ts`).
- `run.peek(override?)`: the next step as it would go, run unchanged (body split into a pure `plan()` the step commits). `SnapOverride` also takes `layers` (extra engine layers on the scrimmage snap, logged in `dim_layer`, replay bit for bit), `timeout` (true/false in place of the clock rule) and `hurry` (offense only: `hurrySnapSeconds`). Tests: `test/league/peek.test.ts`.

## Next
0. Film Room 3b (#241): a row-listing top-K mode in `warehouse/query.ts` (filter on `grade`; `NO_GRADE` rows sort last), snap address = world + PlayKey, drives; then the UI (item 4).
1. (next PR, game_screen area) Played snaps on `run`. Before a snap: `run.peek({ team, play, defense, layers, timeout, hurry })` gives the lined-up `PreparedSnap` (and the gap, timeouts, or a kick/the end); re-peek for audibles/Change play; nothing moves until `run.live(sameOverride)`. Pass the screen's layers on J's snaps in `layers` (difficulty `difficultyLayer` by play type and J's side, `YOU_PLAY` when he has the ball, `autoPaceLayer`, `runRealismLayer`); they are logged with the row. J's timeout/hurry-up go in `timeout`/`hurry` on the step they precede; his try pick in `try`/`tryPlay`. Run `runPlay` with `PreparedSnap.config` (already has the layers) and J's inputs, call at tick 0, snap at tick 1; resume the generator with the inputs. The parked draft `1b_rest.patch` has this wiring (screen.ts, league_game.ts) and its tests.
2. (franchise PR) season.ts/hub.ts pass `run`; `GameResult.injuries` replaces `liveInjuries` (J, one_game_loop.md).
3. Shared-seed modes without a league franchise (Daily Drive) would start a run with `PlayGameOptions.lineups`; not tried here.

## Gotchas
- A new index column goes last in `INDEX_COLUMNS` and bumps `INDEX_FORMAT` in `season_index.ts`; every older format keeps its own column list there (format 2 is tested by a hand-packed index in `test/league/index_grades.test.ts`).
- Keep `snapSeed`'s n one per step: a fourth-down kick (and the kickoff after a field goal) is its own step; a touchdown's try and kickoff belong to the snap's step. Any change to `match.ts` must keep `test/league/stepper.test.ts`'s fingerprints (they also cover rotation, injuries, XFL tries and house rules); if a change is meant to alter games, that's a new decision and new fingerprints.
- `peek` and the step share `plan()`: anything that changes a step goes in `plan()` (pure) or after it in `body`, never between, or peek and step disagree. `timeout`/`hurry` are reported applied only when they decide something (none left, `hurry: false`, the defense's hurry → ignored). Layers must be plain JSON (NaN/Infinity/undefined/-0 refused); the row's layer text is taken in `plan()`. Peek's series/clock are frozen copies.
- A bad override throws before the step starts (run unharmed); a failure mid-step or a `live()` generator left early breaks the run for good (restart with `startGame`); while a `live()` step is open, `step`/`live` throw. `StepResult.override` lists applied vs ignored fields.
- An override's AI call is still computed then replaced (pure), so nothing else moves; the defense's counter reads the offense's actual (overridden) call. Inputs equal to the sim's own are logged as a simmed snap.
- In the 8-team test fixture the grader's projections read high (pressure ~40% of dropbacks; one WR at ~239 receiving yd/game). The game's own box score agrees with the adapter (checked 2026-12-10), so it's the sim's output, not the mapping.
- `runNflDataJob` takes an optional `live` season (the client's season in progress); `contractOf` then uses its schedule, week and injuries.
