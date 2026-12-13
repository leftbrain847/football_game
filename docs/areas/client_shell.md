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
- Settings ends with **This device** (`src/client/save_move.ts` pure, `save_move_panel.ts` DOM, loaded on demand so the game screen's bundle stays free of franchise code): reload with the build stamp, and Move a league (`.league.json` out via a blob link, in via a file input, checked by `readSave`; replace only after a yes in a `sheet`). See `docs/decisions/moving_a_league.md`.
- The Roster Grader lists the season in progress first (`seasonInProgress`: the checkpoint's season plus its saved weekly parts), graded through the last week played; finished seasons come from `rows`. Player pages (`grade.ts`) still read the newest finished season only.

- `storeParts().index` (`src/client/plays/source.ts`) grades an index from before grades (format 1–2) from its rows when they're stored and puts it back as format 3 (#241, docs/decisions/film_room.md); rows gone, it reads as no grade. Backfills run one at a time per store, oldest season first; the write-back is skipped if the chunk changed meanwhile, and a failed write-back still returns the grades (stored next open).

- Film Room screen (#241 item 4, docs/decisions/film_room.md): `src/client/insight/filmroom.ts`, the insight section's fifth top tab "Film" (`{ k: 'film' }`): filters, sorts, a list of snaps opening the existing `snapPage`. It runs `findSnaps` (src/league/filmroom) on the page, yielding (`setTimeout`) before each chunk's scan; one picked end of the range reads 10 seasons (`seasonsOf`); the last answer is kept per section (back from a snap draws at once). Seasons that can't answer show "Rows cleared · Rebuild" when the host passes `InsightCtx.rebuild` (the League screen: its Data tab). Tested in `test/client/filmroom.test.ts` (real games through `findSnaps`, and the page on a small stand-in DOM: no DOM library in the tests).

- Film Room pickers (#241 Q8b): "Where they lined up" chips (`areaChoices` from league's `DEFAULT_ALIGNMENT_CONFIG`; same chip again clears) and a package picker, both in `src/client/insight/filmroom.ts` with the pure helpers in `film_looks.ts` (`FilmState.area`/`pkg` -> `FilmQuery.area`/`package`). The package list is built in the client on a tap ("Show packages"), never on open: `buildBook` folds each season's rows (`addSeason`, one season per `setTimeout` yield) over the picked range (none picked: latest 10), kept per section; established packages only (20 snaps a season), most snaps first, 12 shown, with name, first seen, inventor, snaps. Seasons whose rows are gone are named, not guessed. Nothing stored. Tests: `test/client/film_looks.test.ts`, plus the page test in `test/client/filmroom.test.ts`.

- Film Room deep links (#241 item 5b): `{ k: 'film', filter }` carries the filters (`FilmFilter` = part of `FilmState`), set over a fresh state when the page opens; changing a filter swaps the route to plain `{ k: 'film' }` (Back from a snap keeps the change). Links are `nav.go` (a page of their own; Back returns). Sources (`src/client/insight/film_links.ts`, pure): a fact row's "On film ›" (its seasons, and its concept for a run/pass concept's fact), Explore's "Watch these snaps in the Film Room ›" (counting snaps only; what doesn't carry is named) and a "Film ›" cell per row grouped by concept/offense/defense/season/down/distance, a team page, a concept page. Tested in `test/client/film_links.test.ts`.

- Reels (#241 item 6, docs/decisions/reels.md): `src/client/plays/reels.ts` (`reelShelf`: one `reel` chunk per reel, list/get/ids/create/save/remove (new ids after every stored chunk, damaged ones too), `.reels.json` export/import) and `src/client/insight/reels.ts` (Save to reel on the snap page, routes `{ k: 'reels' }` and `{ k: 'reel', id }`, linked as "Your reels ›" atop the Film Room). `InsightCtx.reels` absent: none of it shows. Dev page: `dev/insight.html?at=reels` (an IndexedDB store of its own; `&memory` for one that dies with the page). Tests: `test/league/reels.test.ts`, `test/client/reels.test.ts`.

- A change that redraws the page it's on goes through `stayPut(redraw)` (`src/client/nav/keep.ts`): window scroll and kept parts put back, the focused control focused again (same place among the page's controls, same label), no entry animation (`#app > main.ui-still`). Used by every Sandbox/League rules redraw (presets, players' position, house rules add/delete, apply) and the rulebook's picks (league's `rules.ts`). A tab switch still goes to the top. A house rule's Delete moves focus to Add (`.sb-add`), so Enter twice can't delete two rules; Apply that finishes after you left redraws nothing. Tested in `test/client/stay_put.test.ts` (stand-in DOM).

- Settings has "Camera style: TV / Classic" (J, 2026-12-11: Classic for every player; `src/client/camera_mode.ts`, stored as `football-game.camera-style.v1`, unset = TV). The game screen and the 3D replay read it as they open (`screenForPage` / `cameraFromQuery` in game_screen's `src/game/camera.ts`); `?camera=` in the URL wins. docs/decisions/camera.md.
- Settings' Camera choice also un-picks a picked Custom view (game_screen's saved views, `football-game.camera-custom.v1`; slots kept) via `chooseSettingsCamera` (`src/client/difficulty.ts`), so the next game opens on what Settings shows; while one is picked a read-only line under the choice names it. docs/decisions/camera.md. Tested in `test/client/settings_camera.test.ts`.
- Settings has "Throw control: Flick / Slingshot" and "Controls layout" (how to place the controls, and Reset) from game_screen's `src/client/game/throw_control.ts` and `src/client/game/control_places.ts` (`src/client/difficulty.ts`). docs/decisions/flick_throw.md.

- Make again (`remakeSeason`, `src/client/plays/rewind.ts`) plays a season again from its start snapshot under one world, so it refuses a season changed part-way through (played_games_stay.md), before any sim, for every season from the snapshot on: rules changed (`SeasonSummary.eras` > 1 stretch), or the season's stamp `changedWhilePlayed` not false (an edit a game reads, a game played on the field). For a season before the target, which is only simmed through, `changedAfterGames` must be false too (an edit at the draft pause). The person's own draft picks in such a season are left to the results check, whose message names them for a chain. All of this is in `unchangedOrThrow`. A season with no stamp (from before it: every season of an older save) is left to the results check (J, 2026-12-13). The results check (champion, runner-up, records, playoffs, averages) stays as a backstop (`REMAKE_WORDS.mismatch`); in a chain, earlier seasons that pass are written before a later one fails it. The reason shows as the toast (`REMAKE_WORDS`). Tested in `test/client/remake_edited.test.ts`.

- Designer drop check (Q9 3b slice 1, #241): when a drag ends on a spot that newly breaks a league rule, `.dz-placed` (under the hint) lists the new broken rules in the league's own words (`newBreaks`) with a 44px "Put him back" (restores the design before that drag). Nothing is refused or auto-reverted (a formation can need two moves to become legal); the Legal strip is unchanged. Cleared by the next edit. Checked by `elementFromPoint` on every button at 390x844, 844x390, 360x640. Next 3b: the defense designer UI on `DefenseDesign`, a chip row for motion in the seat panel.
- Play designer, one panel per man (Q9 part 2, docs/decisions/designer_all_eleven_duties.md): tap any of the eleven (QB too) and `seatPanel` in `src/client/designer/designer.ts` opens right under the field: his Job chips from league's `dutyChips`/`dutyChoices` via the pure `src/client/designer/seat.ts` (a disallowed duty is a disabled chip, its reason written under the chips), then his route chips (shown only when a route is allowed or his), reads, position, number, eligibility, spot, and the broken rules naming him. The QB's drop and depth stay in the play's chips. A tap picks the nearest mark within its tap circle (`seatAt` in draw.ts), not the top-most drawn, so the QB beside a gun back and each of the bunched linemen are tappable. Drawing a route stops when the pick changes or the man may not have a route (`canDrawRoute`). Tests: `test/client/designer_seat.test.ts`.

- Player card standing figure (#241 item 17b, docs/decisions/card_standing_figure.md): `src/client/explore/standing.ts` builds one 3D figure of the man shown (3d_engine `bodyOf` from his height/weight/position, his face's skin, his team's home uniform, bind pose, drawn once) into the card's `.xc-stand` slot when the "See him standing" chip is tapped (never automatic: ~1.3 s of main-thread work per figure measured); stepping or closing disposes it (renderer, geometries, team atlas, the per-body `body|`/`gear|` entries it added to the shared assets' cache). Own chunk; only when a franchise's `face` hook is registered; on any failure the slot is removed. Busts: not built.
- Player card (`src/client/explore/card.ts`): Move to… is a position picker (listed one marked) with `moveNote` saying the depth chart effect before the pick; the hook owner (franchise) does the move. docs/decisions/move_to_position.md.

## Next
- A run's carrier can be a WR/TE (league `carriers` rule, docs/areas/league.md): the league's play still (`src/client/league/playview.ts`) draws the named carrier (`carrierIdOf`); the designer panel reads the new `engine.carrier` reason ("this run shape can't hand to him") from `dutyChoices` unchanged.
(What the next session should pick up, in order.)
- Designer: tapping a disabled duty chip could light up the men its reason names (needs `dutyChoices` to return the violations, league area); a QB number field (`qbNumber` is stored, no input yet).
- Reels next: Save to reel from a Film Room row (rows are whole-row taps today; it needs a recall first), Watch in 3D on a reel's snap, a stored `ReplayFrames` track and the editor time track (6b/6c), a reel's export alone.
- Film Room pickers: the package list re-reads rows each time the range changes (books are not cached across sessions); a stored derived `packages` chunk would make it instant. Package lines don't show copiers or a fingerprint of the look yet.
- Film Room, rest of item 4: a `list` request in `scan_handler.ts` (run `listRows`) passed as `findSnaps`' `scan` from `data.ts`; an LRU on `data.ts`'s SeasonIndex cache (and drop evicted seasons from the worker); a player filter (needs rows; a picker of players); a season > week > game > drive browse; cancel/progress over long ranges. The hub tile is franchise's.
- Follow-up (franchise area, gap that was already there): `validateFranchise` doesn't check `extra.league` / `career` / `explore` / `cap` / `designs` / `plays`, so a checksummed league file with a bad extra still imports.

- Make again for a season whose only change was its rules: replay it in legs (to each era's week, the rules swapped, `carryYear`, on), then the same results check. Today it's refused.

- Film links that still need a filter the Film Room lacks: defensive call, run/pass, field zone (call facts and those Explore filters carry seasons only). No insight row names a result kind yet (the route carries one).

## Gotchas
- The hub's `change` carries the year in progress on with every edit (`carryYear`, not while the sim runs), so its screens and the next game read the year as the sim will; the sim never replays played weeks (docs/decisions/played_games_stay.md).
- A Back's scroll restore (`restoreView`, nav/keep.ts) runs for up to 90 frames and ends with its screen: it stops at its next pass once the page on `#app` it started for is replaced, or the page is gone (no window: teardown). A screen-level restore goes through `returnTo`, `stayPut` or `restoreScreen`, which keep it (one at a time) so `render` (ui.ts) cancels it the moment a screen is left; never call bare `restoreView` for a whole screen. The insight section keeps its own (`mountSection`: go, swap, back, leaving, and every host hand-off: openPlayer, openPlay, rewindTo, rebuild). Tested in `test/client/restore_cancel.test.ts` and `test/client/restore_screens.test.ts` (the real hub and League screen).
- A new rules or options menu that redraws on a change: wrap the change in `stayPut`, or update in place (Settings does). A bare redraw keeps the scroll in Chromium but drops focus and replays the page's fade-in; the live build before #247 sent League setup's rulebook to the top on every pick.
- Explore reads an open season end as the league's first or last season; its Film links fill both ends from `src.seasons()` (a two-ended range has no 10-season cap in the Film Room), so the counts match. A link's value the Film Room's pickers don't offer is dropped and named on the page (`applyFilter`).
- The insight top bar has five tabs; under 480px wide their padding shrinks so they fit a 390px phone. A sixth won't fit.
- Move a league is still to be tried on an iPhone Home Screen app (blob download + Files picker in standalone mode); the Franchise screen's copy-paste Export/Import is the fallback.
- League setup's Rulebook tab must read `setup.rulebook.state` (clock year + 1), not the franchise as is: the rulebook names the season it changes from the clock.
- `vendor/nfl_data/` is generated: re-vendor with `node tools/vendor-nfl-data.mjs <grader checkout>`, never hand-edit (a hash test fails).
- Every app change must run `npm run live` and commit `live/Football Game.html`: the index engine publishes that file, so skipping it leaves the live page stale (it sat at build 701, Dec 7, through 8 PRs).
