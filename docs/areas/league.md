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

## Next
(What the next session should pick up, in order.)

## Gotchas
- In the 8-team test fixture the grader's projections read high (pressure ~40% of dropbacks; one WR at ~239 receiving yd/game). The game's own box score agrees with the adapter (checked 2026-12-10), so it's the sim's output, not the mapping.
- `runNflDataJob` takes an optional `live` season (the client's season in progress); `contractOf` then uses its schedule, week and injuries.
