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
- Player card Move to… lists a player at another position (`src/franchise/chart/relist.ts` `changePosition`, `startDrops`; docs/decisions/move_to_position.md). The hub's hook saves and redraws the explorer/roster with his card open; over the depth chart, the chart screen swaps in its own hook while a card is open (`card()` in `src/client/depth/screen.ts`).
- `Player.trainedAt` (optional) + `homePosition` in `fit.ts`: the fit model's natural position. Use `homePosition`, not `p.position`, wherever "natural / learned" is meant.

## Next
(What the next session should pick up, in order.)

## Gotchas
- `moveOutlook` returns null at his home position (which can differ from the listed one): callers must not `!` it per position.
- Draft-room bug (not fixed, own PR): `src/client/franchise/draft.ts` registers `moveTo: undefined` on the global explore hooks and nothing restores the hub's, so after the draft room the card's Move to says "Open a franchise" until the hub is opened again.
- After a relist, an auto-fill or the offseason depth rebuild may put him back by fit unless he's pinned (the card's move note says so).
- Contracts and trades price a relisted player at the higher of `trainedAt` and his listed position (`pricedAt` in contracts.ts, `positionsFor` in trade/models.ts); `marketOf`'s yardstick still counts him at his listed position.
