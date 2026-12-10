# client_shell

Read this before working in this area; update it in every PR that changes the area's code (CI checks). Keep it short: this is the handoff to the next session, not a log. History goes in `docs/decisions/`.

## Owns
- `src/client/`
- `src/app.ts`

## Contract with other areas
Depends on: engine, franchise, game_screen, league, teams. Used by: franchise, game_screen, league.
Files other areas import (changing these can break them; typecheck and tests catch it in CI):
- `src/client/faces` (used by franchise, game_screen, league)
- `src/client/kit` (used by franchise, game_screen, league)
- `src/client/ui` (used by franchise, game_screen, league)
- `src/client/ds/components` (used by franchise, league)
- `src/client/faces/plan` (used by franchise, game_screen)
- `src/client/insight` (used by franchise, league)
- `src/client/nav/keep` (used by franchise, league)
- `src/client/plays/source` (used by franchise, league)
- `src/client/plays/store` (used by franchise, league)
- `src/client/shell/shell` (used by franchise, league)
- `src/client/build_stamp` (used by game_screen)
- `src/client/camera_mode` (used by game_screen)
- `src/client/challenge/card` (used by franchise)
- `src/client/coach_suggest` (used by game_screen)
- `src/client/controls_side` (used by game_screen)

## Current state
- Roster Grader (`src/client/nfldata/`) mounts vendored grader 2.1.0 (This week / Stats / Front office); the host passes `title: 'Roster Grader'` (the package defaults to "Football Data").

## Next
(What the next session should pick up, in order.)

## Gotchas
- `vendor/nfl_data/` is generated: re-vendor with `node tools/vendor-nfl-data.mjs <grader checkout>`, never hand-edit (a hash test fails).
