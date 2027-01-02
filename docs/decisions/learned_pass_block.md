# Learned pass block: blocker v rusher

One of the six learned matchups ([learned_matchups.md](learned_matchups.md)), 2027-01-02. In the lab only. Code: `src/game/learned/drills/pass_block.ts` and `src/game/learned/pass_block/`. It decides and learns as every drill does ([learned_drills.md](learned_drills.md)); this file is only what is its own.

- **The rep.** A guard or a tackle, on either side, against one rusher lined up inside him to outside him. Behind them the passer takes his drop, stands there and never throws. The goal is a time: 4, 3.5, 3, 2.5 or 2 seconds, or any.
- **The jobs.** Blocker: keep him off the passer that long. Rusher: reach the passer (a sack, or he has hold of him when the time is up). In a play with other rushers it must be this one who got him: another man's sack pays him nothing and isn't his blocker's failure.
- **EPA.** A sack is the yards and the down it costs. If the time runs out, the rep is worth what throws with a rusher that near were worth: −0.38 at 1.1 yards, −0.04 at 2.6, +0.25 at 4.1, +0.60 from 4.9 on (`THROW_EPA`). Measured on 24,000 full snaps of seven pass plays with today's AI. Not controlled for: a better line also buys more time, so some of that gap isn't the rusher's nearness.
- **What each can do.** Blocker, free: drop back, kick out, step in, get in his way, hit him. In the block: drive him, slide to a side, sit down against a bull. Rusher, free: straight, round either side, into him, dive. In the block: push, work to a side, swim, rip, spin to a side, bull. A move can be tried only when the engine would let him.
- **Hands are the engine's.** Nothing here adds odds: a move's chance is today's (`du_rush.ts`), a block goes where the two men work it ([minds.md](minds.md)).
- **A side is seen in a mirror,** so left and right are one thing to learn.
- **He sees whether the blocker is in the way** (squarely in front, or which side is open). It is worked out from where the three of them are; with it three seeds agree more closely and the 5,000-rep blocker is better.
- **It opens on 4 s,** the longest. That is where two empty minds learn soonest: trying at random, a rusher gets there in 16 of 100 reps at 4 s and in 1 at 2 s, and a man who never gets there has nothing to learn from. Two men who stand there count as "held".
- **No goal under 2 s:** an unblocked rusher gets there in 1.5 s only 23 times in 100.

## Results

Three seeds, 20,000 reps each (about 3 minutes a seed), then 300 fresh reps a cell a seed on men and seeds no training used, the five times in turn. How often the blocker held (average EPA for the offense). Read down a column for the blocker, along a row for the rusher.

Both on full assignment:

| Blocker's reps | v 0 | v 100 | v 1,000 | v 5,000 | v 20,000 |
|---|---|---|---|---|---|
| 0 | 100/100/100% (0.60) | 59/64/39% (−0.55) | 52/31/44% (−0.88) | 14/11/30% (−1.42) | 20/16/15% (−1.42) |
| 100 | 100/100/100% (0.60) | 81/69/77% (−0.06) | 55/40/59% (−0.69) | 40/24/41% (−1.05) | 41/27/39% (−1.02) |
| 1,000 | 100/100/100% (0.60) | 81/75/82% (0.01) | 61/62/59% (−0.50) | 39/38/39% (−1.00) | 41/37/44% (−0.97) |
| 5,000 | 100/100/100% (0.60) | 93/93/92% (0.34) | 87/85/77% (0.01) | 62/69/67% (−0.35) | 64/62/63% (−0.40) |
| 20,000 | 100/100/100% (0.60) | 94/94/95% (0.37) | 85/86/82% (0.04) | 77/77/74% (−0.13) | 71/74/77% (−0.16) |

Both on EPA only:

