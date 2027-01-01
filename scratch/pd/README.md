# Lane PD: new learning with and without defenses that evolve (branch only, never for main)

The guide's order of 2026-12-31, 21:35 ET. Scripts are NM's (`nm-scoring_climb`), unchanged but for this folder's name.

- **Build:** `8896ec1e` for every league here. Honest practice (#846) is not in it.
- **Leagues:** 12 teams, 10 games each plus playoffs, 10 seasons, full-length quarters. Seeds 11 and 12 first, then 13 and 2027. Each seed twice: `new`, and `new_evolve` (the same with `defenses` on). Nothing else differs.

## The bar, written before any league was played

- **Judged by** points a game (both teams) over seasons 8 to 10, `new` less `new_evolve`, same seed. Points a drive and the climb from seasons 1 and 2 are shown beside it.
- **It helps** if the average over the four is at least 5 points a game lower with it, and more than twice its standard error.
- **It hurts** the same the other way. Anything between is "not shown", which is not "no effect".
- **How sure four can be:** not very. NX saw one league in four go 18 points the other way on a like test, so a miss here says little. Two leagues are a hint and nothing more.
- If four are in and it is not shown, the tighter test follows: one more season of an aged league, played with and without it.

`RUNS=<folder> bash scratch/pd/run.sh` plays `jobs.txt`, two at a time, and picks up where it stopped.

## The tighter test, written before it was played (00:10 ET)

Two leagues in, both with evolving defenses score about 10 points a game more by seasons 8 to 10. Whole leagues drift apart for many reasons, so this asks the narrower question: in a league that has had them for ten seasons, are the defenses on the field better than the coordinator's own calls?

- `aged.ts`: season 11 of each `new_evolve` league, three ways (`as_is`, `no_book`, `starting`), the same men, books and schedule, three draws of the game seeds each. 60 games a playing.
- **The defenses in the book earn their snaps** if `as_is` allows fewer points a game than `no_book`, averaged by league, by more than twice the standard error over the four leagues. **They cost points** the same the other way. Between: not shown.
- `starting` beside them says whether it is the new defenses or the starting set.
- Not answered by it: what the offenses learned over ten years against these defenses.
