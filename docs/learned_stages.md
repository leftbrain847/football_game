# Trained minds: the file and the trainer

For the lanes that build a drill. How to add a drill: [decisions/learned_drills.md](decisions/learned_drills.md). Code: `src/game/learned/training.ts`, `tools/learned/train_stages.ts`.

- **One training run covers every goal and every assignment setting.** The goal and his share are both things he sees. `lessonAt` gives each rep its goal and both men's settings: every goal with every pair, over and over; from rep 5,000 every other rep is any situation. "Off" isn't trained: it pays nothing, so he stands.
- **He doesn't forget.** In the long training a quarter of the reps are against the other man as he was at an earlier stage (the empty one too) and only one learns; the learning rate falls evenly from 0.001 to 0.0002. Without the first, the 20,000-rep back was worse than the 5,000-rep one (seeds 1 and 2); smaller steps alone didn't fix it. Practice on the phone uses neither.
- **The file:** `src/game/learned/trained/<drill id>.json`. Both men at 100, 1,000, 5,000 and 20,000 reps, one byte a weight, about 57 KB for Oklahoma. Nothing for 0: an empty mind is made, never loaded. Point the drill at it: `trained: () => import('../trained/<drill id>.json')`.
- **Change what a man sees, or his options or their order, and you must train again.** A test fails until you do. Settle both before the long run.

