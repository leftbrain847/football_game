# Receiver v coverage, learned

The third of the six matchups ([learned_matchups.md](learned_matchups.md)), in the lab list behind `learned.lab` (off). Code: `src/game/learned/drills/coverage.ts` (the drill), `coverage_rep.ts` (the rep), `coverage_mind.ts` (what each man sees and can do). 2027-01-02, lane R3; the choices below are Claude's, J can change any.

## How it works
- **The job.** The receiver: be open at this spot by this time. The cover man: don't let him be. The spots and times are the kind the six core passes ask for: shallow cross, stick, out, slant, curl, deep cross, go. "Any" draws a spot up to 30 yards deep. The cover man lines up 1 to 13 yards off and up to 4 to a side; one receiver in five on a short route is a back, so the drill covers the looks a play gives.
- **The cover man is never told the spot or the time.** He sees his man, the field and the clock, and the ball once it is thrown.
- **The passer isn't learning.** He puts the ball on the spot at its time, whoever is there. So the rep is about being open, not about the throw (that is the passer's matchup) and not about the fight for the ball (the at-the-ball matchup). It ends when the ball gets there.
- **The pay is the chance of the catch** at that moment, by the engine's own catch odds: the receiver is paid that chance, the cover man the rest. On EPA, the same odds times what a catch there, a miss and a pick are worth. Yards after the catch aren't counted.
- **"Open" in the words and the count** is a chance of 75% or more. It pays nothing by itself.
- **Each man can** stand or run at a place: the receiver at his spot, or off that line by a set angle toward or away from his man; the cover man at his man, ahead of him, deep, under, inside, outside, back, or (once thrown) at the ball. An empty mind stands.
- **A person** steers. The ring on the field is the receiver's spot and closes as the ball comes due; playing the cover man you don't get it.

## Round two: an area to guard (branch `rt-round_two`, held for J)

- On half the reps the cover man's job is **an area**, 8 yards round a middle he sees, instead of his man. He is paid for no catch there. He can go to its middle, like any other option.
- On half of those, his man is going somewhere else, and a **second receiver** comes to the area for the ball. So following his man out of the area costs him. The second receiver isn't learning: he runs to the middle of the area. The receiver is never told any of this.
- In a play the area is the spot a zone call gives him. On the field it is the wide ring, drawn for the cover man and for whoever watches.
- Trained with the finer choosing (`rt-finer`), seeds 1, 2 and 3; seed 1's file. Averages, 150 fresh reps a cell a seed, areas included, so they don't compare with the tables below:

**Both on full assignment**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 0% (-0.77) | 0% (-0.79) | 0% (-0.77) | 0% (-0.77) | 0% (-0.79) |
| 100 | 29% (-0.04) | 25% (-0.14) | 21% (-0.18) | 18% (-0.29) | 17% (-0.34) |
| 1000 | 80% (1.03) | 67% (0.80) | 64% (0.81) | 53% (0.62) | 53% (0.59) |
| 5000 | 89% (1.26) | 77% (1.05) | 77% (1.07) | 68% (0.89) | 60% (0.73) |
| 20000 | 97% (1.36) | 86% (1.17) | 87% (1.22) | 77% (1.06) | 71% (0.95) |

**Both on EPA only**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 0% (-0.77) | 0% (-0.78) | 0% (-0.80) | 0% (-0.82) | 0% (-0.84) |
| 100 | 31% (-0.09) | 26% (-0.15) | 20% (-0.26) | 18% (-0.32) | 16% (-0.39) |
| 1000 | 84% (1.08) | 62% (0.75) | 61% (0.77) | 42% (0.40) | 41% (0.33) |
| 5000 | 91% (1.23) | 69% (0.92) | 65% (0.92) | 48% (0.63) | 43% (0.49) |
| 20000 | 96% (1.32) | 83% (1.11) | 83% (1.12) | 67% (0.88) | 66% (0.84) |

