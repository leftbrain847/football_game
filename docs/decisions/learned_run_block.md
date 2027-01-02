# Run blocker v defender, learned

One of the six matchups of the rebuild ([learned_matchups.md](learned_matchups.md)). Code: `src/game/learned/drills/run_block.ts` (who, where, pay, words) and `run_block_mind.ts` (what each man sees and can do). In the lab only until J turns it on. Both men decide and learn exactly as in Learned Oklahoma.

## The rep
- One blocker, one defender, and a back who takes the ball and runs at a gap, then straight up. The back isn't learning and makes no moves, so what he gains is what the block gave him.
- **Jobs:** the blocker opens the gap, the defender gets to the ball. Both are judged by one thing: did the back reach the line to gain.
- The blocker knows the gap (0.8 to 6 yards to either side, near ones more often). The defender is never told. Both see the man with the ball, as the pass blocker and his rusher do (round two; before it the blocker didn't until the back was level with him).
- The defender lines up over the blocker or to a side, on the line half the time, else 2 or 4 yards off it. Ratings 15 to 95 and bodies, each drawn on its own. Either man may have a lineman's feet or an end's or a linebacker's, and sees how fast both can run.
- The gap rides in `Situation.ask` and the line-up in `look`, so a rep replays from its seed. In a full play `ask` is the play's own gap.

## What he can do
- **Blocker:** stand · go at him · meet him where he is going · gap side of him · far side of him · run upfield · and in a block: drive him back, away from the gap or across it, or let go.
- **Defender:** stand · go for the ball · cut it off · slide toward it · round the blocker on either side · back off · dive · and in a block: push him back, work toward the ball or away from it, or shed to either side.

## Measured (2027-01-02, trained 20,000 reps, seeds 1 / 2 / 3, full assignment, 300 fresh reps a cell a seed)

How often the back made it, goals 1, 4, 10, 15 and 20 yards in turn. Rows are the blocker's practice, columns the defender's.

| | v empty | v 100 | v 1,000 | v 5,000 | v 20,000 |
|---|---|---|---|---|---|
| Empty | 71/71/71% | 38/47/31% | 38/26/29% | 19/53/26% | 15/18/15% |
| 100 | 82/79/88% | 60/64/75% | 53/45/65% | 33/55/60% | 39/33/51% |
| 1,000 | 93/92/90% | 70/76/77% | 64/60/68% | 41/64/61% | 44/47/52% |
| 5,000 | 96/93/92% | 77/79/82% | 77/68/70% | 59/63/64% | 55/56/51% |
| 20,000 | 96/96/96% | 78/82/84% | 80/69/74% | 59/63/66% | 54/59/59% |

- **Practice pays, for both.** Down a column the blocker gets better, along a row the defender does. An empty man against an empty man is 71%: two men who stand are mostly not in the back's way.
- **Who wins** (measured on round one's minds): at a 4-yard goal (1,200 reps a seed) the back made it 48/57/47% of the time in the third of reps where the blocker's run blocking trailed the defender's block shedding most, and 65/64/67% in the third where it led most. Strength (55/57/50% to 64/69/66%) and weight (54/61/50% to 61/67/63%) go the same way. Nobody told either man that.
- **The seeds agree on results, and less on style** (round one)**:** every blocker's favorite is getting to the gap side of his man, about 30% of his looks. After that they differ, and so do the defenders. Don't read one seed's habits as "the" way to do it.
- **On EPA only** the pattern is the same.

## In a real run
Tested with only the two lines and the back, 120 snaps a cell a seed, gains capped at 25 yards, the back today's AI. Drill minds, never trained on a whole line. Average yards, seeds 1 / 2 / 3 (and their average); round one's average beside it:

| Reps | Blockers v today's AI, inside | round one | Blockers v today's AI, toss | round one |
|---|---|---|---|---|
| 100 | 6.7/4.4/7.2 (6.1) | 8.0 | 11.4/8.9/13.1 (11.1) | 9.0 |
| 1,000 | 6.3/5.5/5.8 (5.9) | 8.4 | 7.8/6.7/11.9 (8.8) | 10.1 |
| 5,000 | 9.6/8.9/4.8 (7.8) | 6.8 | 8.6/14.3/11.1 (11.3) | 11.4 |
| 20,000 | 7.8/8.0/7.2 (7.7) | 6.7 | 14.3/12.7/14.2 (13.7) | 10.2 |

Empty blockers gain -0.8 and 0.8; today's AI gains about 19.5 and 21.9. So the drill carries over, seeing the runner helps the most-practiced blocker (most on the toss), and he is still well short of today's AI. The gaps between neighbouring rows are about as big as the seeds' own spread.

**Tried and dropped:** a back who waits up to 0.6 s, as behind a handoff. 7.2 inside and 12.2 on the toss at 20,000 reps, no better.

## Not in it
Two blockers on one man, a blocker with nobody to block, blocking on the move from a pull, a back who reacts to the block.
