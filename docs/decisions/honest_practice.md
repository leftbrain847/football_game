# Honest practice of new plays

Part of the new way of learning ([new_learning.md](new_learning.md)), off with it. Code: `src/league/learning/practice.ts`, settings in `DEFAULT_HONEST`. J, 2026-12-31: coaches invent every summer at every slider setting, and ideas are tested against the defenses that staff has faced.

## What was wrong

Classic tries an idea on 32 snaps and keeps it if it beats the staff's best play of its kind by 0.1 points a snap. One snap swings about 1.1, so 32 of them mostly measure luck: an idea no better than the play it is measured by is kept about 1 time in 3. Its lucky score then goes into the film as if it were true, and the practice defense is the engine's own, not the one the staff meets.

## What a summer does now

1. **Ideas:** as many as classic tries (1 to 4 a staff, more after a rule change), and never none while the offense is learning. One that can't be lined up is drawn again.
2. **Half of them start from what stood out in the matrix** ([matchup_matrix.md](matchup_matrix.md)), when something has and the staff runs such a play. Only from the summer after it was found: the threads that practice ahead don't have this summer's tries, and would work on other ideas.
3. **The defense** is drawn from the calls this staff's offense has met with the same backs, tight ends and receivers on the field, leaning on all it has met while that film is thin (`metCalls`).
4. **The yardstick** (its best play of the kind) takes the same downs, spots and luck. The difference is judged, snap by snap.
5. **First look,** 32 snaps. An idea more than 0.1 behind is cut.
6. **Fresh snaps,** 160, given up halfway if it is behind. These alone decide: at least 0.1 ahead and at least 1.5 standard errors.
7. **Film:** the fresh snaps' score, and nothing else.

## What was measured (2026-12-31)

179 ideas from five summers of two 12-team leagues, each tried 200 to 300 snaps beside its yardstick, then both ways of judging replayed on those snaps. "True" worth is an estimate from those snaps, and the replay leaves out the halfway stop.

| | Classic's test | Honest practice |
| --- | --- | --- |
| Keeps an idea no better than its yardstick | 31% | 4% |
| Keeps one better by 0.2, by 0.4 | 66%, 87% | 56%, 91% |
| Of what it keeps, really worse than the yardstick | 30% | 4% |
| What it keeps is better by, on average | 0.12 | 0.26 |

- **Most ideas are bad:** 0.16 worse than the best play on average. About 3 in 10 measured better.
- **Playing the same snaps hardly helps** (the difference swings 1.5, against 1.6 for two plays apart), so the surety comes from more snaps.
- **What it costs:** practice for a 12-team summer took 24 to 55 seconds on one core, against 13 to 14 before (three summers). It is shared over the host's threads like classic's.
- **How many are kept:** 16 of 102 ideas in those three summers, against 14 by classic's test on the same leagues.
- It isn't meant to slow scoring: what climbs is good new plays (lane NM), and this keeps those.
