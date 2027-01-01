# Lane NX's raw results (not for merging)

What docs/away/lanes/NX.md and docs/decisions/matchup_matrix.md are built on. 12-team leagues, 10 games a season.

- `leagues/seasons.jsonl`: a line a season, ten seasons, seeds 11, 12, 13 and 2027, build `bfdfd717`, both sliders at 1.0: new; new with the matrix off; new with the matrix on and its findings kept from inventors. `books_alike`: shared plays over all plays of two teams' seasons, averaged over every pair. `different_plays`: run 20 times or more.
- `same_season.jsonl`: one season of an aged classic league played from the same start in several ways (`def`: as shipped; `def_off`: offenses weigh too; `none`: neither the matrix nor weighing). `same_season_early.jsonl`: the same on earlier builds.
- `head_to_head.jsonl`: inside one season half the teams do something the others don't; the margin in games between the halves, then the halves swap.
- `scripts/`: how they were made (esbuild with `--alias:3d_engine/faces.js=vendor/3d_engine/faces.js`; the arms of `half` and `pair` are patched into the built file).
- `big/`: 32 teams, real schedule, seed 11, build `8a0030ee`: the proposed setup (matrix off, offenses acting on film) and classic, made with lane NS's `slide.ts`.
