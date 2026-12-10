# teams

Read this before working in this area; update it in every PR that changes the area's code (CI checks). Keep it short: this is the handoff to the next session, not a log. History goes in `docs/decisions/`.

## Owns
- `src/teams/`
- `src/client/teams/`

## Contract with other areas
Depends on: nothing (keep it that way). Used by: client_shell, franchise, game_screen, league.
Files other areas import (changing these can break them; typecheck and tests catch it in CI):
- `src/client/teams/svg` (used by client_shell, franchise, game_screen, league)
- `src/client/teams/draw` (used by client_shell, franchise, game_screen)
- `src/client/teams/editor` (used by client_shell, game_screen)
- `src/client/teams/store` (used by client_shell, game_screen)
- `src/teams/spec` (used by client_shell, game_screen)
- `src/teams/names` (used by franchise)
- `src/teams/rng` (used by franchise)
- `src/teams/types` (used by client_shell)

## Current state
(First session in this area: replace this with 3 to 6 lines on what works and what doesn't.)

## Next
(What the next session should pick up, in order.)

## Gotchas
(Things that cost a session time and would again.)
