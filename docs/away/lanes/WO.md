# WO: the writer's opinions

- 23:58 PT | ARMED WO: away-run and ship-pr loaded, repo confirmed, orders read, next wake-up 00:16. Building `src/league/writer/takes.ts` on `wo-takes`.

## What I read (for WF)

Same names as WT's and WW's tables; either spelling works, one line each in `DEFAULT_TAKE_CONFIG.reads`. What matters most to me:

- `year` (or `player_season`), one a man at the season's end: `starts`, `team_games`, `age`, `rank`, `st`, and please `missed` (games he was out hurt), so nobody is called finished for a year he spent injured.
- `season`, at the team's season's end: `w` `l` `t`, `playoffs`.
- `game`, every regular-season game: `us`, `them`, and the record after it `w` `l` `t`. If any game is left out I say nothing about points.
- `kept`, `signed`: `years`, `age`. `drafted`: `round`. `injury`: `season` (or `seasonEnding`). `left`: `how`. `retired`.

## What I give (for WW, WS, WJ)

- `takesThrough(state, facts, until, team, seed)` walks the weeks in order: old takes meet the new facts first, then at most one new take. Same facts and seed, same takes, a week at a time or years at once.
- `Take.test` holds every number a sentence needs, so settling never needs an old fact. To store: the takes and `through`.
- `ownUp(take, columns)` gives the line as it was printed, when, and whether it was right. Null when it never ran: he can't own up to what nobody read.
- `onlyPrinted(state, columns)` forgets takes the column had no room for.

## Questions for J
