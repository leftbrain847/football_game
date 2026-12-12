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
- `src/league/nfldata/` feeds vendored grader 2.1.0; its new projected sacks (EDGE/IDL) and stat lines (QB/RB/WR/TE) fill from the adapter's pfrPass/pfrDef/playerGames with no adapter change (`test/league/nfldata_adapter.test.ts`).
- Film Room data (#241, docs/decisions/film_room.md): every snap's play grade is in the season index (`grade` column, index format 3, `NO_GRADE` = 255 for kicks and ungraded seasons, `SeasonIndex.graded`), written by `digestSeason`; older indexes are graded from their rows on open (`gradeIndex`, called by client_shell's `storeParts`).
- Film Room query layer (#241 3b, docs/decisions/film_room.md): `src/league/filmroom/` (`findSnaps`, addresses and drives, lineage, rule eras) over the warehouse's new listing mode (`listRows`/`mergeLists` in `warehouse/query.ts`) and derived `result` column. Pure, no UI; tested against the rows of a real 3-season log (`test/league/filmroom.test.ts`).
- Reels model (#241 item 6, docs/decisions/reels.md): `src/league/store/reels.ts` (pure): `Reel`/`ReelEntry`, create/rename/add/remove/move/delete, `entryOf` (one row via `pickPlays`, replays by itself), `reelWorld` (lineage's first world), `readReelsExport` (checks everything in a file). New chunk kind `reel` (side kind, never evicted). `filmPlayer` takes `onEnd` (a reel's next snap). The League screen passes the insight section `reels` (`reelShelf`).
- Game clock presets (docs/decisions/clock_presets.md): `src/league/clock_presets.ts` (`clockPreset`, `CLOCK_PRESETS`) behind the rulebook's `clock` rule (kind `preset`, several paths). The Rules tab shows it as a list. The sim and the screen's franchise games read it from `LeagueWorld.rules`. Standard = no clock in the rules (sim 15 min, screen 5).
- The Rules tab (`src/client/league/rules.ts`): a pick, Pick the standard rules and Clear go through client_shell's `stayPut` (the page stays where it is, focus on the choice); back from the review (Not yet, Back) is `returnTo`, so it lands where the rules were left. Confirm still goes to the top (the Saved line is there).
- `src/league/match.ts` is a per-snap stepper (docs/decisions/one_game_loop.md): `startGame`/`startJob` → `GameRun` (`step(override?)`, `live(override?)`, `view()`, `finish()`); `playGame` = start, step until done, finish, pinned bit for bit to pre-split fingerprints (`test/league/stepper.test.ts`, `stepper_fixtures.ts`).
- `run.relineup(team, lineup)` (2026-12-12, the pause menu's this-game depth chart, docs/decisions/in_game_depth_chart.md): from the next step a team plays `lineup` (hurt still out, kicks keep the opening K/P); throws while a live step is open. Rows log the men who played, so all replay bit for bit (`test/league/relineup.test.ts`). The default path is unchanged (no fingerprint moved).
- `run.peek(override?)`: the next step as it would go, run unchanged (body split into a pure `plan()` the step commits). `SnapOverride` also takes `layers` (extra engine layers on the scrimmage snap, logged in `dim_layer`, replay bit for bit), `timeout` (true/false in place of the clock rule) and `hurry` (offense only: `hurrySnapSeconds`). Tests: `test/league/peek.test.ts`.
- All eleven on offense (Q9 part 1, docs/decisions/designer_all_eleven_duties.md): `src/league/adapt/eleven.ts` (pure) reads a `PlayDesign` as 11 seats (`elevenOf`: body, spot, number, eligibility, `Duty` throw/handoff/carry/route/read/block), `placeSeat`, `withDuty`, `dutyChoices` (allowed or why, under the league's rules), `seatViolations`. A view over the design's own fields: no save change, programs unchanged. The designer's per-man panel reads it (client_shell, `src/client/designer/seat.ts`); a change to `dutyChoices`' reasons shows on screen. Tests: `test/league/eleven.test.ts`.
- Coaches flip plays (docs/decisions/ai_flip.md): `src/league/adapt/flip.ts` (`callFlip`, decision `flip`, film `flip@<run|pass>-<field|bound|mid>|<keep|flip>`), decided in `match.ts`'s `plan()` and logged as the mirror layer. Always on, no rule: a standard league's engine caller flips at the prior (`callFlipPrior`). Tests: `test/league/flip.test.ts`.
- Side tendency (docs/decisions/side_tendency.md): `src/league/adapt/side.ts` (sport-neutral side record, `leanSide`); `Tape.sides[team]` `<sit>|<keep|flip>` written per staff snap; `GameStaff.opponentSides` from the season film (`staffsOf`); `sideLeanLayer` (flip.ts) rolls a run blitz's box safety toward the expected side, a logged layer. Tests: `test/league/side_tendency.test.ts`.

## Next
- Q9 part 2 done (client_shell's designer: one panel per man on `dutyChoices`). Part 3: defense designs (needs an engine knob for per-defender spots and jobs, off by default); plan in docs/decisions/designer_all_eleven_duties.md.
- Coaches flip plays: (a) flip at the line: a second `flip` decision after the defense's call, keyed by the look (coverage shell, the rolled safety's side), logged as its own layer; (b) the defense's side lean is in (side_tendency.md) but acts only through the run blitz's safety: a broader engine side knob (whole-defense shade) would give it teeth; carry last season's side record; pass `opponentSides` in `src/client/franchise/season.ts` and the game screen's loop. The game screen's own loop (`src/game/session.ts`, `staff_calls.ts`, game_screen area) doesn't flip AI calls yet.
- Clock presets: once J has tested them and picks one, make it the standard (a new decision; the stepper fingerprints and realism tests will move with the sim's clock).
- Clock presets follow-ups: two late windows still assume 15-minute quarters and don't scale with a preset. One is `adapt/decisions.ts` (laterals, `lateSeconds`); the other is `warehouse/grade.ts` (leverage, `lateSeconds`).
0. Film Room: the screen is in (client_shell's `src/client/insight/filmroom.ts`, its notes list what's left there). Left here: lineage from the store's `books` chunks (`booksOf` → `lineageTree`) for a "this play and its copies" filter, and rule eras on the screen. The League screen passes the insight section `rebuild` (to the Data tab's Make again).
1. (next PR, game_screen area) Played snaps on `run`. Before a snap: `run.peek({ team, play, defense, layers, timeout, hurry })` gives the lined-up `PreparedSnap` (and the gap, timeouts, or a kick/the end); re-peek for audibles/Change play; nothing moves until `run.live(sameOverride)`. Pass the screen's layers on J's snaps in `layers` (difficulty `difficultyLayer` by play type and J's side, `YOU_PLAY` when he has the ball, `autoPaceLayer`, `runRealismLayer`); they are logged with the row. J's timeout/hurry-up go in `timeout`/`hurry` on the step they precede; his try pick in `try`/`tryPlay`. Run `runPlay` with `PreparedSnap.config` (already has the layers) and J's inputs, call at tick 0, snap at tick 1; resume the generator with the inputs. The parked draft `1b_rest.patch` has this wiring (screen.ts, league_game.ts) and its tests.
2. (franchise PR) season.ts/hub.ts pass `run`; `GameResult.injuries` replaces `liveInjuries` (J, one_game_loop.md).
3. Shared-seed modes without a league franchise (Daily Drive) would start a run with `PlayGameOptions.lineups`; not tried here.

## Gotchas
- `fact_input.e` on `throw`/`throwAt` is the person's ball speed (`speedYdsPerS`, yd/s, 0 = none; docs/decisions/throw_speed_input.md). Play log schema and pack v7: `unpackWarehouse` and `replayPlay` refuse a pack or game newer than `PLAY_LOG.schema` ("newer than this game reads"); v2–v6 read and replay as before. A future schema bump keeps that guard.
- `eleven.ts` stores nothing: a duty is read from `men[i].route`, `pass.reads`, `line[i].route`, `run.carrier`, `pass.action` (a man in the reads with no route is a `read`, as `viewOfDesign` counts him as going out; on a run, leftover routes are ignored). A new design field that changes what a man does must be read by `dutyOf` and written by `withDuty`, or seats lie. `withDuty(d, k, dutyOf(d, k))` must return `d` unchanged for every seat (tested on every preset, a routeless read and a run with leftover routes).
- A year in progress never replays because of a change (docs/decisions/played_games_stay.md): the sim carries its checkpoint (`carryYear`). Replaying from week 1 needs `YearCheckpoint.from`, which `carryYear` drops at the year's first edit, for good (an undone edit still counts). Never decide it by comparing checks. A rule change adds a stretch to `YearCheckpoint.eras` (in `carryYear`), which goes onto the season's `SeasonSummary.eras`.
- A reel entry is one packed row: a change to the pack (`packWarehouse`) or to `COL` must keep old entries readable, as for `rows` and `keep` chunks; `readReelsExport` refuses an entry whose keys don't point at rows (`wellKeyed`). A crafted entry can still hold odd numbers in its dimension rows; the screen catches a replay that throws.
- `Tape.sides` is keyed by the flip situation; change `flipSituation` and old side records stop matching. The side lean's draw is salt 9; its layer sits after the flip layer in `dim_layer`.
- Every caller flips (no rule). The flip draw uses salt 8 on the snap seed; a new staff decision takes a new salt. The flip layer sits after the lateral layer and before an override's layers in `dim_layer`; keep that order or rows stop replaying.
- The `clock` rule owns the whole `clock` object and the two special-teams windows (`CLOCK_PRESET_PATHS`) in `LeagueWorld.rules`. A future rule that sets one of those must become part of the presets, or the clock reads as Custom, which is kept, never dropped. A preset's snaps in its label are measured numbers: re-measure (`hurryShare` in `test/league/clock_presets.test.ts`, more seeds) if the engine's clock or tempo changes.
- A new index column goes last in `INDEX_COLUMNS` and bumps `INDEX_FORMAT` in `season_index.ts`; every older format keeps its own column list there (format 2 is tested by a hand-packed index in `test/league/index_grades.test.ts`).
- Keep `snapSeed`'s n one per step: a fourth-down kick (and the kickoff after a field goal) is its own step; a touchdown's try and kickoff belong to the snap's step. Any change to `match.ts` must keep `test/league/stepper.test.ts`'s fingerprints (they also cover rotation, injuries, XFL tries and house rules); if a change is meant to alter games, that's a new decision and new fingerprints.
- `peek` and the step share `plan()`: anything that changes a step goes in `plan()` (pure) or after it in `body`, never between, or peek and step disagree. `timeout`/`hurry` are reported applied only when they decide something (none left, `hurry: false`, the defense's hurry → ignored). Layers must be plain JSON (NaN/Infinity/undefined/-0 refused); the row's layer text is taken in `plan()`. Peek's series/clock are frozen copies.
- A bad override throws before the step starts (run unharmed); a failure mid-step or a `live()` generator left early breaks the run for good (restart with `startGame`); while a `live()` step is open, `step`/`live` throw. `StepResult.override` lists applied vs ignored fields.
- An override's AI call is still computed then replaced (pure), so nothing else moves; the defense's counter reads the offense's actual (overridden) call. Inputs equal to the sim's own are logged as a simmed snap.
- In the 8-team test fixture the grader's projections read high (pressure ~40% of dropbacks; one WR at ~239 receiving yd/game). The game's own box score agrees with the adapter (checked 2026-12-10), so it's the sim's output, not the mapping.
- Film Room: a player filter reads every asked season's rows (the index has no players): slow over many seasons, and seasons without rows come back in `rebuild`. A sack is read off `body` 0 (no carrier, or a carrier with no recorded body). The drive is derived, not stored: change `driveColumn` and every address's drive moves.
- `runNflDataJob` takes an optional `live` season (the client's season in progress); `contractOf` then uses its schedule, week and injuries.
