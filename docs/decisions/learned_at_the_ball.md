# Receiver v defender at the ball (learned drill, lane R5)

2027-01-02. The fifth of the six matchups in [learned_matchups.md](learned_matchups.md), built on [learned_drills.md](learned_drills.md). In the lab only (`LEARNED.lab`, off in the game). Trained minds: `src/game/learned/trained/at_the_ball.json` (69 KB). Code: `src/game/learned/at_ball/`, `src/game/learned/drills/at_the_ball.ts`.

## The rep
- A passer, one receiver, one corner, the 16-yard lane. For a second or two nobody decides anything: the receiver runs to a mark, his man runs near him, the ball goes up. **From the moment it is in the air both minds decide**, ten times a second.
- It comes down near the line to gain (4 yards short to 5 past it), anywhere across the lane. Ball speed, how far the receiver is from it and where his man is are each drawn on their own, so some are easy and some can't be reached.
- After a catch they play on to the whistle with their own few options (run upfield, away, across; attack, cut off, dive). No running moves: that is carrier v tackler.

## What they can do
Receiver: stand, run to it, arrive with it, come back to it, get past it, go into his man, go up for it, two hands, catch on the run. Defender: stand, run to it, arrive with it, cut in front, stay behind, play the man, go for the pick, knock it away. Each is a place to go or a thing his body already does, on the engine's own odds. A pick or a swat is open within 4 yards of the spot and only once a throw, so when to go is his to learn.

## What they see
Where it comes down and when (both know at once: no misreading the throw yet), where both are from there and how they move, whether each can make it, the sideline, down and distance, what a catch, a miss or a pick here is worth, both men's ratings and bodies, his own assignment share.

## What pays
Job: the receiver caught it, or it came down and he didn't. EPA: 0 yards for a miss, the ball going over where it was picked, and where the catcher was brought down.

## Results
Seeds 1 / 2 / 3, 300 fresh reps a cell a seed, goals 1, 4, 10, 15 and 20 in turn. How often it was caught, and the average EPA. Rows: the receiver's practice reps. Columns: the defender's.

**Both on full assignment**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 9/9/9% (-0.93) | 7/8/3% (-1.11) | 5/2/6% (-1.24) | 6/3/4% (-1.36) | 2/2/2% (-1.55) |
| 100 | 57/65/55% (0.72) | 49/47/37% (0.13) | 36/38/39% (-0.19) | 40/33/30% (-0.36) | 24/20/21% (-0.73) |
| 1000 | 64/60/59% (0.82) | 53/49/33% (0.10) | 41/37/37% (-0.19) | 47/28/25% (-0.31) | 27/22/18% (-0.66) |
| 5000 | 66/66/67% (1.19) | 57/52/41% (0.34) | 48/39/45% (0.08) | 51/31/33% (-0.10) | 32/24/22% (-0.54) |
| 20000 | 70/71/68% (1.27) | 58/57/41% (0.36) | 46/44/47% (0.08) | 51/35/36% (-0.06) | 30/26/26% (-0.48) |

**Both on EPA only**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 9/9/9% (-0.93) | 7/8/4% (-1.06) | 3/4/6% (-1.30) | 4/3/3% (-1.40) | 3/2/2% (-1.50) |
| 100 | 60/63/55% (0.73) | 51/49/40% (0.25) | 34/46/44% (-0.10) | 38/31/28% (-0.37) | 26/21/22% (-0.60) |
| 1000 | 66/60/58% (0.99) | 59/51/37% (0.36) | 44/46/40% (0.01) | 44/31/23% (-0.33) | 31/22/20% (-0.55) |
| 5000 | 63/60/68% (1.13) | 57/52/49% (0.49) | 40/47/52% (0.18) | 41/32/34% (-0.26) | 31/24/27% (-0.51) |
| 20000 | 65/65/67% (1.28) | 58/55/52% (0.58) | 41/52/54% (0.30) | 42/35/33% (-0.17) | 32/22/28% (-0.45) |

- Read down a column for the receiver, along a row for the defender. Each gets better with practice against nearly every opponent. Some neighbouring stages swap by a few points, and the 1,000 and 5,000 stages of the defender are close.
- At equal practice the defender wins the race: 44% caught at 100 reps each, 27% at 20,000.
- **The three seeds agree on direction, not on size:** cells differ by up to 22 points. Seed 1 ships.
- Full assignment and EPA only come out alike here: a catch is most of what the snap is worth. An earlier run looked as if full assignment taught the defender less; this one, the same learner after the engine's plain dive came in, doesn't show it, so that was noise.

## Does it hold in a real pass play?
Mostly yes. Today's AI plays the six core passes at 7 on 7, zone and man; only while the ball is up do the man it is for and the man matched with him use these minds, on full assignment. The same 480 snaps and throws in every row (`tools/learned/at_ball_in_play.ts`). Caught, seeds 1 / 2 / 3; today's AI against itself: 60%.

| Practice reps | Learned receiver v today's AI | Today's AI v learned defender | Both learned |
|---|---|---|---|
| 0 | 19% | 69% | 24% |
| 100 | 60 / 60 / 58% | 56 / 57 / 52% | 55 / 54 / 47% |
| 1,000 | 65 / 59 / 61% | 56 / 63 / 58% | 60 / 62 / 54% |
| 5,000 | 67 / 62 / 64% | 58 / 54 / 59% | 56 / 52 / 62% |
| 20,000 | 65 / 64 / 67% | 55 / 54 / 61% | 58 / 58 / 60% |

- At 20,000 reps the receiver catches more than today's AI on all three seeds. The defender gives up fewer on two and about the same on the third.
- A cell moves about 2 points by luck of the draw, so neighbouring stages are not clearly apart here. All 22 (203 throws, seed 1) looks the same: receiver 70% v the AI's 65%, defender 58%.
- The table above was trained and measured just before a driven receiver got the sharper cut of a drawn route (#973). On today's engine the same minds (seed 1) catch 69% v an empty defender and 33% v a 20,000-rep one; this section is on today's engine. His own route running shapes that cut and he doesn't see it yet.
- Not checked: everyone on a mind at once (lane RT's runs), and who gets the yards after the catch.

## Not in it
Other defenders near the ball, a receiver looking back late, pushing off, a flag for getting there early, tipped balls beyond the engine's own.
