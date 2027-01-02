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
| Empty | 71/71/71% | 30/24/43% | 64/30/40% | 38/37/35% | 34/31/42% |
| 100 | 91/89/94% | 60/59/74% | 75/60/73% | 47/55/62% | 46/53/52% |
| 1,000 | 93/88/93% | 66/73/78% | 79/64/71% | 57/63/68% | 55/57/53% |
| 5,000 | 89/88/90% | 73/71/73% | 82/63/71% | 61/60/63% | 61/55/51% |
| 20,000 | 93/94/96% | 74/74/81% | 84/68/73% | 64/62/69% | 62/61/60% |

- **Who wins:** at a 4-yard goal the back made it 49 to 52% of the time in the third of reps where the blocker's run blocking trailed the defender's block shedding most, and 64 to 68% in the third where it led most, on every seed (1,200 reps each). Weight goes the same way, less (52 to 56% v 61 to 64%). Nobody told either man that.
- **The seeds agree on results, not on style:** each blocker settled on a different favorite (gap side, or meeting him where he is going). Don't read one seed's habits as "the" way to block.
- **On EPA only** the pattern is the same.

## In a real run
Tested with only the two lines and the back, 150 snaps a cell, gains capped at 25 yards. The back is today's AI. The minds are the drill's, never trained on a whole line. Average yards, seeds 1 / 2 / 3:

| | Inside run | Outside toss |
|---|---|---|
| Today's AI on both lines | 19.5 | 21.9 |
| Empty blockers v today's AI | -0.8 / -0.8 / -0.8 | 0.8 / 0.8 / 0.8 |
| **Trained blockers** v today's AI | 5.9 / 8.6 / 3.4 | 14.7 / 8.0 / 13.3 |
| Today's AI blockers v empty front | 23.4 / 23.4 / 23.4 | 24.7 / 24.7 / 24.7 |
| Today's AI blockers v **trained front** | 14.8 / 18.0 / 15.2 | 18.5 / 17.7 / 20.3 |

So the drill carries over for both men, and a drill-taught line is still well short of today's AI, which blocks as a unit. The yards are high because there are no linebackers.

## Not in it
Two blockers on one man, a blocker with nobody to block, blocking on the move from a pull, a back who reacts to the block.
