# The writer's facts

J, 2026-12-29: "Less accounts, more depth, and stories followed over years. I care less about the players you cut and more about the ones you kept/ signed." Everything the writer says stands on a fact found here: `src/league/writer/facts.ts`, weights in `facts_config.ts`.

**Counted, never invented.** A fact is read off what the league keeps. When something can't be known (a veteran's years before the league began, a start in a season nobody recorded), the fact leaves it out or isn't made.

**When to call.** `weekFacts` after each regular-season week, with the season before and after it. `playoffFacts` for each playoff game (it needs the box score: the season doesn't keep one). `seasonFacts` once a champion is crowned. `offseasonFacts` with the world before and after the offseason. Pass the team's earlier facts as `past` every time: they answer what the league forgets after three seasons.

**A player's fact** names him first in `players` and always carries `name`, `pos`, `age`, `how` he came (`drafted`, `signed`, `traded`; `here` = not recorded, and with `joined` he was here in the league's first season), and when known `joined` (first season here), `seasons` (full seasons here before this one), `round` and `pick` (overall). `vs` is a team id, `vsName` its city then.

| Kind | When | Data besides |
| --- | --- | --- |
| `game` | week, playoffs | `vs` `us` `them` `won` `tie` `home` `ot` `w` `l` `t` (after it), `vw` `vl` `vt` (theirs before it), `division`; playoffs: `round` `rounds` `final`, records are the regular season's |
| `streak` | week | `won` `n` `over` (true: it just ended) |
| `first_place` | week | `place` `was` `took` (in the division) |
| `rematch` | week | the playoff game against them last year: `vs` `year` `round` `us` `them` |
| `playoffs` | last week | `made` `seed` `place` `w` `l` `t`; `before` (seasons the league had played), `lastPlayoffs` and `lastTitle` (the years before this one; absent: never) |
| `champion` | the final | `vs` `us` `them` `titles`; `players` are the starters |
| `season` | the final's week | `w` `l` `t` `pf` `pa` `place` `playoffs` `seed` `champion` `lostRound` `rounds`, last year's `pw` `pl` `pt`; `before` `lastPlayoffs` `lastTitle` as above; `best` / `worst` = more or fewer wins than every season before |
| `drafted` | week 0 | `origin` `starts` (first on the opening chart) `active` |
| `signed` | week 0, or the week the person did it | `apy` (thousands) `years` `starts` `rookie` `undrafted` `from` `fromName` `back` (he was here last) |
| `kept` | week 0 | signed again when his deal was up: `apy` `years` `starts`, last season's `started` of `of` games |
| `traded_for` | as `signed` | `from` `fromName` `starts` |
| `contract_year` | week 0 | a starter in the last year of his deal: `apy` |
| `tenure` | week 0 | a round number of `seasons` here: `starts` |
| `growth` | week 0 | overall `was` `now` `up` |
| `won_job`, `lost_job` | week 0 (`summer`) or the week the staff changed it | he started nowhere before, or starts nowhere now: `slot` `trial`, the other man's name in `from` / `to` (second in `players`). In season `won_job` also has `again` (he was the starter earlier this season and won it back) and `startsBefore` (his starts this season before it, standing in included) |
| `moved` | week | the staff starts him at another position's spot: `slot` `from` `trial` `started` (he was a starter already) |
| `usage` | week | a back's carries or a receiver's catches, twice or half what they were: `st` `more`, `n` in the last `games`, `nBefore` in the `before` games before them, and the yards (`yst` `yards` `yardsBefore`) |
| `passed_last` | week | his season so far passed all of last year's: `st` `n` `last` `games` `lastGames` |
| `split` | last week | a season in two halves: `w1` `l1` `t1`, then `w2` `l2` `t2`; `better` (the second) |
| `first_start` | week | first on the chart and played, never before in his career: `slot` `years` in the league, `games` before it, `vs` |
| `stand_in` | week | a backup starts for a hurt man: `slot` `for` `vs` |
| `big_game` | week, playoffs | one a man a game: the number furthest over its mark leads (`st` stat key, `n`, `bar` the mark), with all his others under their own keys (`ra` `ry` `rt` …); `rank` and `next` (the best anyone else did) in the league that week (not in the playoffs), `usual` (what he averages a game: this season, with last season's while it is young), `had` (days over that mark before, here), `best` (only when his whole career was watched), `vs`. It weighs by its place in the league that week and by how far past his usual it is, so a star's ordinary day isn't news |
| `poor_game` | week, playoffs | `st` `n` `vs` |
| `first_touchdown`, `milestone` | week | `st`, `n` (career mark; the first and every fifth weigh most), `vs`; only men whose whole career the league has |
| `check_in` | half way | a man signed or kept this year: `stayed` `apy` `years` `games` `starts`, his stats, the team's record |
| `old_team` | week | a starter's first game against a team he played for: `vs` `us` `them` |
| `injury` | week, playoffs | `what` (`torn_ACL` reads "torn ACL") `weeks` or `seasonEnding`, `vs` |
| `return` | week | out for this week's game, able to play the next: `what` `missed` (games this season) `starts` |
| `player_season` | the final's week | every man on the roster, played or not; regular season: `games` `starts` `of`, `st` `n` its main stat, `prev` last year's, `rank` in the league (top 32), his stats, `careerGames`, `deal` (first year of his contract) |
| `elsewhere` | the final's week | the year a man had after leaving: every starter who left that spring, and men in `watch`: `with` `withName` (or `none`: on no team) `games` `st` `n` `rank`, his stats |
| `retired` | week 0 | `games` and stats of his career as recorded (`all`: that is all of it), `started` last season, `titles` here |
| `left` | week 0 or the week | a starter, or a man the person or the writer follows, who is gone: `way` (`traded` `released` `expired`) `to` `toName` |

**`watch`** is the men the writer has a story or an opinion open on: pass it, and he is told when they go and how they did after.

**Starting** means first on the depth chart that week with the hurt left off, at a base spot, and on the field. The second tight end, second back and returners don't count. Career numbers are the regular season's, as the league keeps them. It keeps no games for kickers and punters, so theirs are left out.

**Weights.** A kind's `base`, times how much a reader of this team cares about the man: he starts, he was kept or signed lately, his seasons here, a late pick who starts, the person follows him, his position. Men let go sit at the bottom.

**Trying it.** `sims/writer_trace.ts` plays a league for years and keeps what the facts read (about five minutes a season); `sims/writer_facts.ts` turns that into facts, as JSON or a list to read (`--rows`).
