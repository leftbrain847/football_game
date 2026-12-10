# franchise

Read this before working in this area; update it in every PR that changes the area's code (CI checks). Keep it short: this is the handoff to the next session, not a log. History goes in `docs/decisions/`.

## Owns
- `src/franchise/`
- `src/client/franchise/`
- `src/client/depth/`

## Contract with other areas
Depends on: client_shell, engine, game_screen, league, teams. Used by: client_shell, game_screen, league.
Files other areas import (changing these can break them; typecheck and tests catch it in CI):
- `src/franchise/types` (used by client_shell, game_screen, league)
- `src/franchise/bridge` (used by game_screen, league)
- `src/franchise/explore` (used by client_shell, league)
- `src/franchise/positions` (used by game_screen, league)
- `src/franchise/season` (used by game_screen, league)
- `src/client/depth/layout` (used by client_shell)
- `src/client/franchise/career` (used by league)
- `src/client/franchise/screen` (used by client_shell)
- `src/client/franchise/season` (used by client_shell)
- `src/client/franchise/store` (used by client_shell)
- `src/franchise/career/memory` (used by league)
- `src/franchise/career/record` (used by league)
- `src/franchise/career/stats` (used by league)
- `src/franchise/chart` (used by league)
- `src/franchise/chart/config` (used by league)

## Current state
(First session in this area: replace this with 3 to 6 lines on what works and what doesn't.)

## Next
(What the next session should pick up, in order.)

## Gotchas
(Things that cost a session time and would again.)
