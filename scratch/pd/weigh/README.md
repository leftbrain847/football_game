# Defenses acting harder on what they know, on and off (the guide's order of 00:55 ET, January 1)

- **Build:** `bfdfd717` for every league here, never in a table with `8896ec1e`'s.
- **Leagues:** as before (12 teams, 10 games each plus playoffs, 10 seasons), seeds 21 to 24, each twice: `new` as shipped (`weigh` on) and `new_no_weigh`. Evolving defenses off in both.

## The bar, written before any league was played

- **Judged by** points a game over seasons 8 to 10, `new_no_weigh` less `new`, same seed.
- **It helps** if the average over the four is at least 5 points a game lower with `weigh`, and more than twice its standard error. **It hurts** the same the other way. Between: not shown.
- **And not by making offenses poorer:** if new plays' share of late snaps is more than 10 points lower with it, or books hold a quarter fewer different plays, that is said beside the result and the gain doesn't count as a clean one.
- Shown beside it: the climb, points a drive, yards a snap, top play's share.
- How sure: four whole leagues have missed real differences tonight. NX's paired test (3.3 ± 0.7 fewer points in one season) is the sharper one; this asks whether it lasts once offenses answer.

`RUNS=<folder> bash scratch/pd/weigh/run.sh` from any checkout; `BUILD` is the checkout of the build.
