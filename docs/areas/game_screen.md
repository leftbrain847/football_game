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
(First session in this area: replace this with 3 to 6 lines on what works and what doesn't.)

## Next
(What the next session should pick up, in order.)

## Gotchas
(Things that cost a session time and would again.)
