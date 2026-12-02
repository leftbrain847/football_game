# League explorer: design

Where the hours go: comb the whole league for the player your idea needs ("the tallest, strongest, fastest guy who can truck"), then move him or trade for him. Code: `src/franchise/explore/` (pure TypeScript, no DOM). Tests: `test/franchise/explore/`.

## Query engine

| Piece | File | What |
| --- | --- | --- |
| Source and seams | `source.ts` | `ExploreSource`: players, season, team of each, plus three seams: `knowledge` (scouting ranges), `fit` (position fit; defaults to the depth-fit model), `stats` (season sim). `sourceFromFranchise(state)` builds one. |
| Table | `table.ts` | Every player a row, every attribute a column, stored per column (typed arrays). Player facts, measurables, all 19 ratings, potential, upside, fit at all 14 positions with best position and the gain from moving now, and the best other position once learned (full familiarity) with that gain, personality and contract when known, stats when given. Missing or hidden = `NaN`, sorted last. Fit columns fill on first read (`LazyColumns`): they cost ~14 fit-model runs per player. |
| Indexes | `indexes.ts` | Sorted order per column (range filters by binary search), value → rows (set filters), percentiles and ranks (league or within position), mean and spread. Memoised per table. |
| Filters and sorts | `query.ts` | Ranges (value or percentile), sets (in / not in), text search; the most selective indexed filter runs first. Sort by a column or a weighted blend of z-scores. |
| Formulas | `formula.ts` | A hand-written parser (no eval): `+ − × ÷ %`, comparisons, `min max abs sqrt round floor ceil clamp if pct`. Names are column ids or headers, any case. Errors carry their position. Length, size and depth are capped (`ExploreConfig.formula`). |
| Lookalikes | `similar.ts` | Nearest players by z-scaled distance over ratings and body; score 100 = identical. |
| Views | `view.ts`, `presets.ts` | Columns, filters, sort, formula columns and percentile scope as one JSON object (`v: 1`), validated on load. Presets: whole league, biggest men who can run, trucking backs, hidden speedsters, position switch candidates, undervalued veterans. |

Hidden truth never leaks: with a scouting provider, every number (overall, fit, formulas, lookalikes) uses the middle of the known range; the table shows the range.

## Speed (2,208 generated players, desktop core; a phone is ~3–5× slower)

Build 25–50 ms, fit at every position 175 ms (once, on first use), filter < 1 ms, sort ~1 ms, blend ~2–4 ms, lookalikes ~10 ms, all six presets ~5 ms. `npx vitest run test/franchise/explore/perf.test.ts --silent=false` prints them.

## Open questions for J

- Percentile colours: league-wide (a guard's speed looks red) or within position (default for the veterans preset)? Both are a toggle; which should be the default?
- "Undervalued" needs contracts; until the cap lands it ranks good veterans by late draft round.
