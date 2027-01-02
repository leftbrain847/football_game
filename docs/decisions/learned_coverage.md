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

## Measured
How often the receiver was open, averaged over seeds 1, 2 and 3, 150 fresh reps a cell a seed, the seven goals in turn. Rows are his practice, columns the cover man's. Trained with `docs/learned_stages.md`; seed 1 ships.

**Both on full assignment**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 0% (-1.18) | 0% (-1.16) | 0% (-1.17) | 0% (-1.22) | 0% (-1.19) |
| 100 | 46% (0.15) | 40% (0.03) | 30% (-0.13) | 30% (-0.14) | 28% (-0.14) |
| 1000 | 81% (1.25) | 60% (0.95) | 63% (0.94) | 55% (0.76) | 51% (0.68) |
| 5000 | 92% (1.47) | 83% (1.31) | 79% (1.28) | 72% (1.15) | 71% (1.13) |
| 20000 | 97% (1.57) | 89% (1.42) | 90% (1.45) | 82% (1.34) | 85% (1.39) |

**Both on EPA only**

| | v 0 | v 100 | v 1000 | v 5000 | v 20000 |
|---|---|---|---|---|---|
| 0 | 0% (-1.18) | 0% (-1.18) | 0% (-1.20) | 0% (-1.25) | 0% (-1.27) |
| 100 | 33% (-0.18) | 30% (-0.21) | 20% (-0.40) | 17% (-0.47) | 11% (-0.61) |
| 1000 | 86% (1.41) | 63% (1.04) | 63% (0.98) | 51% (0.76) | 35% (0.44) |
| 5000 | 92% (1.53) | 76% (1.25) | 73% (1.20) | 63% (1.03) | 52% (0.81) |
| 20000 | 97% (1.61) | 86% (1.42) | 84% (1.36) | 79% (1.31) | 63% (1.03) |

In brackets: EPA a rep.

- The receiver gets better at every stage against every cover man, on both settings.
- The cover man gets better at every stage on "EPA only", most of it against receivers with 1,000 reps or more. On "full" he stops improving after 5,000.
- Three seeds agree on both; single cells differ by up to 29 points at 100 reps and up to 22 later.

**What ratings are worth** (20,000 reps, both on EPA only, the same 210 reps with one rating at 20, then at 90; chance of the catch, seeds 1 / 2 / 3):

| | At 20 | At 90 |
|---|---|---|
| Receiver's hands | 76 / 77 / 65% | 87 / 88 / 81% |
| Cover man's coverage | 86 / 84 / 79% | 76 / 80 / 66% |
| Cover man's acceleration | 83 / 82 / 77% | 78 / 82 / 68% |
| Receiver's speed | 79 / 82 / 71% | 82 / 83 / 75% |

The cover man's speed, and both men's agility, moved it by 3 points or less; the receiver's acceleration by up to 5, not always his way. Hands and coverage count through the engine's catch odds.

**The receivers in a play** (the six core passes at 7 on 7, man call, 12 snaps each, the passer holding the ball, each receiver judged at his route's own time; RT's `team.ts`, full assignment). Chance of the catch against cover men with 20,000 reps, seeds 1 / 2 / 3:

| The receivers | Chance of the catch |
|---|---|
| Empty | 0% |
| 100 reps | 27 / 60 / 57% |
| 1,000 reps | 82 / 82 / 81% |
| 5,000 reps | 91 / 89 / 89% |
| 20,000 reps | 90 / 87 / 68% |
| Today's AI, on drawn routes | 81 / 82 / 82% |

What the receiver learned in the drill carries over, past today's level by 5,000 reps here. (Seed 3's 20,000-rep receivers stray further from the spot, 3.5 yards on average.)

**The cover men with real throws:** today's passer and receivers, the drill's minds on every cover man until the throw, today's AI for everyone after it (120 snaps a cell, first and 10, man call, seeds 1 / 2). EPA a snap to the offense, so lower is better for them:

| The cover men | EPA a snap | Caught |
|---|---|---|
| Empty | 1.87 | 73% |
| 100 reps | 0.80 / 0.64 | 57 / 62% |
| 1,000 reps | 0.73 / 0.48 | 60 / 53% |
| 5,000 reps | 1.05 / 0.87 | 58 / 61% |
| 20,000 reps | 0.65 / 0.62 | 56 / 59% |
| Today's AI | -0.03 | 57% |

The drill is worth more than a point a snap against empty men, but most of that is there by 100 reps, and they stay well short of today's AI. They learned alone against one man; the rest has to come from learning in the play, with their teammates.

## Not in it
- **No jam.** A receiver on his way has the right of way over the man covering him (today's rule), so the cover man can't stand in his path at the line. That favors the receiver.
- **Route running does nothing here.** The engine reads that rating only on a drawn route, not for a man a mind is driving. He sees it; it changes nothing.
- Help from a second defender, zone jobs, and a passer who reads the coverage: those come in the play test.
- How close these odds are to the live game's coverage has not been checked.
