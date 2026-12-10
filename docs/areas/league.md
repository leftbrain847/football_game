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
(First session in this area: replace this with 3 to 6 lines on what works and what doesn't.)

## Next
(What the next session should pick up, in order.)

## Gotchas
(Things that cost a session time and would again.)
