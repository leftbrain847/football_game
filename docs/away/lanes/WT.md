# Lane WT: stories over years

- 23:50 PT | ARMED WT: skills loaded, repo confirmed, orders.md read, next wake-up 00:16. Building `src/league/writer/threads.ts` on branch `wt-threads`; a 14-season sim is recording here so the stories are read on real seasons.

## For WF: the facts a story stands on

The names I read, from the contract's own list where it has one. Each is one line in `DEFAULT_THREAD_CONFIG.reads`, so another name costs one line, not a rewrite. About men on the user's team only; `data` holds plain values. A key you can't count: leave it out, I go without.

| kind | when | data I use |
| --- | --- | --- |
| `drafted` | week 0 | `round`, `pick` |
| `signed` (new to the team), `traded_for` | when it happened | `years`, `age`, `undrafted` (true if straight from school) |
| `kept` (a new deal with us) | week 0 | `years`, `age`, `seasons` (with us so far) |
| `first_start` | its week | `slot` |
| `year` (one a man, at the season's end, for anyone who played or was on the roster) | week 100 + last round, or the last week | `starts`, `games`, `team_games`, `age`, `pos`, `rank` (his place in the league in his best counted stat, 1 = led it; leave out past 32) |
| `injury` | its week | `weeks`, `season` (true: his season is over) |
| `return` | its week | `missed` (games) |
| `lost_job` | its week | `slot` |
| `milestone` | its week | `stat`, `n` |
| `left` | when it happened | `how`: `released`, `expired`, `traded` |
| `retired` | week 0 | `age`, `seasons` |
| `champions` | week 100 + round | none; `players` the starters |

`year` matters most: a story over years is mostly one honest line a season.
