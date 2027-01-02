# Receiver v defender at the ball (learned drill, lane R5)

2027-01-02. The fifth of the six matchups in [learned_matchups.md](learned_matchups.md), built on [learned_drills.md](learned_drills.md). In the lab only (`LEARNED.lab`, off in the game). Trained minds: `src/game/learned/trained/at_the_ball.json` (66 KB). Code: `src/game/learned/at_ball/`, `src/game/learned/drills/at_the_ball.ts`.

## The rep
- A passer, one receiver, one corner, the 16-yard lane. For a second or two nobody decides anything: the receiver runs to a mark, his man runs near him, the ball goes up. **From the moment it is in the air both minds decide**, ten times a second.
- It comes down near the line to gain (4 yards short to 5 past it), anywhere across the lane. Ball speed, how far the receiver is from it and where his man is are each drawn on their own, so some are easy and some can't be reached.
- It ends at the catch, the miss or the pick, as the other throwing drills do. Running with it is carrier v tackler, another matchup. (Until 2027-01-02 07:00 they played on with six options of their own, which a full play never used.)

## What they can do
Receiver: stand, run to it, arrive with it, come back to it, get past it, go into his man, go up for it, two hands, catch on the run. Defender: stand, run to it, arrive with it, cut in front, stay behind, play the man, go for the pick, knock it away. Each is a place to go or a thing his body already does, on the engine's own odds. A pick or a swat is open within 4 yards of the spot and only once a throw, so when to go is his to learn.

## What they see
Where it comes down and when (both know at once: no misreading the throw yet), where both are from there and how they move, whether each can make it, the sideline, down and distance, what a catch, a miss or a pick here is worth, both men's ratings (the receiver's route running too: it sharpens his cuts) and bodies, his own assignment share.

## What pays
Job: the receiver caught it, or it came down and he didn't. EPA: 0 yards for a miss, the ball going over where it was picked, and the spot of a catch. Yards after it are not in the drill's EPA.

## Results
Seeds 1 / 2 / 3, 300 fresh reps a cell a seed, goals 1, 4, 10, 15 and 20 in turn. How often it was caught, and the average EPA. Rows: the receiver's practice reps. Columns: the defender's.

**Both on full assignment**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 6/6/6% (-1.06) | 4/5/3% (-1.31) | 3/3/3% (-1.36) | 5/2/3% (-1.40) | 3/2/2% (-1.66) |
| 100 | 57/45/44% (-0.02) | 50/40/28% (-0.35) | 42/25/31% (-0.54) | 44/30/27% (-0.56) | 30/17/16% (-0.91) |
| 1000 | 61/55/63% (0.23) | 50/46/43% (-0.19) | 40/29/41% (-0.46) | 45/29/38% (-0.47) | 30/19/25% (-0.75) |
| 5000 | 66/63/60% (0.29) | 54/48/41% (-0.15) | 45/34/43% (-0.38) | 43/34/39% (-0.46) | 29/20/21% (-0.80) |
| 20000 | 65/65/65% (0.34) | 53/52/43% (-0.12) | 42/34/44% (-0.39) | 47/33/38% (-0.45) | 33/24/25% (-0.70) |

**Both on EPA only**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 6/6/6% (-1.06) | 5/4/4% (-1.33) | 3/1/3% (-1.48) | 4/2/3% (-1.48) | 2/1/1% (-1.80) |
| 100 | 41/50/53% (-0.05) | 38/45/29% (-0.43) | 30/30/32% (-0.61) | 38/33/27% (-0.57) | 20/21/15% (-0.99) |
| 1000 | 56/51/61% (0.16) | 43/38/38% (-0.39) | 30/32/41% (-0.48) | 37/28/34% (-0.59) | 21/18/24% (-0.95) |
| 5000 | 59/63/65% (0.28) | 50/50/41% (-0.20) | 35/36/39% (-0.45) | 40/35/39% (-0.47) | 26/21/20% (-0.88) |
| 20000 | 63/61/61% (0.28) | 53/48/41% (-0.17) | 37/33/42% (-0.43) | 44/35/40% (-0.39) | 28/23/29% (-0.77) |

- Read down a column for the receiver, along a row for the defender. Each gets better with practice against nearly every opponent. Some neighbouring stages swap by a few points, and the 1,000 and 5,000 stages of the defender are close.
- At equal practice the defender wins the race: 39% caught at 100 reps each, 27% at 20,000.
- **The three seeds agree on direction, not on size:** cells differ by up to 22 points. Seed 1 ships.
- Full assignment and EPA only come out alike here: a catch is most of what the snap is worth.

## Does it hold in a real pass play?
Mostly yes. Today's AI plays the six core passes at 7 on 7, zone and man; only while the ball is up do the man it is for and the man matched with him use these minds, on full assignment. The same 480 snaps and throws in every row (`tools/learned/at_ball_in_play.ts`). Caught, seeds 1 / 2 / 3; today's AI against itself: 60%.

| Practice reps | Learned receiver v today's AI | Today's AI v learned defender | Both learned |
|---|---|---|---|
| 0 | 19% | 69% | 24% |
| 100 | 65 / 57 / 56% | 61 / 59 / 60% | 63 / 51 / 56% |
| 1,000 | 65 / 62 / 65% | 56 / 55 / 63% | 55 / 54 / 65% |
| 5,000 | 65 / 63 / 59% | 57 / 55 / 58% | 62 / 59 / 54% |
| 20,000 | 65 / 63 / 63% | 53 / 54 / 53% | 56 / 55 / 55% |

- At 20,000 reps both beat today's AI on all three seeds: the receiver catches more, the defender gives up fewer.
- A cell moves about 2 points by luck of the draw, so neighbouring stages are not clearly apart here.
- Not checked: everyone on a mind at once (lane RT's runs).

## Not in it
Other defenders near the ball, a receiver looking back late, pushing off, a flag for getting there early, tipped balls beyond the engine's own.
