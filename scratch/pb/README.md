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
