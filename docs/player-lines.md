# Player lines

What every simmed player produced, game by game and season by season, kept in the plays store and named the way
nflverse names its player stats. J's NFL Data app (nfl_roster_grader) reads nflverse-shaped tables, so it can run on the
sim's league. **The direction is one way: sim → those tables.** No real people or real stats ever come into the game.
Every row's `source` is `'sim'`.

Code: `src/league/warehouse/lines.ts` (pure). All names are in `STAT_FIELDS` and the two row types, so the coming
export contract (the full set: player_weeks, pbp, snaps, rosters, depth charts, schedules, contracts, transactions…)
can rename or add columns in one place.

## Grains

| Table | Grain | Chunk | Kept |
| --- | --- | --- | --- |
| `player_week` | one player, one game (playoffs included) | `weeks` | evictable with the season's rows; a re-sim from the snapshot makes it again |
| `player_season` | one player, one season, one `season_type` | `lines` | forever |

Season lines are the sums of the player's weeks (`playerSeasonsOf`), split by `season_type`: `REG` for the
regular season, `POST` for the playoffs. A playoff game's `week` is `PLAYOFF_WEEK` + round (`season.ts`).

## Columns

| Column | Meaning | From (the sim) | nflverse name? |
| --- | --- | --- | --- |
| `source` | always `'sim'` | | ours |
| `season`, `week`, `season_type` | when | schedule | yes |
| `player_id` | the franchise's player id | franchise | yes (sim ids, not GSIS) |
| `player_display_name`, `position` | name and position as the season began | franchise | yes |
| `recent_team`, `opponent_team` | team ids | schedule | yes |
| `offense_snaps`, `defense_snaps` | snaps on the field (scrimmage snaps and tries) | play log units | ours (nflverse snap counts sit in their own table) |
| `completions`, `attempts`, `passing_yards`, `passing_tds`, `interceptions` | passing | box score `pc pa py pt pi` | yes |
| `carries`, `rushing_yards`, `rushing_tds` | rushing | `ra ry rt` | yes |
| `receptions`, `receiving_yards`, `receiving_tds` | receiving | `rc cy ct` | yes |
| `def_tackles`, `def_sacks`, `def_interceptions` | defense | `tk sk ik` | to check against the contract (not verified; nflverse's defensive tackle columns may be split into solo and assisted) |
| `broken_tackles`, `moves_won` | the sim's own | `bt mv` | no |
| `age`, `games` (season only) | age in that season, games played | franchise, weeks | `games` yes |
| `fantasy_points`, `fantasy_points_ppr` | worked out when read (`withFantasy`), never stored | the columns above | yes |

Every number is counted from the engine's own events (box score) and the play log (who was on the field). Nothing is
estimated. Columns the sim doesn't count yet are **absent, not zero**: targets, fumbles and fumbles lost, sacks
taken by a passer, two-point conversions, return yards, kicking and punting.

## Fantasy scoring

`fantasyPoints(line, scoring)`. Scoring is config (`FANTASY_SCORING.standard`, `halfPpr`, `ppr`, or any
`{ column: points }` map): 0.04 a passing yard, 4 a passing TD, −2 an interception, 0.1 a rushing or receiving yard,
6 a rushing or receiving TD, plus 0, 0.5 or 1 a reception. Fumbles lost and two-point conversions aren't counted yet,
so they aren't scored.

## Later: game lines and prop lines (design note, not built)

- **Game lines** (spread, total, moneyline): a pure `lineOf(game, ratings, history)` per scheduled game from team
  strength (points for and against so far, Elo-style), stored per week beside the schedule. Settling is counting:
  the final score is in the box. Nothing feeds back into the sim.
- **Prop lines** (a player's yards, TDs, receptions): from his `player_week` rows so far (a median and a spread per
  stat). Settled against the same rows. Kept small: one row per player per stat per week.
- Both are read-only outputs of the record, in the same nflverse-style export as everything else. They are never
  inputs to a game.