| Blocker's reps | v 0 | v 100 | v 1,000 | v 5,000 | v 20,000 |
|---|---|---|---|---|---|
| 0 | 100/100/100% (0.60) | 30/31/25% (−1.20) | 29/15/21% (−1.38) | 11/11/18% (−1.53) | 12/19/12% (−1.49) |
| 100 | 100/100/100% (0.60) | 58/73/67% (−0.30) | 43/44/43% (−0.89) | 27/30/29% (−1.21) | 25/30/20% (−1.27) |
| 1,000 | 100/100/100% (0.60) | 62/83/79% (−0.07) | 49/64/53% (−0.59) | 36/39/43% (−1.00) | 35/40/37% (−1.02) |
| 5,000 | 100/100/100% (0.60) | 87/92/90% (0.23) | 81/88/77% (0.01) | 66/71/64% (−0.33) | 59/66/61% (−0.43) |
| 20,000 | 100/100/100% (0.60) | 88/92/92% (0.26) | 83/91/84% (0.08) | 68/76/72% (−0.23) | 66/74/66% (−0.27) |

**Against today's AI** (full assignment, 300 reps a seed, 3 s to hold): how often the rusher got there, seeds 1, 2, 3.

| | v today's AI rusher | v the 20,000-rep rusher |
|---|---|---|
| Today's AI blocker | 7% | 24 / 28 / 27% |
| Blocker after 1,000 | 70 / 79 / 65% | |
| Blocker after 5,000 | 41 / 28 / 38% | |
| Blocker after 20,000 | 17 / 18 / 20% | 29 / 29 / 22% |

So the trained rusher is a good deal better than today's. The trained blocker holds that rusher about as well as today's blocker does, and holds today's rusher less well.

**In a full play** (11 on 11, six pass plays, 3rd and 10, 600 snaps a row, seed 1's minds, everyone else today's AI): sacks on 10.2% of snaps with nobody trained; 8.3% with all five linemen on 20,000 reps (24.0% on 5,000, 12.3% on 1,000); 10.2% with the whole rush on 20,000; 8.3% with both lines on it; 15.7% with the left tackle alone on it. One seed, and the sampling error is about 1.5 points, so only the big gaps mean anything. What he learned alone carries over to a whole line at 20,000 reps and not at 5,000; one trained tackle beside four of today's is worse than today's.

**Do the ratings count?** Both at 20,000 reps, full assignment, 3 s, 4,000 reps a seed: how often the rusher got there, from the lowest third of a rating to the highest.

| | Seed 1 | Seed 2 | Seed 3 |
|---|---|---|---|
| Rusher's pass rush | 26 to 38% | 22 to 36% | 18 to 31% |
| Rusher's agility | 23 to 41% | 24 to 35% | 20 to 30% |
| Rusher's strength | 28 to 36% | 27 to 31% | 21 to 28% |
| Rusher's tackling | 23 to 39% | 25 to 32% | 20 to 30% |
| Blocker's pass block | 36 to 25% | 35 to 22% | 29 to 20% |
| Blocker's agility | 40 to 25% | 33 to 24% | 29 to 21% |
| Blocker's strength | 37 to 24% | 32 to 25% | 28 to 21% |
| Blocker's weight | 32 to 29% | 31 to 25% | 29 to 21% |

Agility counts for about as much as the pass rush and pass block ratings. Speed counts for little.

**Not shown:** that a man picks the move that suits him. Strong rushers rip more than weak ones in all three seeds (49 to 71%, 64 to 72%, 68 to 71% of reps), but they don't bull more, and agile ones don't swim or spin more. The seeds also differ in which moves they use: one bulls in half its reps, the others in a tenth.

**The assignment dial changes little here,** because the job and EPA nearly agree: holding him off is what EPA wants too. Both at 20,000 reps, 500 reps a cell, the other man on full:

| How often he was held off, seeds 1 / 2 / 3 | EPA only | 25% | 50% | 75% | Full |
|---|---|---|---|---|---|
| The blocker's setting | 74/78/75% | 75/78/78% | 75/76/77% | 71/77/77% | 72/73/70% |
| The rusher's setting | 65/71/61% | 67/71/63% | 69/70/69% | 70/71/72% | 72/73/70% |