## Training yours
1. Bundle (from the repo's root):
   `npx esbuild tools/learned/train_stages.ts --bundle --platform=node --format=esm --outfile=dist/train_stages.mjs --alias:3d_engine=./vendor/3d_engine`
2. One seed a core: `node dist/train_stages.mjs train <drill id> 1`, then 2 and 3. It saves every 500 reps and carries on if stopped.
3. `node dist/train_stages.mjs table <drill id> 1 2 3`: every stage against every stage, the empty man included, with the minds as they ship. Put it under "Results" in your PR. Read down a column, not along the diagonal: when both men learn, a flat diagonal is not "nothing learned".
4. `node dist/train_stages.mjs write <drill id> 1`, and commit the file with the drill.

## The men together on the core plays
`src/game/learned/full/practice.ts` (what is practiced), `team.ts` (every learned man of a snap), `tools/learned/train_plays.ts`.

- **They start from their drills.** The men with N reps of their drills then practice N snaps together, for N = 100, 1,000, 5,000 and 20,000. Everyone in the same matchup shares one mind, as in the drills.
- **What is practiced:** the six passes, the inside run and the toss, zone and man in turn. Passes three times in four without the lines, once with all 22; runs with the lines, the lines and linebackers, and once in four all 22. Each man draws his own assignment setting, his own ratings and body.
- **How** (`PRACTICE`): one man in four tries things on a snap and the rest play what they think best; one drill rep beside every snap, the six drills in turn; a fifth of the drills' learning step. With everyone trying things, as in a drill, nobody learned his part: passes at 5,000 reps fell to -0.65 EPA a snap against today's AI, with drills alone at 0.06 (seed 1, 150 snaps, measured with the finer choosing that waits for J).
- **The back's job in a called run is the gap the play gives him:** it counts only if he crosses the line within 3.5 yards of it (`GAP_YDS`). On EPA only he is free to go elsewhere. Without this he scored by leaving the play: with only the lines on the field nobody is out wide, and at 20,000 reps he crossed 9.7 yards right of the ball on the inside run (his drill mind 2.2; lane RP). For the same reason runs are practiced with only the lines one time in four.
- **Who ships with it: the back, from 1,000 reps on.** Everyone else in the play test has his drill's mind. The practiced blockers, receivers, passer and defenders were tried and played no better or worse.

**Round two against what is on main** (2027-01-02, seed 1, 240 fresh snaps a number, EPA a snap for the offense). The learned offense v today's AI (higher is better) and today's AI v the learned defense (lower is better), main → round two:

| | Reps | Learned offense, full | EPA only | Learned defense, full | EPA only |
|---|---|---|---|---|---|
| Passes, 7 on 7 | 100 | -1.00 → -0.88 | -0.48 → -0.60 | 1.77 → 1.36 | 1.95 → 1.20 |
| Passes, 7 on 7 | 1,000 | -0.49 → -0.28 | -0.48 → -0.90 | 1.35 → 1.90 | 1.33 → 1.63 |
| Passes, 7 on 7 | 5,000 | -0.25 → -0.45 | -0.27 → -0.09 | 1.47 → 1.36 | 1.29 → 1.27 |
| Passes, 7 on 7 | 20,000 | 0.20 → 0.31 | 0.12 → 0.23 | 1.36 → 0.77 | 0.66 → 0.91 |
| Runs, only the lines | 100 | 0.31 → -0.40 | 0.70 → 0.62 | 3.90 → 3.81 | 3.63 → 4.06 |
| Runs, only the lines | 1,000 | 0.20 → 1.09 | -0.21 → 0.51 | 3.46 → 3.91 | 3.20 → 3.57 |
| Runs, only the lines | 5,000 | -0.14 → 0.25 | 0.76 → 2.05 | 3.22 → 2.64 | 2.10 → 2.48 |
| Runs, only the lines | 20,000 | -0.42 → 1.02 | -0.06 → 3.27 | 2.92 → 2.53 | 2.51 → 2.57 |
| All 22 | 100 | -1.05 → -1.21 | -0.82 → -1.02 | 1.09 → 0.78 | 0.62 → 0.63 |
| All 22 | 1,000 | -1.19 → -0.87 | -1.03 → -1.16 | 0.73 → 0.87 | 0.49 → 0.85 |
| All 22 | 5,000 | -0.48 → -0.68 | -0.50 → -0.62 | 0.21 → 0.62 | 0.14 → 0.21 |
| All 22 | 20,000 | -0.37 → -0.45 | -0.52 → -0.40 | 0.23 → -0.05 | 0.05 → 0.28 |

Today's AI on both sides: passes 0.63, runs with only the lines about 4.6, all 22 about 0.

Is it the play that was called? 3rd and 4, zone, lines only, everyone learned, 150 snaps: how often he made it, and where he crossed (yards right of the ball; today's AI: inside 79% at 1.6, toss 83% at 5.4; the play's own gaps are at 1.6 and 11).

| Reps | Inside, full: main | round two | Inside, EPA only: main | round two | Toss, full: main | round two | Toss, EPA only: main | round two |
|---|---|---|---|---|---|---|---|---|
| 1,000 | 25% at 1.2 | 27% at 4.7 | 16% at 1.3 | 29% at 4.8 | 33% at 5.3 | 73% at 12.9 | 23% at 2.0 | 43% at 10.8 |
| 5,000 | 34% at 1.7 | **11%** at 2.2 | 18% at 1.0 | 29% at 2.5 | 34% at 4.6 | 36% at 9.8 | 19% at 3.1 | 62% at 9.3 |
| 20,000 | 23% at 3.0 | 47% at **7.0** | 9% at 1.1 | 25% at 2.5 | 31% at 4.2 | 72% at 12.7 | 3% at 3.9 | 73% at 13.6 |

**With all 22 on the field the same runs don't work, in either round.** Full / EPA only, made it:

| Reps | Inside: main | round two | Toss: main | round two | today's AI, inside and toss |
|---|---|---|---|---|---|
| 1,000 | 1 / 4% | 6 / 7% | 1 / 2% | 22 / 8% | 59%, 68% |
| 5,000 | 5 / 4% | 2 / 3% | 5 / 5% | 5 / 9% | |
| 20,000 | 7 / 2% | 3 / 2% | 7 / 1% | 8 / 17% | |

A gap under about 0.3 in the first table is within the luck of 240 snaps.

- **Clearly better:** runs with only the lines from 1,000 reps on, above all the toss. The offense is better in 13 of 24 cells, and runs are where the gaps are large.
- **Not better:** passes (5 of 8 cells up, all by less than the luck), all 22 (learned runs there still gain nothing), and the defense (better in 10 of 24 cells, worse in 14).
- **Worse:** runs at 100 reps on full assignment (0.31 → -0.40), and the 5,000-rep back on an inside run on full assignment (makes it 11%, main 34%). At 20,000 on full he makes it more often but still drifts wide of the inside gap.
- **Pass blockers are worse.** Without "stay in front" today's rusher beats the 20,000-rep blocker 30/26/33% of the time, was 17/18/20% (three seeds), and with the whole line on it sacks in a full play are 12.0%, was 8.3% (seed 1, 600 snaps). Trained again with the finer choosing they gained nothing clear at 20,000 (docs/decisions/learned_pass_block.md).
- **Still wrong:** the back bounces the inside run outside at 1,000 and 20,000 reps even though only his gap pays him on full: at 20,000 he made the yards on 75 of 150 inside runs and was paid for his job on 5; on the toss 107 and 72 (the review's count). Zone defense at 5,000 reps gives up 28 yards a snap (main 20) and looks like zone only at 20,000 (lane RP, 150 snaps).
- **Seed 2:** at 5,000, inside 27% and 43%, toss 37% and 73% (full, EPA only); at 20,000, inside 37% and 33%, toss 72% and 85%. It agrees with seed 1 at 20,000. Seed 2 at 1,000 and seed 3: not run with the gap rule.

- **Train:** bundle as above with `train_plays.ts`; `train 1000 1` (reps, seed; saves every 250 snaps), `table 1 2`, `write 1 tackle.back 1000`. `bench_plays.ts` measures one set of minds against fixed opponents; `look_plays.ts` prints what they do on each play; `judge_plays.ts` makes the first table, `crosses.ts` the second. Points alone don't pass a mind: look at where it goes too. Train again when a drill's file changes.

## Carrier v tackler: how trained he is (2027-01-02)

How often the back reached the line, seeds 1/2/3, and the average EPA; 300 fresh reps a cell a seed, goals 1, 4, 10, 15 and 20 in turn, both men on the same setting. Rows: the back's practice reps; columns: the tackler's. Seed 1 ships.

**Both on full assignment**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 0/0/0% (-1.71) | 0/0/0% (-1.74) | 0/0/0% (-1.74) | 0/0/0% (-1.72) | 0/0/0% (-1.75) |
| 100 | 70/48/65% (1.16) | 27/25/47% (0.04) | 28/28/40% (0.00) | 21/22/35% (-0.17) | 22/24/31% (-0.21) |
| 1000 | 73/52/84% (1.47) | 23/14/56% (-0.02) | 26/15/32% (-0.31) | 23/13/29% (-0.38) | 21/10/25% (-0.54) |
| 5000 | 83/81/96% (2.14) | 29/33/66% (0.45) | 32/35/31% (0.04) | 27/28/30% (-0.06) | 27/28/22% (-0.20) |
| 20000 | 91/84/89% (2.15) | 35/25/64% (0.39) | 32/30/41% (0.11) | 29/28/36% (0.02) | 27/22/31% (-0.17) |

**Both on EPA only**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 0/0/0% (-1.71) | 0/0/0% (-1.73) | 0/0/0% (-1.74) | 0/0/0% (-1.75) | 0/0/0% (-1.76) |
| 100 | 74/49/72% (1.32) | 26/32/59% (0.36) | 27/32/31% (-0.00) | 22/27/29% (-0.12) | 24/24/26% (-0.18) |
| 1000 | 52/72/84% (1.61) | 24/33/61% (0.36) | 23/28/34% (-0.11) | 24/24/28% (-0.21) | 17/23/25% (-0.36) |
| 5000 | 67/92/92% (2.23) | 39/41/61% (0.77) | 36/38/40% (0.36) | 33/30/30% (0.06) | 35/25/29% (-0.02) |
| 20000 | 93/98/98% (2.70) | 46/48/75% (1.10) | 46/44/51% (0.73) | 39/34/48% (0.45) | 41/36/43% (0.41) |

On EPA only, from 1,000 reps on each stage beats the one before it, for both men; 100 and 1,000 are close. On full assignment the back's 5,000 and 20,000 are about level. Not checked: whether his choices fit his body (big backs trucking), and more than three seeds.
