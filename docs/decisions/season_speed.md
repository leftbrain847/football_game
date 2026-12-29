# How long a season takes

J, 2026-12-28 (away run, lane SP): seasons run faster, and every result stays bit for bit the same.

**How it is timed.** `sims/time_season.ts` plays a 32-team season (seed 2027, 285 games) on one thread with the steps the app takes: learn the rules if due, every game, the weekly fold, the offseason. It ends with a hash of the whole saved franchise: speed work must not move it. `sims/time.ts` runs it in node:

```
npx esbuild sims/time.ts --bundle --platform=node --format=esm --outdir=dist/sims --alias:3d_engine=./vendor/3d_engine
node dist/sims/time.js --which standard --save std1.json
node dist/sims/time.js --which house
node dist/sims/time.js --which later --from std1.json
```

**Before** (main at 1c688aa5, node, seconds, a shared 2-core machine: two runs of the same thing can differ by 15%):

| Season | Total | Practice games | House rules practice | 285 games | Weekly fold | Offseason | Hash |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Standard, a league's first | 480 | 33 | 0 | 418 | 4 | 26 | `3187504543d155e0` |
| First under a house rule (3 points for a hurdle that beats a tackler) | 459 | 34 | 56 | 333 | 3 | 32 | `1c6b7d9f0e1a2ddd` |
| The season after the standard one | 381 | 0 | 0 | 356 | 3 | 22 | `d5cc5064605956d3` |

The app deals the games to up to four workers. Practice games and the house rules practice were not dealt out: they ran on the page.
