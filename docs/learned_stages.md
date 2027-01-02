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
- **Who ships with it: the blockers, from 1,000 reps on.** Everyone else in the play test has his drill's mind: practicing together did not make him better, or (the back) not in a way worth having.
- **Why not the back:** the points below are mostly his, and he got them by leaving the play. With only the lines on the field nobody is out wide, so he ran round everyone: at 20,000 reps he crossed the line 9.7 yards right of the ball on the inside run (drill mind 2.2, today's AI 1.4; lane RP, 150 snaps). The table counted points and couldn't show it. With the blockers alone the runs are about what the drills give. The cure being tried: his job counts only through the gap he was given, and more of the practice has a defense outside.

EPA a snap for the offense on runs with only the lines, 500 fresh snaps a number. "Drills": blockers and back with their drills alone; "together": **both** after practicing together, seeds 1 / 2. Only the blockers ship (seed 1), so these are not the numbers of what ships.

| Reps, setting | v today's AI: drills | together | v the 5,000-rep drill defenders: drills | together |
|---|---|---|---|---|
| 1,000, full | -0.19 | 0.33 / 0.17 | -0.16 | 0.81 / -0.28 |
| 1,000, EPA only | 0.08 | 0.95 / 0.80 | -0.54 | 0.46 / -0.21 |
| 5,000, full | -0.34 | 0.22 / -0.48 | -0.22 | 0.93 / -0.13 |
| 5,000, EPA only | 0.86 | 2.10 / 1.29 | -0.25 | 2.25 / 0.26 |
| 20,000, full | -0.35 | 0.12 / not run | -0.24 | 1.39 / not run |
| 20,000, EPA only | 0.95 | 0.77 / not run | 0.17 | 2.56 / not run |

**Seed 2 gains less than seed 1** and loses a little in two of its eight cells. Passes and all 22 came out within about 0.15 either way (seed 1, 150 snaps), so nothing is gained there. At 100 reps practicing together was worse (-0.72 v 0.12, 200 snaps), so those men keep their drill minds. Run defenders got worse, so they keep theirs too. Today's AI is still far better on offense (about 4 on these runs).

- **Train:** bundle as above with `train_plays.ts`; `train 1000 1` (reps, seed; saves every 250 snaps), `table 1 2`, `write 1 run_block.back,tackle.back 1000`. `bench_plays.ts` measures one set of minds against fixed opponents; `look_plays.ts` prints what they do on each play. Train again when a drill's file changes.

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
