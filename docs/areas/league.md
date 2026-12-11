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
- Game clock presets (docs/decisions/clock_presets.md): `src/league/clock_presets.ts` (`clockPreset`, `CLOCK_PRESETS`) behind the rulebook's `clock` rule (kind `preset`, several paths). The Rules tab shows it as a list. The sim and the screen's franchise games read it from `LeagueWorld.rules`. Standard = no clock in the rules (sim 15 min, screen 5).
- `src/league/match.ts` is a per-snap stepper (docs/decisions/one_game_loop.md): `startGame`/`startJob` → `GameRun` (`step(override?)`, `live(override?)`, `view()`, `finish()`); `playGame` = start, step until done, finish, pinned bit for bit to pre-split fingerprints (`test/league/stepper.test.ts`, `stepper_fixtures.ts`).

## Next
- Clock presets: once J has tested them and picks one, make it the standard (a new decision; the stepper fingerprints and realism tests will move with the sim's clock).
- Clock presets follow-ups: two late windows still assume 15-minute quarters and don't scale with a preset. One is `adapt/decisions.ts` (laterals, `lateSeconds`); the other is `warehouse/grade.ts` (leverage, `lateSeconds`).
0. Film Room 3b (#241): a row-listing top-K mode in `warehouse/query.ts` (filter on `grade`; `NO_GRADE` rows sort last), snap address = world + PlayKey, drives; then the UI (item 4).
1. (next PR, game_screen area) Drive the screen from the stepper. What it needs, all in `match.ts`: `startJob(ctx, job)` for a franchise game (log on); before a step, `run.view()` tells whose ball, down and distance (the step's timeouts and runoff don't change those); J's call goes in `SnapOverride` (`play` = engine id or the staff book's program id, `defense`, `fourth`, `try`, `tryPlay`, `tryDefense`); for a snap J plays live use `run.live(override)`: it yields a `PreparedSnap` (config, setup, onField, the sim's inputs), the screen runs `runPlay` itself with J's inputs (keep the call at tick 0 and the snap at tick 1 as in `PreparedSnap.inputs`) and resumes the generator with the full input list; the stepper re-runs that snap from those inputs, so the row is what `runPlay` gives for them. Watched snaps: `step()` and render the step's `rows` with `snapOf`/`replayPlay`.
2. Shared-seed modes without a league franchise (Daily Drive) would start a run with `PlayGameOptions.lineups`; not tried here.

## Gotchas
- The `clock` rule owns the whole `clock` object and the two special-teams windows (`CLOCK_PRESET_PATHS`) in `LeagueWorld.rules`. A future rule that sets one of those must become part of the presets, or the clock reads as Custom, which is kept, never dropped. A preset's snaps in its label are measured numbers: re-measure (`hurryShare` in `test/league/clock_presets.test.ts`, more seeds) if the engine's clock or tempo changes.
- A new index column goes last in `INDEX_COLUMNS` and bumps `INDEX_FORMAT` in `season_index.ts`; every older format keeps its own column list there (format 2 is tested by a hand-packed index in `test/league/index_grades.test.ts`).
- Keep `snapSeed`'s n one per step: a fourth-down kick (and the kickoff after a field goal) is its own step; a touchdown's try and kickoff belong to the snap's step. Any change to `match.ts` must keep `test/league/stepper.test.ts`'s fingerprints (they also cover rotation, injuries, XFL tries and house rules); if a change is meant to alter games, that's a new decision and new fingerprints.
- A bad override throws before the step starts (run unharmed); a failure mid-step or a `live()` generator left early breaks the run for good (restart with `startGame`); while a `live()` step is open, `step`/`live` throw. `StepResult.override` lists applied vs ignored fields.
- An override's AI call is still computed then replaced (pure), so nothing else moves; the defense's counter reads the offense's actual (overridden) call. Inputs equal to the sim's own are logged as a simmed snap.
- In the 8-team test fixture the grader's projections read high (pressure ~40% of dropbacks; one WR at ~239 receiving yd/game). The game's own box score agrees with the adapter (checked 2026-12-10), so it's the sim's output, not the mapping.
- `runNflDataJob` takes an optional `live` season (the client's season in progress); `contractOf` then uses its schedule, week and injuries.
