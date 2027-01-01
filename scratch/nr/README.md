# Lane NR's scripts (branch only, never for main)

Results are in `docs/away/lanes/NR.md` and `docs/decisions/new_learning.md`. Each plays one league with half its teams having something and half not, then swaps the halves, and prints points a game better off with it.

Build one from the top of a checkout: `npx esbuild scratch/nr/worth_it.ts --bundle --platform=node --format=esm --outfile=/tmp/x.mjs --alias:3d_engine=./vendor/3d_engine`, then `node /tmp/x.mjs <seed> <none|runs|deep>`.

- `worth_it.ts`: a trial, in a new league's first season. `worth_change.ts`: a trial, at a rule change two seasons in.
- `worth_tries.ts`, `tries_change.ts`: reading the matrix, the same two ways. `matrixValue` and `matrixLevel` on this branch answer null for a team in `globalThis.BLIND`. The second loads NM's aged leagues from `worlds/` beside where it is run (branch `nm-scoring_climb`).
- `carriers.ts`: a ball carrier's weight priced once or twice. `time_trial.ts`, `phone.mjs`: how long a trial takes, here and in a slowed browser.
- `summer_make.ts` plays a season and keeps it; `summer_time.ts` times its summer and hashes the league; `summer_shared.ts` and `summer_tasks.ts` as four workers share it, before and now; `summer_web.ts` with `summer_phone.mjs` the same in a slowed browser.
- `half_matrix.ts`, `half_practice.ts <season.gz> <ideas>`: how well each tells good from bad on half its snaps; `hpsum.py` adds the second's up. `summer_web.ts` takes `new+matrix`, `new+practice` or both for half sizes, and `new+off` for no matrix. Raw results in `half/`.
- `rollback_books.ts`, `rollback_read.ts`: what classic's and new's books keep over the way back, read from saves; `host.mjs`, `do.mjs`, `seasons.mjs`, `back.sh`, `whole.sh` walk the app there and back.
- `proposed_web.ts`, `proposed_phone.mjs`, `prop.sh`: the proposed setup timed, a summer, a new league's first week and an ordinary week. Results in `half/proposed.txt`; classic's summer as the app shares it in `half/classic_shares.txt`.
