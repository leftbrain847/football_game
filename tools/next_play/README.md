# Next gameplay: tools for the build of everything

Only on `in-all_features` (lane IN), which is never merged. Run from the repo root.

- `gather.sh [branch ...]`: lane branches in, one at a time; a conflict or a failing typecheck or test is undone and named.
- `node tools/next_play/fuzz.mjs --n 400 --base <a checkout of main>`: the engine alone. Everything off plays `main`'s snaps tick for tick; each ready feature alone and all together hold up (no exception, no NaN, every play ends, the same snap twice is the same). A line names the seed.
- `build.sh <dir>` then `node play.mjs --root <dir> --out <dir> --modes quick,defense,oklahoma,franchise,learn --plays 8 --off tk,bc`: the real page headless at 390x844 and 844x390, with frames and `report.json`.
