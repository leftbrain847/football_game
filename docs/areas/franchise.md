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
- Season games and exhibitions on the league's stepper (`src/client/franchise/league_run.ts`, docs/decisions/franchise_live_games.md): `seasonRun(state, job)` is `startJob` on the sim's own context (`yearNow`: the file's checkpoint resumed), passed to `runGame` as `run`; the exhibition is `exhibitionRun` (you at home, saved charts). Result, injuries and play log are the run's (`run.finish()`, `playedOfResult`); saved once (`keep`), then the rest of the week sims.
- Game length is the league's Game clock rule (Standard: the sim's 15-minute quarters).
- Leaving a started season game (confirm via `runGame`'s `leaveWarning`) sims the rest and saves; an exhibition or away game left part-way doesn't count.
- Away season games still use the screen's own loop (the screen plays team 0 = the job's home): `seasonGame` gives the job's seed and `jobBase` (the league's rules and clock, without building the year), lineups as before (`awayLineups`). So does a season the sim would replay first (`yearNow` null: `usableCheckpoint` refused) and a run that fails to start.
- Tests: `test/franchise/league_run.test.ts` (context = the sim's, lined-up-not-played = `playJob`, leave = simmed, standings as simmed, clock rule).
- Player card Move to… lists a player at another position (`src/franchise/chart/relist.ts` `changePosition`, `startDrops`; docs/decisions/move_to_position.md). The hub's hook saves and redraws the explorer/roster with his card open; over the depth chart, the chart screen swaps in its own hook while a card is open (`card()` in `src/client/depth/screen.ts`).
- `Player.trainedAt` (optional) + `homePosition` in `fit.ts`: the fit model's natural position. Use `homePosition`, not `p.position`, wherever "natural / learned" is meant.

## Next
1. Away games on the run: needs a game_screen PR seating you as team 1 in `LeagueGame` (state, records, overrides, pause menu rows and lineups). Then drop `awayLineups`, `liveInjuries` and `playedGameOf` from season.ts.
2. League follow-up: a played game keeps no tape, call counts or learned records in the season (`resultOf` in src/league/myseason/played.ts); keep them in `PlayedGame` so a played game is the simmed one in full.
3. `yourStaff` with season film (#241 item 2 rest); the log doesn't mark who called a snap (`liveFilmOf(log, 0)` films watched snaps as yours).
4. J: Standard's 15-minute quarters on a phone (see the decision).

## Gotchas
- A screen redrawn in place with its scroll kept (Move to…, a trade accepted) uses client_shell's `restoreScreen(captureView())`, not bare `restoreView`, so leaving the screen cancels the restore (nav/keep.ts).
- The hub's `change` carries the year in progress on with every edit (`carryYear`, not while the sim runs): any change applies from the next game, never to games already played (J, 2026-12-11, docs/decisions/played_games_stay.md). The League rules tile says "from the next game".
- `yearNow` builds a `startYear`/`resumeYear` (~35–60 ms in node for a 32-team league): call it once per game, not per frame.
- Mirror the sim, not the screen: `yearNow` uses the sim's `usableCheckpoint`; any change to the world (a chart edit, a rule) makes the sim replay the year, so home games fall back to the own loop until the sim has run again.
- In the run, team 0 is the job's home team: never pass `run` for a game where you are away.
- `moveOutlook` returns null at his home position (which can differ from the listed one): callers must not `!` it per position.
- Draft-room bug (not fixed, own PR): `src/client/franchise/draft.ts` registers `moveTo: undefined` on the global explore hooks and nothing restores the hub's, so after the draft room the card's Move to says "Open a franchise" until the hub is opened again.
- After a relist, an auto-fill or the offseason depth rebuild may put him back by fit unless he's pinned (the card's move note says so).
- Contracts and trades price a relisted player at the higher of `trainedAt` and his listed position (`pricedAt` in contracts.ts, `positionsFor` in trade/models.ts); `marketOf`'s yardstick still counts him at his listed position.
