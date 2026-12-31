# Learning tests, 2026-12-31 (not for merging)

What the numbers in the "How the league learns" plan came from. Nothing here is in the game.

- `league_10_seasons.ts`: a 12-team league, 10 games a season; `node <bundle> <seed> <years> <out folder>`.
- `replay_speed.ts`: 12 logged games replayed; time a snap, and how much reusing the same luck helps.
- `branch_throws.js`: logged passes rewound to the throw and sent to every receiver. Its totals are NOT valid (see the next one).
- `throw_aim_check.js`: why: the `throw` input aims by the person's-throw path, about 2.4 yards from the engine's own aim.
- `top.py`, `form.py`, `pk.py`: read the season files (paths point at /tmp).
- `results/`: seasons 1 and 10 and the log of each run. `deep_*` = the game as it is, `pers_*` = the prototype in this branch
  (defenses read the men on the field, behind `globalThis.__PERS`). Seeds 2027 and 11, one run each.

The two `.js` files are cut from a bundle: they need the imports `replay_speed.ts` has, plus `createPlay` and `step` from the engine.
Bundle with esbuild and `--alias:3d_engine/faces.js=<repo>/vendor/3d_engine/faces.js`.
