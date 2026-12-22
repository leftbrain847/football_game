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
- `withTeamIn(league, replaced, mine)` (`src/teams/league.ts`, pure): a team of your own takes a league team's place (its id, so divisions and schedule stand); a clashing abbreviation changes for the other team, a second team of the same name is refused in words. Used by New franchise.
- Saved teams are on the device (`src/client/teams/store.ts`); the editor is `src/client/teams/editor.ts`.

## Next
(What the next session should pick up, in order.)

## Gotchas
(Things that cost a session time and would again.)
