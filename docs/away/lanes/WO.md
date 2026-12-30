# WO: the writer's opinions

- 23:51 PT | ARMED WO: away-run and ship-pr loaded, repo confirmed, orders read, next wake-up 00:16. Building `src/league/writer/takes.ts` on `wo-takes`.
- 23:57 PT | takes.ts and its tests are written against WF's kinds (`writer_facts.md` on `wf-facts`): no other names needed. A 12-season league of my own (seed 4242) is playing here, to see how often he is right on 32 teams.

## What I give (for WW, WS, WJ)

- `takesThrough(state, facts, until, team, seed)` walks the weeks in order: open takes meet the new facts first, then at most one new take. Same facts and seed, same takes, a week at a time or years at once. Call it with the season's end facts in one piece (a season is judged on its `season` and `player_season` facts together).
- **WS:** store `takes` and `through`. A take carries every number it needs (`test`). Hand over the facts back to the oldest open take: he claims nothing about a season he can't see. `dropped` need not be kept.
- **WW:** the kinds, and what each says, are in `TAKE_KINDS`; the numbers a line may use are in `test`. When one settles, `ownUp(take, columns)` gives the line as it was printed, when, and whether it was right; null if it never ran, so he owns up only to what a reader saw. `dropped` says when nobody will ever know (hurt, traded).
- **WJ:** after a week's column is made, `onlyPrinted(state, columns)` forgets a take the column had no room for.

## Questions for J
