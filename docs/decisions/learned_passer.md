# Passer v distance and pressure (learned drill)

2027-01-02, away run, lane R4. One of the six matchups in [learned_matchups.md](learned_matchups.md); off in the live game (`learned.lab`). Code: `src/game/learned/drills/passer.ts` (who, where, what it pays), `passer_mind.ts` (what each man sees and can do).

- **The goals:** the passer completes it to his man at or past the line to gain (1, 4, 10, 15 or 20 yards); the rusher stops the completion. Sacking him is one way, hurrying him another.
- **Why not "get to him first", as the run's queue put it:** paid only for a sack, a rusher learns nothing from his first reps, because the passer is throwing at random and nobody is ever sacked (the test that every drill learns from 40 reps failed on it). Both ways were trained (seed 1, 20,000 reps, 400 fresh reps) and ended about as good as each other. Stopping the completion is also how the tackler and the man at the ball are paid: one of the two does his job on every rep.
- **What the passer can do:** hold it, slide either way, step up, back up, lob it, throw with touch, fire it, throw it away. The three throws differ only in speed (55%, 75% and 100% of his arm) and in the engine's touch or bullet. Every throw is led to where his man's route takes him, as any person's throw is.
- **What the rusher can do:** stand, go straight at him, cut him off, keep to his own side, come round the far side, dive.
- **Where the pressure comes from:** the rusher is held up at the line for a time nobody is told (up to 35% of the clock; in 1 rep of 4, the whole rep, which is how 7 on 7 looks). The passer also has a clock he can see, 1.75 to 5.5 seconds, longer for longer throws.
- **Not learning here:** the receiver runs one of five routes that break just past the line, and the man on him plays today's man coverage. That matchup is its own drill. The lineman who held the rusher stands aside.
- **When it ends:** a catch (running after it is another matchup), an incompletion, a pick, a sack, or out of time, which counts as a sack where he stands.
- **What he sees:** the rusher, his own feet, the clock, his man and his route, where a ball thrown now would meet him, and who is nearest to that spot. The rusher is not shown the receiver, the man on him or the clock.
- **In a play with more receivers** he looks at each man in turn with the same mind and takes the best option of all (`lookAround`).

## Results (2027-01-02, seeds 1 / 2 / 3, seed 1 ships)

How often the passer completed it past the line, and the average EPA. Rows are the passer's practice reps, columns the rusher's. Read down a column.

**Both on full assignment**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 0/0/0% (-1.71) | 0/0/0% (-1.71) | 0/0/0% (-1.71) | 0/0/0% (-1.71) | 0/0/0% (-1.71) |
| 100 | 38/24/33% (-0.31) | 34/23/34% (-0.35) | 32/23/31% (-0.41) | 36/22/30% (-0.38) | 32/24/30% (-0.41) |
| 1000 | 41/43/42% (0.09) | 34/39/37% (-0.10) | 34/38/40% (-0.08) | 34/37/37% (-0.13) | 34/37/37% (-0.13) |
| 5000 | 51/46/53% (0.40) | 47/45/44% (0.21) | 47/42/46% (0.19) | 45/39/45% (0.12) | 45/40/44% (0.12) |
| 20000 | 67/58/61% (0.76) | 61/58/58% (0.64) | 57/54/58% (0.58) | 59/55/56% (0.56) | 57/54/58% (0.58) |

**Both on EPA only**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 0/0/0% (-1.71) | 0/0/0% (-1.71) | 0/0/0% (-1.71) | 0/0/0% (-1.71) | 0/0/0% (-1.71) |
| 100 | 47/22/28% (-0.30) | 43/23/26% (-0.37) | 43/24/25% (-0.37) | 43/23/25% (-0.37) | 37/22/24% (-0.44) |
| 1000 | 40/47/39% (0.12) | 31/44/35% (-0.06) | 33/45/36% (-0.04) | 33/44/35% (-0.06) | 31/44/35% (-0.08) |
| 5000 | 47/45/37% (0.17) | 40/43/36% (0.07) | 42/43/36% (0.10) | 40/44/36% (0.08) | 40/45/35% (0.07) |
| 20000 | 60/62/63% (0.84) | 55/61/62% (0.75) | 56/58/60% (0.69) | 56/58/59% (0.70) | 56/58/62% (0.71) |

300 fresh reps a cell a seed; goals in turn: 1, 4, 10, 15, 20.

- The passer completes more at 20,000 reps than at 5,000, and more at 5,000 than at 100, on all three seeds and against every rusher. 1,000 to 5,000 on EPA only is flat for seeds 2 and 3.
- **The rusher learns less.** Against the 20,000-rep passer he takes about 6 completions in 100 away and sacks him on 4 to 6% of reps (seeds 1 and 2, 400 reps each), about what running straight at him does. Against a passer who never throws he gets there half the time; running straight at him every time gets there 65%.
- **The passer's number** means little early and is close by 5,000 reps: over three seeds he says 48 / 45 / 48% when he lets it go and completes 47 / 46 / 48%. At 20,000 he is a little too sure (69 / 51 / 60% said, 57 / 52 / 55% done).
- **In a play,** alone on his drill mind (seed 1, 20,000 reps, EPA only) with everyone else on today's AI: +0.30 EPA a snap at 7 on 7 against +0.51 for today's AI passer, and +0.21 against -0.09 at 11 on 11 with a real rush (192 and 144 snaps, good to about 0.15). He throws sooner and is sacked less. Every drill route goes past the line to gain and half the routes in a play don't, which costs him at 7 on 7; training the men together is meant to fix that.
