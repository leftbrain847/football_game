# Run blocker v defender, learned

One of the six matchups of the rebuild ([learned_matchups.md](learned_matchups.md)). Code: `src/game/learned/drills/run_block.ts` (who, where, pay, words) and `run_block_mind.ts` (what each man sees and can do). In the lab only until J turns it on. Both men decide and learn exactly as in Learned Oklahoma.

## The rep
- One blocker, one defender, and a back who takes the ball and runs at a gap, then straight up. The back isn't learning and makes no moves, so what he gains is what the block gave him.
- **Jobs:** the blocker opens the gap, the defender gets to the ball. Both are judged by one thing: did the back reach the line to gain.
- The blocker knows the gap (0.8 to 6 yards to either side, near ones more often). The defender is never told. The blocker has his back to the runner, so he doesn't see him until they are level.
- The defender lines up over the blocker or to a side, on the line half the time, else 2 or 4 yards off it. Ratings 15 to 95 and bodies, each drawn on its own. Either man may have a lineman's feet or an end's or a linebacker's, and sees how fast both can run.
- The gap rides in `Situation.ask` and the line-up in `look`, so a rep replays from its seed. In a full play `ask` is the play's own gap.

## What he can do
- **Blocker:** stand · go at him · meet him where he is going · gap side of him · far side of him · run upfield · and in a block: drive him back, away from the gap or across it, or let go.
- **Defender:** stand · go for the ball · cut it off · slide toward it · round the blocker on either side · back off · dive · and in a block: push him back, work toward the ball or away from it, or shed to either side.

## Measured (2027-01-02, trained 20,000 reps, seeds 1 / 2 / 3, full assignment, 300 fresh reps a cell a seed)

How often the back made it, goals 1, 4, 10, 15 and 20 yards in turn. Rows are the blocker's practice, columns the defender's.

| | v empty | v 100 | v 1,000 | v 5,000 | v 20,000 |
|---|---|---|---|---|---|
| Empty | 71/71/71% | 47/50/38% | 19/39/22% | 28/23/17% | 16/24/17% |
| 100 | 89/84/93% | 71/67/69% | 57/44/55% | 51/43/53% | 51/36/48% |
| 1,000 | 85/91/89% | 69/73/72% | 57/55/61% | 57/45/62% | 47/43/52% |
| 5,000 | 95/93/94% | 79/83/77% | 64/71/66% | 61/61/69% | 55/58/58% |
| 20,000 | 97/95/94% | 81/82/76% | 69/73/66% | 69/68/70% | 58/66/60% |

- **Practice pays, for both.** Down a column the blocker gets better, along a row the defender does. An empty man against an empty man is 71%: two men who stand are mostly not in the back's way.
- **Who wins:** at a 4-yard goal (1,200 reps a seed) the back made it 48/57/47% of the time in the third of reps where the blocker's run blocking trailed the defender's block shedding most, and 65/64/67% in the third where it led most. Strength (55/57/50% to 64/69/66%) and weight (54/61/50% to 61/67/63%) go the same way. Nobody told either man that.
- **The seeds agree on results, and less on style:** every blocker's favorite is getting to the gap side of his man, about 30% of his looks. After that they differ, and so do the defenders. Don't read one seed's habits as "the" way to do it.
- **On EPA only** the pattern is the same.

## In a real run
Tested with only the two lines and the back, 150 snaps a cell, gains capped at 25 yards. The back is today's AI. The minds are the drill's, never trained on a whole line. Average yards, seeds 1 / 2 / 3:

| | Inside run | Outside toss |
|---|---|---|
| Today's AI on both lines | 19.5 | 21.9 |
| Empty blockers v today's AI | -0.8 (every seed) | 0.8 (every seed) |
| **Trained blockers** v today's AI | 8.8 / 6.0 / 6.0 | 11.1 / 12.9 / 7.8 |
| Today's AI blockers v empty front | 23.4 (every seed) | 24.7 (every seed) |
| Today's AI blockers v **trained front** | 16.8 / 16.9 / 16.1 | 16.9 / 19.4 / 17.1 |
| Trained v trained | 7.6 / 12.7 / 6.7 | 14.0 / 16.3 / 7.1 |

So the drill carries over for both men, and a drill-taught line is still well short of today's AI, which blocks as a unit. The yards are high because there are no linebackers.

## Not in it
Two blockers on one man, a blocker with nobody to block, blocking on the move from a pull, a back who reacts to the block.
