# league

Read this before working in this area; update it in every PR that changes the area's code (CI checks). Keep it short: this is the handoff to the next session, not a log. History goes in `docs/decisions/`.

## Owns
- A staff before a game is `staffBefore` (`adapt/learn.ts`), for both systems: never `readyFor(withSeasonFilm(...))` by hand. With the new system on, each team's own film is `Tape.own` (`learning/film.ts`, 2026-12-31); a new line on the tape that staffs learn calls from goes through `filmed` in `match.ts`, and a test holds the two equal.
- Two ways of learning (`src/league/learning/`, off: `classic`; 2026-12-31, [decision](../decisions/new_learning.md)): read "How it is built" there before touching `learn.ts`, `staff.ts`, `season.ts`, `world.ts` or `match.ts`. Whoever reads the league's staffs, plays or mixes for the calls asks `adaptInUse(world)` (a franchise file: `adaptNow(state)`, `saved.ts`), not `world.adapt` (classic's alone). A change a person makes to a team's book goes in both memories (`inBothMemories`). A page that tells the league's story (the almanac, Trends, play of the week) asks `adaptTold(state)` (2027-01-01): `adaptNow` with the plays only the other memory knows, each as gone, or the seasons before a switch lose their plays' names.
- Go back in time says when a picked season changed while it was played (`weeksDiffer`, `store/timeline.ts`, 2027-01-01): a new file plays its weeks again from the season's start, without the change.
