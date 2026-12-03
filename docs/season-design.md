# Franchise season: design

The season on top of the franchise model (`docs/franchise-design.md`). Code: `src/franchise/season/` (pure TypeScript,
no DOM, no clock, no `Math.random`). Tests: `test/franchise/season/`. Every tunable is in `season/config.ts` with its
default documented there.

## Schedule (`schedule.ts`)

`generateSchedule({ league, year, seed })` with the season's seed (`deriveSeed(franchise.seed, 'schedule', year)`).
Weeks come from the franchise calendar (`regularSeasonWeeks`, 18), games per team from `ScheduleConfig` (17).

| Rule | How |
| --- | --- |
| Division rivals twice | `divisionMeetings` (2): one home, one away. |
| Everyone else at most once | The rest of the games go to teams outside the division, greedy by remaining need (Havel-Hakimi), preferring the conference (`weights.conference`) and this season's featured divisions (`weights.rotation`: one in the conference and one outside, rotating with the year, so opponents change every season). Only leagues too small to fill a season with new opponents repeat a game. |
| Home and away | Pairs met twice split; single games follow an Euler circuit, so every team's home count is within one of its away count. |
| Byes | `weeks − games` a team, inside `byeWindow` (5–14), at most `maxByesPerWeek` (6) teams off a week. An odd league sits someone every week, so its window is the whole season. |
| One game a week | Each week is a perfect matching of the teams that play, searched most-constrained team first. |
| Rematches spaced | Whole weeks are reordered (hill climbing; byes stay in the window) so a pair's second meeting is `minRematchGap` (3) weeks after the first where it can be: a soft rule. |
| Any league shape | A dead end retries from a fresh derived seed (`attempts`); a shape that can't take the config (e.g. one division of four with 17 games) meets rivals fewer times, then plays a game fewer. The schedule records what it settled on (`gamesPerTeam`, `divisionMeetings`). |

A 32-team season takes about 50 ms.
