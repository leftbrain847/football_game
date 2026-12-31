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
| `sacks` | sacks a passer took | the other side's `sk` in the game, to the team's passer with the most attempts | yes |
| `sack_fumbles_lost`, `rushing_fumbles_lost`, `receiving_fumbles_lost` | lost fumbles by the first carrier (a pass play's receiver: receiving; its passer or no carrier: sack; else rushing) | play log: outcome `fumbleLost`, `carrier`, family | yes (scramble fumbles count as sack fumbles: the log can't tell them apart) |
| `passing_2pt_conversions`, `rushing_2pt_conversions`, `receiving_2pt_conversions` | good two-point tries (XFL tries too) | play log: `twoPoint` rows | yes |
| `fg_made`, `fg_att`, `fg_missed`, `fg_blocked`, `fg_long` | field goals; `fg_long` is the season's longest (line + 17 yards) | play log: kick rows' `kicker`, `KICK_FLAGS` | yes (unverified against the contract) |
| `pat_made`, `pat_att`, `pat_missed`, `pat_blocked` | extra point kicks | play log: kick rows | yes (unverified) |
| `fg_att_0_29`, `fg_made_0_29`, … `_30_39`, `_40_49`, `_50` | field goals by distance | play log: kick rows | ours |
| `punts`, `punt_yards`, `punt_long` | punts, gross yards, the longest | play log: kick rows | ours |
| `age`, `games` (season only) | age in that season, games played | franchise, weeks | `games` yes |
| `fantasy_points`, `fantasy_points_ppr` | worked out when read (`withFantasy`), never stored | the columns above | yes |

Every number is counted from the engine's own events (box score) and the play log (who was on the field, what each
row shows). Nothing is estimated. Not counted yet: targets (agent F's branch adds the event; it slots in as a new
`STAT_FIELDS` or `LOG_FIELDS` entry), fumbles not lost, sack yards, return yards (the log has no returner column),
kickoffs (no kicker on kickoff rows). The stored format names its columns (lines format 2), so a chunk written before
a column existed reads with it as 0, and adding one changes no old data.

## Fantasy scoring

`fantasyPoints(line, scoring)`. Scoring is config (`FANTASY_SCORING.standard`, `halfPpr`, `ppr`, or any
`{ column: points }` map): 0.04 a passing yard, 4 a passing TD, −2 an interception, 0.1 a rushing or receiving yard,
6 a rushing or receiving TD, plus 0, 0.5 or 1 a reception. Lost fumbles and two-point conversions are counted now but
not in the three standard scorings (add `{ rushing_fumbles_lost: -2, … }` to a scoring to use them).

## Later: game lines and prop lines (design note, not built)

- **Game lines** (spread, total, moneyline): a pure `lineOf(game, ratings, history)` per scheduled game from team
  strength (points for and against so far, Elo-style), stored per week beside the schedule. Settling is counting:
  the final score is in the box. Nothing feeds back into the sim.
- **Prop lines** (a player's yards, TDs, receptions): from his `player_week` rows so far (a median and a spread per
  stat). Settled against the same rows. Kept small: one row per player per stat per week.
- Both are read-only outputs of the record, in the same nflverse-style export as everything else. They are never
  inputs to a game.
