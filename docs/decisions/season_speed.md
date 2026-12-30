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

**After** (#559, #566, #574; the old and the new code run in turn on the same machine, 2026-12-29, 1:10 to 1:45 AM PT). Every hash is the one above.

| Season | Total before | Total after | 285 games before | 285 games after |
| --- | --- | --- | --- | --- |
| Standard, a league's first | 385 | 329 | 334 | 281 |
| First under a house rule | 442 | 348 | 335 | 255 |
| The season after the standard one | 356 | 300 | 332 | 277 |

**In headless Chrome** with the app's own worker, plays store and saves, a standard first season: 333 s before, 257 s after, the same league. The page's own work in it: 28 s before, 7 s after (the practice games were on it). A first season under the house rule, with #582 in: 384 s before, 312 s after, the same league; the page's own work 63 s before, 8 s after.

**At a phone's speed** (Chrome slowed 4x, 390 px wide, one thread; a season is not run whole this way, these are its parts): a game 4.1 to 4.2 s before, 3.4 s after; the 24 practice games 77 to 88 s before, 71 s after, and now in the workers.

**What was done**
- The 24 practice games of a first season go to the sim's workers (#559), for your own game opened first too (#575).
- Calling a play (#566): where each defensive call would line up is read without building a play; the league's settings are laid once a game; film a staff reads on every snap is worked out once a game.
- The engine (#574): work no defender used is not done.
- The teams' practice of a rule or physics change goes to the workers too (#582).

**Started early** (2026-12-30). A new league's 24 practice games start in the workers as the franchise opens, while the player reads the Team page; his first game, or a sim, takes them over wherever they are (`learnAhead`, `src/client/league/learn.ts`). In headless Chrome with one worker, a player who looks around for 20 s waits 15 s for his first game where he waited 37. Never on the page's own thread: with no workers nothing starts early. What it learned counts only for the very file it started from: after a trade, a depth chart change or a rule change the practice is played again, so a file's season never depends on what was open before it. It stops when the franchise is left or the page is put away (battery; it starts again the next time the franchise is opened), and one whose workers have gone quiet for 30 s is given up on.
**On the one-page build too** (2026-12-30). The live page and the snapshots are one file, so until now they had no workers: the league sim ran on the page's own thread, and a new franchise's first game waited on 24 practice games with the page frozen 1 to 2 seconds at a time. The page now carries the sim worker's code and starts it from a blob (`src/client/league/sim_worker_url.inline.ts`), loading nothing. Headless Chrome, two threads (so one worker): the same 37 s wait, but 24 freezes of 1.1 to 2.9 s became none over 0.4 s. More cores mean more workers and a shorter wait; not measured here. It costs 0.8 MB in the page (0.3 MB sent) and about 0.1 s of opening at a sixth of this machine's speed. Where a host refuses blob workers the sim runs on the page as before (checked with a policy that blocks them). The hosted app is unchanged.

**What is left.** With workers, the games are nearly all of it, and a game's time is spread thin: no function has more than 6%. Tried without gain (under 1%): one shape for the play's state, fewer object copies in the trenches, typed arrays in the body step, written-out sine and arctangent. The next big step would be an engine that changes its state in place, a rewrite.

**Not measured.** More than one worker: this machine has two threads of one core, so two workers were no faster than one here. A real phone.

The app uses one worker fewer than the device's cores, four at most (`POOL.max`).
