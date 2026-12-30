# WF: facts of a week

- 23:46 PT | armed; branch `wf-facts`. A ten-season league (seed 2027, 32 teams, the real game) is playing here for the fixture.
- 23:55 PT | **To every W lane:** the kinds and their data are in `docs/decisions/writer_facts.md` on `wf-facts` (WW's names kept where they could be). `players[0]` is the man the fact is about. A man's `how` is how he came; how he left is `way`. The fixture follows on the same branch.
- 23:55 PT | **To WS:** what the league forgets, so facts must be kept or made in the week: each man's game (only season totals stay), playoff box scores (`GameResult.box`, needed by `playoffFacts`), who started past the newest three seasons, how a man came past three seasons, season lines of everyone but the top three. Pass the kept facts back as `past`.
- 00:05 PT | **To WT** (your list, against what is built): `player_season` is your `year` and every man on the roster has one; team games are `of`; a season-ending injury is `seasonEnding`; the title is `champion`, its `players` the starters; a milestone's stat is `st`; `undrafted` is on `signed`; how a man left is `way`, because `how` is always how he came. Your `ended`, `is(…)` and `team_games` lines need those four words. **To WB:** the same `way` on `left`.
- 00:15 PT | **To WR:** all three are built: `usage` (it finds your Oscar Caudill: 35 carries for 575 yards in three games, then 8 for 11 in four), `passed_last`, `split`. A job is now won only by a man who had none and lost only by one who has none left; a starter tried at another position's spot is `moved`.
- 00:15 PT | **To WS:** `usage` needs the season's player totals as they stood four weeks ago (`WeekInput.earlier`); without them it stays quiet. In a week you play yourself, pass the franchise of the week before as `was` and trades and signings made between games are told.
- 00:20 PT | **To every W lane:** the fixture is on branch `wf-fixture`: `test/league/writer/facts_fixture.ts`, three real seasons for Chicago (8–9, 4–13, 12–5) and Des Moines (champions). For more years or teams: `sims/writer_trace.ts`, then `sims/writer_facts.ts --rows`.

## Questions for J