The one thing that shows: a rusher on EPA only gets there a little more than one on full.

**Are the panel's percentages true?** His best option's worth at his first look, against what happened (full assignment, seeds 1 / 2 / 3):

| Reps | Blocker thinks he holds | He did | Rusher thinks he gets there | He did |
|---|---|---|---|---|
| 100 | 9/9/13% | 85/73/75% | 13/10/20% | 15/27/25% |
| 1,000 | 112/112/110% | 52/62/61% | 62/55/71% | 48/38/39% |
| 5,000 | 68/78/84% | 65/67/67% | 49/49/46% | 35/33/33% |
| 20,000 | 81/77/78% | 72/73/70% | 43/42/44% | 28/27/30% |

Too low at 100, far too sure at 1,000, and still 4 to 15 points too high at 20,000.

## "Stay in front": J's call

One option, "stay in front", picks the side for the blocker, which is part of the choice; every other option only goes one way. Without it (three seeds, trained again from zero, 600 reps a seed, 3 s), how often the rusher got there:

| | With it, v today's rusher | Without | With it, v the 20,000-rep rusher | Without |
|---|---|---|---|---|
| 5,000 reps | 40/32/40% | 59/54/59% | 38/42/40% | 45/60/52% |
| 20,000 reps | 18/22/22% | 29/27/36% | 31/28/26% | 34/35/32% |

So he can learn it from slide in and slide out, but hasn't by 20,000 reps. The trained rusher in the last two columns learned against blockers who had the option. Recommended: keep it. Taking it out means training this drill and the men together again. (Taken out in round two by the guide's order; still J's to say, in #995.)

## Round two: the option is gone

The guide's order, 2027-01-02 07:08: every man picks his own side, so "stay in front" is out. Everything above "J's call" describes round one, with it. Trained again on three seeds, same measure:

Both on full assignment:

| Blocker's reps | v 0 | v 100 | v 1,000 | v 5,000 | v 20,000 |
|---|---|---|---|---|---|
| 0 | 100/100/100% (0.60) | 52/31/28% (−1.03) | 14/26/32% (−1.31) | 11/19/14% (−1.50) | 13/17/17% (−1.49) |
| 100 | 100/100/100% (0.60) | 70/60/77% (−0.27) | 41/53/61% (−0.68) | 33/41/42% (−1.01) | 34/35/39% (−1.07) |
| 1,000 | 100/100/100% (0.60) | 73/59/71% (−0.26) | 34/58/68% (−0.64) | 29/39/42% (−1.03) | 32/33/33% (−1.12) |
| 5,000 | 100/100/100% (0.60) | 71/73/90% (−0.05) | 68/63/80% (−0.23) | 64/60/56% (−0.50) | 56/45/50% (−0.72) |
| 20,000 | 100/100/100% (0.60) | 82/85/93% (0.16) | 78/78/91% (0.03) | 71/79/74% (−0.16) | 64/66/71% (−0.32) |

Both on EPA only:

| Blocker's reps | v 0 | v 100 | v 1,000 | v 5,000 | v 20,000 |
|---|---|---|---|---|---|
| 0 | 100/100/100% (0.60) | 63/53/47% (−0.61) | 18/16/15% (−1.51) | 9/15/11% (−1.56) | 19/13/22% (−1.47) |
| 100 | 100/100/100% (0.60) | 57/65/81% (−0.26) | 42/31/33% (−1.10) | 25/29/26% (−1.26) | 34/24/25% (−1.24) |
| 1,000 | 100/100/100% (0.60) | 79/79/94% (0.10) | 49/39/56% (−0.78) | 40/30/48% (−1.00) | 38/30/46% (−1.02) |
| 5,000 | 100/100/100% (0.60) | 80/90/89% (0.16) | 68/63/66% (−0.40) | 63/64/63% (−0.45) | 52/53/55% (−0.67) |
| 20,000 | 100/100/100% (0.60) | 84/92/97% (0.29) | 78/78/84% (−0.07) | 70/73/80% (−0.18) | 70/67/69% (−0.31) |

