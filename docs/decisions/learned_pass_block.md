# Learned pass block: blocker v rusher

One of the six learned matchups ([learned_matchups.md](learned_matchups.md)), 2027-01-02. In the lab only. Code: `src/game/learned/drills/pass_block.ts` and `src/game/learned/pass_block/`. It decides and learns as every drill does ([learned_drills.md](learned_drills.md)); this file is only what is its own.

- **The rep.** A guard or a tackle, on either side, against one rusher lined up inside him to outside him. Behind them the passer takes his drop, stands there and never throws. The goal is a time: 4, 3.5, 3, 2.5 or 2 seconds, or any.
- **The jobs.** Blocker: keep him off the passer that long. Rusher: reach the passer (a sack, or he has hold of him when the time is up).
- **EPA.** A sack is the yards and the down it costs. If the time runs out, the rep is worth what throws with a rusher that near were worth: −0.38 at 1.1 yards, −0.04 at 2.6, +0.25 at 4.1, +0.60 from 4.9 on (`THROW_EPA`). Measured on 24,000 full snaps of seven pass plays with today's AI. Not controlled for: a better line also buys more time, so some of that gap isn't the rusher's nearness.
- **What each can do.** Blocker, free: drop back, kick out, step in, get in his way, hit him. In the block: drive him, stay in front, slide to a side, sit down against a bull. Rusher, free: straight, round either side, into him, launch. In the block: push, work to a side, swim, rip, spin to a side, bull. A move can be tried only when the engine would let him.
- **Hands are the engine's.** Nothing here adds odds: a move's chance is today's (`du_rush.ts`), a block goes where the two men work it ([minds.md](minds.md)).
- **A side is seen in a mirror,** so left and right are one thing to learn.
- **No goal under 2 s:** an unblocked rusher gets there in 1.5 s only 23 times in 100.

## Results

Three seeds, 20,000 reps each (about 3 minutes a seed), then 300 fresh reps a cell a seed on men and seeds no training used, the five times in turn. How often the blocker held (average EPA for the offense). Read down a column for the blocker, along a row for the rusher.

Both on full assignment:

| Blocker's reps | v 0 | v 100 | v 1,000 | v 5,000 | v 20,000 |
|---|---|---|---|---|---|
| 0 | 100/100/100% (0.60) | 80/36/81% (−0.48) | 38/56/53% (−0.88) | 23/60/31% (−1.09) | 17/40/18% (−1.31) |
| 100 | 100/100/100% (0.60) | 85/76/73% (−0.15) | 52/76/58% (−0.55) | 39/62/38% (−0.89) | 25/43/32% (−1.14) |
| 1,000 | 100/100/100% (0.60) | 89/55/77% (−0.26) | 60/66/57% (−0.58) | 49/48/42% (−0.91) | 38/38/42% (−1.02) |
| 5,000 | 100/100/100% (0.60) | 89/78/88% (0.03) | 72/84/69% (−0.27) | 56/70/47% (−0.65) | 49/56/41% (−0.81) |
| 20,000 | 100/100/100% (0.60) | 92/83/93% (0.16) | 78/85/81% (−0.08) | 71/75/72% (−0.28) | 60/70/69% (−0.42) |

Both on EPA only:

| Blocker's reps | v 0 | v 100 | v 1,000 | v 5,000 | v 20,000 |
|---|---|---|---|---|---|
| 0 | 100/100/100% (0.60) | 55/43/74% (−0.66) | 32/41/25% (−1.22) | 25/51/26% (−1.16) | 19/15/21% (−1.47) |
| 100 | 100/100/100% (0.60) | 65/72/79% (−0.28) | 41/62/56% (−0.78) | 40/51/43% (−0.94) | 29/38/30% (−1.18) |
| 1,000 | 100/100/100% (0.60) | 85/75/91% (0.01) | 59/62/67% (−0.52) | 60/56/48% (−0.75) | 45/31/41% (−1.05) |
| 5,000 | 100/100/100% (0.60) | 78/87/91% (0.09) | 71/84/73% (−0.23) | 63/78/64% (−0.39) | 53/63/50% (−0.70) |
| 20,000 | 100/100/100% (0.60) | 90/88/94% (0.20) | 85/82/76% (−0.11) | 75/80/70% (−0.23) | 66/66/60% (−0.45) |

**Do the ratings count?** Both at 20,000 reps, full assignment, 3 s, 4,000 reps a seed: how often the rusher got there, from the lowest third of a rating to the highest (seeds 1, 2, 3).

| | Seed 1 | Seed 2 | Seed 3 |
|---|---|---|---|
| Rusher's pass rush | 34 to 45% | 28 to 38% | 30 to 40% |
| Rusher's agility | 28 to 51% | 27 to 40% | 31 to 40% |
| Rusher's strength | 35 to 45% | 28 to 39% | 33 to 37% |
| Blocker's pass block | 44 to 34% | 37 to 29% | 39 to 31% |
| Blocker's agility | 49 to 31% | 40 to 27% | 44 to 28% |
| Blocker's weight | 43 to 34% | 32 to 32% | 38 to 31% |

Agility counts for at least as much as the pass rush and pass block ratings. Speed counts for little.

**Not shown:** that a man picks the move that suits him. Strong rushers bull no more than weak ones in two seeds of three, and agile ones don't swim more in any consistent way. How close his beliefs (the panel's percentages) are to what happens was not measured here. The shares between EPA only and full (25, 50, 75%) were trained but have no table.
