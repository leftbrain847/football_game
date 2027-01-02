# Receiver v defender at the ball (learned drill, lane R5)

2027-01-02. The fifth of the six matchups in [learned_matchups.md](learned_matchups.md), built on [learned_drills.md](learned_drills.md). In the lab only (`LEARNED.lab`, off in the game). Code: `src/game/learned/at_ball/`, `src/game/learned/drills/at_the_ball.ts`.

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
The trained file follows with lane RT's file format; the drill plays and learns from empty without it.

Seeds 1 / 2 / 3, 300 fresh reps a cell a seed, goals 1, 4, 10, 15 and 20 in turn. How often it was caught, and the average EPA. Rows: the receiver's practice reps. Columns: the defender's.

**Both on full assignment**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 9/9/9% (-0.93) | 7/7/3% (-1.19) | 5/6/5% (-1.34) | 5/6/6% (-1.19) | 2/1/2% (-1.55) |
| 100 | 43/62/56% (0.60) | 35/49/32% (-0.04) | 38/47/38% (-0.09) | 34/47/37% (0.00) | 17/28/25% (-0.60) |
| 1000 | 56/66/61% (0.78) | 51/52/37% (0.14) | 46/50/41% (0.09) | 40/47/43% (0.13) | 23/27/22% (-0.60) |
| 5000 | 64/65/67% (1.17) | 50/57/38% (0.30) | 48/49/43% (0.17) | 38/50/46% (0.20) | 24/33/26% (-0.45) |
| 20000 | 64/68/70% (1.07) | 58/60/42% (0.50) | 51/52/47% (0.32) | 50/52/48% (0.35) | 29/34/26% (-0.39) |

**Both on EPA only**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 9/9/9% (-0.93) | 8/7/3% (-1.19) | 5/5/5% (-1.33) | 2/3/4% (-1.42) | 2/1/1% (-1.62) |
| 100 | 50/59/53% (0.72) | 43/50/28% (0.11) | 32/41/34% (-0.14) | 25/36/25% (-0.39) | 18/23/18% (-0.77) |
| 1000 | 65/65/60% (1.13) | 56/55/30% (0.37) | 43/46/42% (0.17) | 31/41/28% (-0.21) | 22/22/20% (-0.67) |
| 5000 | 67/68/66% (1.27) | 60/54/35% (0.46) | 41/46/43% (0.19) | 32/43/30% (-0.11) | 21/22/23% (-0.65) |
| 20000 | 66/64/67% (1.22) | 59/54/39% (0.51) | 48/47/46% (0.37) | 36/39/37% (0.01) | 27/23/24% (-0.54) |


- Each man gets better with every stage against every opponent, near enough: read down for the receiver, across for the defender. At equal practice the defender wins the race: 39% caught at 100 reps each, 30% at 20,000.
- **A defender paid only in EPA stops more catches than one told only to stop them** at 5,000 reps (32 to 43% caught v 38 to 50%), and no fewer at 20,000. Being paid 0 or 1 teaches slower than being paid in points that run from −5 to 5.

## Not in it
Other defenders near the ball, a receiver looking back late, pushing off, a flag for getting there early, tipped balls beyond the engine's own.