- The cover man now improves on "full" up to 20,000 reps against receivers with 1,000 or more. With the old choosing he stopped at 5,000.
- **Holding an area is only half learned.** When his man leaves and the ball goes to the area, he keeps it from being caught 16 to 20% of the time on "full" after 20,000 reps (seeds 1, 2, 3). A man who just goes to the middle and stays manages 36%. He ends 9 to 10 yards from the middle: he still drifts after his man.
- In a zone call, these cover men by themselves (before the finer choosing, today's AI after the throw) let up 0.91 to 0.95 EPA a snap, empty ones 1.93, today's AI 0.56. That is no better than round one's 0.73 to 0.91. Training together has to do the rest.

## Measured: round one, on main
How often the receiver was open, averaged over seeds 1, 2 and 3, 150 fresh reps a cell a seed, the seven goals in turn. Rows are his practice, columns the cover man's. Trained with `docs/learned_stages.md`; seed 1 ships.

**Both on full assignment**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 0% (-1.18) | 0% (-1.18) | 0% (-1.17) | 0% (-1.20) | 0% (-1.23) |
| 100 | 53% (0.34) | 42% (0.09) | 34% (-0.00) | 31% (-0.13) | 29% (-0.15) |
| 1000 | 81% (1.15) | 66% (0.98) | 66% (0.95) | 56% (0.76) | 55% (0.80) |
| 5000 | 95% (1.54) | 80% (1.32) | 79% (1.29) | 70% (1.18) | 74% (1.19) |
| 20000 | 95% (1.54) | 82% (1.32) | 85% (1.36) | 78% (1.27) | 78% (1.26) |

**Both on EPA only**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 0% (-1.18) | 0% (-1.18) | 0% (-1.17) | 0% (-1.24) | 0% (-1.23) |
| 100 | 45% (0.11) | 38% (0.01) | 27% (-0.23) | 21% (-0.35) | 22% (-0.38) |
| 1000 | 84% (1.35) | 62% (0.99) | 58% (0.92) | 39% (0.55) | 35% (0.49) |
| 5000 | 92% (1.53) | 80% (1.29) | 75% (1.21) | 57% (0.92) | 49% (0.83) |
| 20000 | 95% (1.57) | 89% (1.42) | 83% (1.37) | 71% (1.17) | 70% (1.14) |

In brackets: EPA a rep.

- The receiver gets better at every stage against every cover man on "EPA only". On "full" too, except that from 5,000 to 20,000 he gains only 2 to 8 points against practiced cover men and nothing against an empty one.
- The cover man gets better to 5,000 reps on both settings. After that he about holds.
- Three seeds agree on both; single cells differ by up to 27 points at 100 reps and up to 28 later.

**What ratings are worth** (20,000 reps, both on EPA only, the same 210 reps with one rating at 20, then at 90; chance of the catch, seeds 1 / 2 / 3):

| | At 20 | At 90 |
|---|---|---|
| Receiver's hands | 71 / 74 / 81% | 85 / 88 / 88% |
| Cover man's coverage | 83 / 85 / 89% | 73 / 77 / 79% |
| Cover man's acceleration | 83 / 83 / 87% | 78 / 78 / 81% |
| Cover man's speed | 79 / 83 / 86% | 79 / 79 / 81% |
| Receiver's speed | 79 / 76 / 84% | 77 / 84 / 84% |
| Receiver's route running | 79 / 82 / 86% | 78 / 79 / 82% |

Route running doesn't help him here: the engine sharpens a learned receiver's cuts by it, but it shows nothing in the result. My guess, not checked: these routes leave time to spare, so a sharper cut wins little. Both men's agility moved it by 1 point or less. Hands and coverage count through the engine's catch odds.

**The receivers in a play** (the six core passes at 7 on 7, man call, 12 snaps each, the passer holding the ball, each receiver judged at his route's own time; RT's `team.ts`, full assignment). Chance of the catch against cover men with 20,000 reps, seeds 1 / 2 / 3:

| The receivers | Chance of the catch |
|---|---|
| Empty | 0% |
| 100 reps | 33 / 37 / 31% |
| 1,000 reps | 78 / 83 / 64% |
| 5,000 reps | 91 / 93 / 88% |
| 20,000 reps | 84 / 88 / 74% |
| Today's AI, on drawn routes | 82 / 81 / 82% |

What the receiver learned in the drill carries over, past today's level by 5,000 reps here. (Seed 3's 20,000-rep receivers stray further from the spot, 3.1 yards on average.)

**The cover men with real throws:** today's passer and receivers, the drill's minds on every cover man until the throw, today's AI for everyone after it (120 snaps a cell, first and 10, man call, seeds 1 / 2). EPA a snap to the offense, so lower is better for them:

| The cover men | EPA a snap | Caught |
|---|---|---|
| Empty | 1.87 | 73% |
| 100 reps | 0.86 / 0.82 | 65 / 65% |
| 1,000 reps | 0.78 / 0.44 | 53 / 56% |
| 5,000 reps | 1.13 / 0.45 | 61 / 53% |
| 20,000 reps | 0.61 / 0.91 | 58 / 59% |
| Today's AI | -0.03 | 57% |

The drill is worth about a point a snap against empty men, but most of that is there by 100 reps, and they stay well short of today's AI. They learned alone against one man; the rest has to come from learning in the play, with their teammates.

## Not in it
- **No jam.** A receiver on his way has the right of way over the man covering him (today's rule), so the cover man can't stand in his path at the line. That favors the receiver.
- Help from a second defender, zone jobs, and a passer who reads the coverage: those come in the play test.
- How close these odds are to the live game's coverage has not been checked.