- **Practice still helps both men on all three seeds,** but the blocker is worse than in round one at 5,000 and 20,000 reps: against his equal at 20,000 he holds 64/66/71% (round one 71/74/77%). Against today's rusher, 3 s, he is beaten 30/26/33% (round one 17/18/20%).
- **In a full play** (600 snaps a row, seed 1, give or take about 1.5 points): sacks 12.0% with the whole line at 20,000 reps (round one 8.3%, today's line 10.2%), 16.5% with both lines on it (8.3%), 16.3% with the whole rush on it (10.2%).

## Round two, trained again with the finer choosing (the file on this branch)

Same drill, trained from zero on three seeds after the finer choosing went in. Old and new minds then met the same opponents (600 reps a cell a seed, all choosing finely, seeds 1/2/3, full assignment). How often the blocker held:

| Reps | Old blocker v the old 20,000-rep rusher | New blocker, same rusher | Old rusher v the old 20,000-rep blocker | New rusher, same blocker |
|---|---|---|---|---|
| 100 | 31/34/31% | 25/21/24% | 81/85/93% | 85/87/95% |
| 1,000 | 18/32/32% | 42/31/33% | 78/82/91% | 80/79/79% |
| 5,000 | 51/49/50% | 55/60/48% | 74/83/75% | 68/75/75% |
| 20,000 | 64/69/66% | 66/68/69% | 64/69/66% | 57/66/72% |

In the last two columns lower is better for the rusher. On average both men are a little better from 1,000 reps on and a little worse at 100; at 20,000 the gain is within the noise (about 2 points a cell). On 50% and EPA only it is the same picture.

Both on full assignment:

| Blocker's reps | v 0 | v 100 | v 1,000 | v 5,000 | v 20,000 |
|---|---|---|---|---|---|
| 0 | 100/100/100% (0.60) | 40/58/41% (−0.80) | 26/18/17% (−1.36) | 13/19/14% (−1.45) | 15/11/24% (−1.41) |
| 100 | 100/100/100% (0.60) | 52/55/66% (−0.52) | 36/30/36% (−1.11) | 30/28/32% (−1.18) | 29/19/35% (−1.23) |
| 1,000 | 100/100/100% (0.60) | 67/72/79% (−0.15) | 56/45/39% (−0.81) | 51/42/31% (−0.92) | 38/27/36% (−1.08) |
| 5,000 | 100/100/100% (0.60) | 86/87/87% (0.17) | 80/72/62% (−0.29) | 68/72/51% (−0.48) | 55/59/51% (−0.64) |
| 20,000 | 100/100/100% (0.60) | 83/87/98% (0.27) | 73/75/83% (−0.13) | 68/72/74% (−0.24) | 63/65/73% (−0.34) |

Both on EPA only:

| Blocker's reps | v 0 | v 100 | v 1,000 | v 5,000 | v 20,000 |
|---|---|---|---|---|---|
| 0 | 100/100/100% (0.60) | 73/75/54% (−0.29) | 19/18/11% (−1.49) | 10/19/12% (−1.53) | 12/12/14% (−1.57) |
| 100 | 100/100/100% (0.60) | 54/68/78% (−0.33) | 31/31/39% (−1.11) | 17/32/34% (−1.25) | 17/25/31% (−1.37) |
| 1,000 | 100/100/100% (0.60) | 86/86/86% (0.19) | 53/47/44% (−0.80) | 42/41/37% (−0.99) | 38/30/33% (−1.12) |
| 5,000 | 100/100/100% (0.60) | 84/88/89% (0.21) | 82/65/57% (−0.33) | 69/63/55% (−0.50) | 60/49/49% (−0.70) |
| 20,000 | 100/100/100% (0.60) | 90/92/96% (0.35) | 81/75/81% (−0.05) | 73/73/79% (−0.20) | 67/64/69% (−0.37) |
