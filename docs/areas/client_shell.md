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
- League setup (`src/client/lab/setup.ts`) has one "Rules for season 1" card (summary line from `src/client/lab/rules_summary.ts`) opening League rules (`mountSandbox` with `setup.rulebook`); every league entry gets the same tabs (`sandboxTabs` in `src/client/sandbox/tabs.ts`). The setup page's sticky bar is solid (`.lab.setup .ui-actionbar`). See `docs/decisions/commissioner.md`.
- The Roster Grader lists the season in progress first (`seasonInProgress`: the checkpoint's season plus its saved weekly parts), graded through the last week played; finished seasons come from `rows`. Player pages (`grade.ts`) still read the newest finished season only.

- `storeParts().index` (`src/client/plays/source.ts`) grades an index from before grades (format 1–2) from its rows when they're stored and puts it back as format 3 (#241, docs/decisions/film_room.md); rows gone, it reads as no grade. Backfills run one at a time per store, oldest season first; the write-back is skipped if the chunk changed meanwhile, and a failed write-back still returns the grades (stored next open).

## Next
(What the next session should pick up, in order.)

## Gotchas
- League setup's Rulebook tab must read `setup.rulebook.state` (clock year + 1), not the franchise as is: the rulebook names the season it changes from the clock.
- `vendor/nfl_data/` is generated: re-vendor with `node tools/vendor-nfl-data.mjs <grader checkout>`, never hand-edit (a hash test fails).
- Every app change must run `npm run live` and commit `live/Football Game.html`: the index engine publishes that file, so skipping it leaves the live page stale (it sat at build 701, Dec 7, through 8 PRs).
