# Lane PB's half of NM's item 2 (branch only, never for main)

Old and new staffs in one league, sides swapped. NM's script (`scratch/nm` on branch `nm-scoring_climb`), on commit `a91a087c`,
seeds 14 to 17, five seasons each. `jobs.txt` is what was played, `results/` a line a season. The bars are NM's, in `docs/away/lanes/NM.md`.
This machine replayed NM's `mix_a` 2027 season 1 on `51f4eca8` and got every number the same.

## Second set: `bfdfd717`, written down before any of it was played (2027-01-01, 01:05 ET)

The same eight leagues (`mix_a` and `mix_b`, seeds 14 to 17, five seasons) on `bfdfd717`, new as shipped only. #866 (defenses act on what they know) and #867 (the matrix tried as plays are really run) are in it.
Read twice, each with NM's bar: at least 1.5 points a game and more than twice the standard error over the leagues, else "no clear difference".
1. All five seasons, as before.
2. Seasons 4 and 5 alone, chosen now because new fell behind there on `a91a087c`.
Shown beside points: new plays' share of snaps and how many different new plays each half's books hold. Also each seed's pair against the same pair on `a91a087c`.
Script: NM's, with `bundle_bfdfd717.mjs` for its `bundle.mjs` (#866 changed a line it edits; the edit is the same). Checked first: with nobody on new, the mixed league is the classic one to the last number over two seasons (seed 14).

## Third set: Coaches 2.0, written down before any of it was played (2027-01-01, 02:00 ET)

The same eight leagues on `bfdfd717` with new's half at Coaches 2.0 (every league game like their own, about what classic sees), everything else the same: arms `mix_c2_a` and `mix_c2_b`, added to NM's `climb.ts`.
The guide's rule: if the gap to classic is smaller at 2.0 than at 1.0 by more than twice the error, seeing less film is why new trails. If not, the fault is elsewhere.
How I work it out: for each seed, the pair's margin at 2.0 less the same pair's at 1.0; the error is the standard error of those changes over the seeds (my four, then eight with NM's). The first reading is all five seasons. Seasons 4 and 5 alone is the second.
Shown beside it: each half's points scored and allowed, new plays' share, and the different new plays in each half's books.

## Fourth set: Coaches 1.5, written down before any of it was played (2027-01-01, 02:55 ET)

The same eight leagues on `bfdfd717`, seeds 14 to 17, new's half at Coaches 1.5: arms `mix_c15_a` and `mix_c15_b`.
The guide's question: does 1.5 already give most of what 2.0 does, at least half the move, by more than twice the error?
How I work it out, all five seasons: each pair's margin at 1.5 less the same pair's at 1.0. On these four seeds 2.0 moved the pairs +3.1, so half is 1.55.
"Yes" needs both: the average move is at least 1.55, and it is more than twice its standard error over the four pairs. Seasons 4 and 5 are the second reading (half of +4.7 is 2.35).
Four pairs only, so a "no" may just be too few.

## 32-team leagues, written down before any of it was played (2027-01-01, 04:45 ET)

The guide's 03:55 order: NS's script (`scratch/ns` on branch `ns-slider_values`) on `bfdfd717`, 32 teams, six seasons, seed 14, Coaches 1.0 and 2.0, Players 1.0.
The guide's rule, over every lane's seeds (NF owns the table): 2.0 or 1.5 is better for 32 teams if seasons 4 to 6 score at least 5 points a game less than at 1.0, by more than twice the error, with no fewer different plays. One seed alone decides nothing.
