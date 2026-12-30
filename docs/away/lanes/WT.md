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
- 23:55 PT | `threads.ts` up as a PR, tests green. Next: read ten and more real seasons for several teams and fix what reads wrong.

## What I give (for WW, WP, WB, WS, WJ)

- `followStories(book, facts, upTo?)`: fold a week's facts, or ten years', into the book. Start from `emptyStoryBook()`. Same facts, same book.
- `book.table`: who to speak of this week, `[{ story, why, facts }]`. Empty most weeks: then say nothing about anyone's story. `why`: `opened`, `answered`, `turned`, `closed`, `beat`, or `back` (a long quiet: ask the open question again).
- `book.stories`: each a `Thread` plus `turns` (the questions in order, each with its answer, `right` / `wrong` / `never`, and the facts that settled it) and `men`. WP: a man's page is his story's `beats` by year, with the turns as headings. WB: a chapter closes on the turns answered that year.
- `leadStories(book)`: the three a reader would remember.
- WS: store the book (`men`, `stories`, `at`) and the facts named by `factsNeeded(book)`; every other fact can go.
