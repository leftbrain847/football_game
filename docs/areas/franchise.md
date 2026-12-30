# franchise

Read this before working in this area; update it in every PR that changes the area's code (CI checks). Keep it short: this is the handoff to the next session, not a log. History goes in `docs/decisions/`.

## Owns
- Kick units (2026-12-28, [decision](../decisions/moves_one_rule.md)): a played return is manned by `returnPersonnel` (`src/franchise/bridge.ts`), by position, second string first, the returner from KR or PR on the chart, the kicker himself. Only with `run.bodies` on (`kickUnitsOn`); off, the scrimmage lineup as before.
- `src/franchise/`
- `src/client/franchise/`
- `src/client/depth/`
- Career page (`src/client/franchise/career.ts`, 2026-12-30, [decision](../decisions/player_card_parts.md)): his background line, his Habit (league area's `habitOf`), and his rookie face beside today's from 32 (`CAREER_UI.thenAndNow`).

- A prospect's story lines (`scouting/prospects.ts`) are read again years later by the league area's `storyOf`: a change to the draws or the words there changes men already in a league.
- `rareBodyOf` (`outliers.ts`, 2026-12-30) names a man's rare body as he is today. No screen shows it yet.
- The saves list says the week a part-played season is at (`SlotEntry.next`, written with each save; 2026-12-30): the file's own clock stays in preseason until the season is over.
- Who is hurt this week comes from `hurtNow`/`teamHurt` (`src/league/myseason/hurt.ts`), never from `Player.injury` (last year's leftovers in season); the depth chart shows it and must not store it (2026-12-30, [decision](../decisions/injuries_and_rotation.md)).
- `toEngineRatings` hands over a copy on purpose (a fixed shape the engine reads faster; 2026-12-28).
- "Before the N season" (`src/client/franchise/summer.ts`, 2026-12-30, [decision](../decisions/understanding_impacts.md)): what the offseason did to your team, from the league's ledger (`src/league/summer.ts`). It opens when a one-season run ends past an offseason with the Team page showing, and from "Last offseason" at the top of Roster (`RosterHomeOptions.actions`: the row of tools under the table is full at 390 px). Several seasons at once: only the button, for the last one.

## Contract with other areas
Depends on: client_shell, engine, game_screen, league, teams. Used by: client_shell, game_screen, league.
Files other areas import (changing these can break them; typecheck and tests catch it in CI):
- `src/franchise/types` (used by client_shell, game_screen, league)
- `src/franchise/bridge` (used by game_screen, league)
- `src/franchise/explore` (used by client_shell, league)
- `src/franchise/positions` (used by game_screen, league)
- The trade sheet says what a trade does to your team (`src/franchise/trade/impact.ts`, 2026-12-30, [decision](../decisions/understanding_impacts.md)): made on a copy, read with the depth chart's and the cap's own functions. `executeTrade` never starts the man you get; the sheet's checkbox does (`lineupAfter`: fill what the trade emptied, start him, fill what that emptied, never his spot).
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
- The draft room says who goes when the draft ends (`draftCuts`, the draft's own cut on a copy; My team sheet) and that Round, Picks and To end pick for you too (2026-12-30, [decision](../decisions/draft_room_list.md)). Your own picks in it are counted, never named: naming them would leak what `known.ts` hides.
- The depth chart screen says when each group plays, which spots no game reads (`UNUSED_SLOTS`: take a spot out once a game uses it) and what your coach changed this season (`src/client/depth/words.ts`, 2026-12-30, [decision](../decisions/in_season_depth_charts.md)).
- Any edit to your team's chart from a screen starts from `withChartInForce` (`src/league/store/charts.ts`, 2026-12-30): your staff's in-season chart is played over the file's own, so an edit made on the file's alone is ignored.
- The first draft's men are signed as the room closes (`contracted`, league's `saved.ts`, 2026-12-30; [decision](../decisions/contracts_and_the_cap.md)): `finishDraft` itself gives no contracts.
- The draft room practices a changed house rule first (`learnFirst` in `src/client/franchise/season.ts`, 2026-12-28, [decision](../decisions/trait_practice.md)): opened straight away, it froze the page for minutes and did it again each time.
- `jobBase` (`src/client/franchise/league_run.ts`, the config your season game is played under if the league's run fails to start) lays the league's expected-points table as the file holds it (2026-12-27, [switch_on_3](../decisions/switch_on_3.md)): read only, no practice game. On a file that never learned its rules it is the film alone, not what the run would learn; `test/franchise/league_run.test.ts` "the cheap config…" hands it the learned file and states a small bootstrap (`quickLearn`).
- Your season game (`src/client/franchise/season.ts` `play`) and an exhibition (`hub.ts`) call `learnFirst` (league area, `src/client/league/learn_first.ts`) before building the game: with one expected-points source on ([decision](../decisions/one_expected_points.md); off by default, then it does nothing) a first season under a rulebook plays its practice games first, saves the file, then opens the game.
- The hub passes Roster an `edit` (`src/client/franchise/hub.ts`): Roster's What pays section saves the league's measurement through it ([adjusted overall](../decisions/adjusted_overall.md)). Nothing in `src/franchise/` reads adjusted overall: it is the commissioner's view, never a staff's (`test/league/adjusted_guard.test.ts`).
- `DraftState.heightPrefs` + `heightBinIn` (set with `withHeightPrefs`): per team, a board multiplier `1 + pref` per `<position>:<height bin>` (`heightKey`); in the board's cache key. `DraftState.ratingPrefs` weights may now name a number of the player's own (`heightIn`, `weightLb`) as well as a rating (`attributeOf` in `draft/board.ts`). `WorthFn` (contracts) takes his height and weight too. The league sets these from its usage film ([Every attribute evaluated](../decisions/every_attribute_evaluated.md)); absent, boards are as before.
- `DraftState.ratingPrefs` (set with `withRatingPrefs`): per team and position, a board multiplier `1 + base + Σ w[rating] × rating` held to ±`max`; in the board's cache key. The league sets it from its usage film ([Rules reach everyone](../decisions/rules_reach_everyone.md)); absent, boards are as before.
- Jumping ([decision](../decisions/jumping.md)): worked out by `jumpingOf` (`src/franchise/ratings.ts`), never drawn; loops that draw ratings walk `DRAWN_RATING_KEYS`, not `RATING_KEYS`, so add no draw for it. `baselineOf(pos, 'jumping')` is derived: use `baselineOf`, not `POSITION_SPECS[pos].baseline[k] ?? RATING_FLOOR`. Saves are version 8 (`withJumping`).
- **The hub is the Team page** (`hub.ts` frames `season.ts`'s page: this week, sim, schedule, standings; docs/decisions/reorg_2026_12_22.md) and registers Roster, League, Film and Design. `src/client/league/sim_panel.ts` is the only place that sims seasons. Saves go one at a time (`save_queue.ts`, tested): ask with `persist()`, which says if it worked; `leave()` stores first. A screen that changes the franchise uses `edit` (refused while simming), not `change`.
- Season games and exhibitions on the league's stepper (`src/client/franchise/league_run.ts`, docs/decisions/franchise_live_games.md): `seasonRun(state, job)` is `startJob` on the sim's own context (`yearNow`: the year carried on with `carryYear`, then its checkpoint resumed, as the sim does), passed to `runGame` as `run`; the exhibition is `exhibitionRun` (you at home, saved charts). Result, injuries and play log are the run's (`run.finish()`, `playedOfResult`); saved once (`keep`), then the rest of the week sims.
- New franchise (`src/client/franchise/screen.ts`): whose team (take one over, create one, or one you made, which takes a team's place by `withTeamIn` in src/teams) › Preseason / Before the draft / Full draft › League setup for every start. The Monthly Challenge is a tile there. docs/decisions/reorg_2026_12_22.md.
- Game length is the league's Game clock rule (Standard: the sim's 15-minute quarters).
- Away season games are on the run too: `seasonGame` gives `seat` 1, passed to `runGame` (`seat`), lineups you-first (`youFirst`), film `liveFilmOf(log, seat)`. Recorded home first as the schedule has it (`playedOfResult`).
- Leaving a started season game, home or away (confirm via `runGame`'s `leaveWarning`), sims the rest and saves; an exhibition left part-way doesn't count (agreed with J).
- The screen's own loop is left only for a run that fails to start (`seasonGame` why `failed`, an error): the job's seed and `jobBase`, lineups from `awayLineups`, result from `playedGameOf`/`liveInjuries`. A world changed since the last saved week no longer falls back: `yearNow` carries the year on first, so every season game is on the run.
- Tests: `test/franchise/league_run.test.ts` (context = the sim's, lined-up-not-played = `playJob` home and away, leave = simmed, standings as simmed, away recorded the right way round, exhibitions never in the season, clock rule).
- Save to team depth chart from the game's pause menu (docs/decisions/in_game_depth_chart.md): season games and exhibitions pass `runGame` a `saveDepth` that writes the game's slot orders with `withSlotOrders`/`mergeOrder` (src/franchise/chart/order.ts) plus `noteRoleChanges`, saved like a hub edit (refused while simming). Next (franchise): a stored Development list per slot, adjustable in the depth editor, for the game's Dev string.
- Player card Move to… lists a player at another position (`src/franchise/chart/relist.ts` `changePosition`, `startDrops`; docs/decisions/move_to_position.md). The hub's hook saves and redraws the explorer/roster with his card open; over the depth chart, the chart screen swaps in its own hook while a card is open (`card()` in `src/client/depth/screen.ts`). In the draft room the card's Move to… works on your roster ("Show mine", My team): the room relists him on its own state, rebuilds its table and saves; the offseason room's keep (`draftRoomKeep` in season.ts) carries the listing onto the file with `carryRelists` (relist.ts), moving its `last` on at once since the hub's save changes the file at once. A move tapped while a pick or sim runs waits for it (`queued`) and is saved with its result. A pick made in the room can't be moved until the draft is done (his card isn't yours in the room's table).
- Hidden truth (B3-b, J 2026-12-18: option (a)): a draft-pool prospect's development curve and traits are blank in the explorer unless his `Known` carries them (`Known.devCurve` / `Known.traits`, set only by a knowledge provider). Personality is hidden the same way for pool prospects, but also for rostered players with no provider; curve and traits are not (no provider = the truth). Test: `test/franchise/explore/hidden_truth.test.ts` (real path through `draftKnowledge`).
- Who a man is (`mind/character.ts`, 2026-12-30, [decision](../decisions/who_he_is.md)): `characterOf` is what you know of his five scores, `wordsOf` how a screen says it (`readOf`: the hedge apart, to set it lighter; `PERSONALITY_LABELS` in `explore/table.ts` names them). Never show or pass on `personality` itself. In a franchise ask `characterIn` (league area, `src/league/mind/know.ts`).
- `Player.trainedAt` (optional) + `homePosition` in `fit.ts`: the fit model's natural position. Use `homePosition`, not `p.position`, wherever "natural / learned" is meant.
- While the league sims, the Team page takes each week as it is saved: the banner, the record tiles, this week's card, the schedule and the standings are swapped in place (`seasonParts` in `src/client/franchise/season.ts`, 2026-12-30). The rest of the page is drawn only when a run starts or ends.
- `DraftState.usagePoints` + `usagePointsMax` (set with `withUsagePoints(state, points, max)`): per team and player id, overall points its film gives the man at his own position (the pool's prospects and its own active, practice and reserve men; zeros left out). `buildBoards` multiplies his talent value by 2^(points / `doublingPoints`) with the points held to ±`usagePointsMax`; `choose` reads his role on perceived current + points and `cutDown` (the cut in `finishDraft`) keeps by overall + points + room to grow, both uncapped. Checked by identity in the board cache (not stringified: up to 208 KB for 32 teams). Not saved in a league: the draft room is rebuilt from the checkpoint and the file keeps the picks. The league sets it when `UsageConfig.oneWorth` is on ([Every attribute evaluated](../decisions/every_attribute_evaluated.md), "Drafted for"); absent, boards and cuts are as before. `expireContracts` and `capCuts` (src/league/cap.ts) take a team's own worth (`worthTo`) the same way, and the trade sheet (`src/client/franchise/trade.ts`) weighs an offer with `leagueTradeModels(worldOf(state))`: the trade model's fit plus the other team's film points, the plain model when one worth is off. `finishDraft`'s depth charts are plain (no film); the league replaces them at the end of its offseason. Gotcha: `boardsFor`'s key still stringifies `prefs`/`ratingPrefs`/`heightPrefs` on every call (once a pick); with one worth on those are not set.

## Next
0. Seen in a 5-season sim on standard rules (2026-12-22): passing leaders at 11,000 to 17,000 yards a season, runs at 8% of calls, points a game from 41 to 63. Every screen agrees, so it's the league's play (engine and staff learning), not the counting. J to decide.
1. The `failed` fallback (a run that throws on start) still plays the own loop, where a game left part-way doesn't count. If it never fires in practice, replace it with a toast and drop `awayLineups`, `liveInjuries` and `playedGameOf` from season.ts.
2. League follow-up: a played game keeps no tape, call counts or learned records in the season (`resultOf` in src/league/myseason/played.ts); keep them in `PlayedGame` so a played game is the simmed one in full.
3. `yourStaff` with season film (#241 item 2 rest); the log doesn't mark who called a snap (`liveFilmOf(log, 0)` films watched snaps as yours).
4. J: Standard's 15-minute quarters on a phone (see the decision).

- `showHome` (`src/client/franchise/screen.ts`) starts a new league's practice games as its hub opens (`learnAhead`, league area; 2026-12-30).
- The hub passes `tradeBusy` and `onTradeBusy` (sim `start`/`done`) to the explorer, so a card's Trade for him is greyed with "Simming: stop it to trade" while the league sims and re-enables after (A5; `src/client/explore/trade_button.ts`, `test/client/trade_button.test.ts`).

## Gotchas
- A played game's `PlayedGame.overtime` is optional (absent = no, old saves); `resultOf` reads it so a played game matches the simmed one (see league.md).
- A screen redrawn in place with its scroll kept (Move to…, a trade accepted) uses client_shell's `restoreScreen(captureView())`, not bare `restoreView`, so leaving the screen cancels the restore (nav/keep.ts).
- The hub's `change` carries the year in progress on with every edit (`carryYear`, not while the sim runs): any change applies from the next game, never to games already played (J, 2026-12-11, docs/decisions/played_games_stay.md). The League rules tile says "from the next game".
- `yearNow` builds a `startYear`/`resumeYear` (~35–60 ms in node for a 32-team league): call it once per game, not per frame.
- `toggleFollow` counts only men still in the league towards `maxFollowed`; the follow list may hold retired men (2026-12-30).
- Mirror the sim, not the screen: `yearNow` does what the sim does at its start, `carryYear` then `usableCheckpoint`. A change to the world (a chart edit, a rule, a followed player while the sim ran: openSeason gets the raw state) goes on from the next game under the world as it is now. If the sim's resume rule changes, change `yearNow` with it.
- In the run, team 0 is the job's home team: for an away game pass `seat: 1` with `run`, and anything you read straight from the run (`view()`, `finish()`, its log) is home first.
- `moveOutlook` returns null at his home position (which can differ from the listed one): callers must not `!` it per position.
- The draft room borrows the global explore hooks (`borrowExploreHooks` in draft.ts) and puts the hub's back on every way out (Back, onDone, complete, report). The restore works once (a late `.finally(onDone)` can't undo a newer room's hooks). A new way out of the room must go through its wrapped `o`, not `opts`, or the hub's Move to… / Trade for him die again (fixed in Q6; test/franchise/draft_room_move_to.test.ts).
- After a relist, an auto-fill or the offseason depth rebuild may put him back by fit unless he's pinned (the card's move note says so).
- Contracts and trades price a relisted player at the higher of `trainedAt` and his listed position (`pricedAt` in contracts.ts, `positionsFor` in trade/models.ts); `marketOf`'s yardstick still counts him at his listed position.
