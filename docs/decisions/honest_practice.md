# Honest practice of new plays

Part of the new way of learning ([new_learning.md](new_learning.md)), off with it. Code: `src/league/learning/practice.ts`, settings in `DEFAULT_HONEST`. J, 2026-12-31: coaches invent every summer at every slider setting, and ideas are tested against the defenses that staff has faced.

## What was wrong

Classic tries an idea on 32 snaps and keeps it if it beats the staff's best play of its kind by 0.1 points a snap. One snap swings about 1.1, so 32 of them mostly measure luck: an idea no better than the play it is measured by is kept about 1 time in 3. Its lucky score then goes into the film as if it were true, and the practice defense is the engine's own, not the one the staff meets.

## What a summer does now

1. **Ideas:** as many as classic tries (1 to 4 a staff, more after a rule change), and never none while the offense is learning. One that can't be lined up is drawn again.
2. **Half of them start from what stood out in the matrix** ([matchup_matrix.md](matchup_matrix.md)), when something has and the staff runs such a play. Only from the summer after it was found: the threads that practice ahead don't have this summer's tries, and would work on other ideas.
3. **The defense** is drawn from what this staff's own offense was called against this season, in its own games, with the same backs, tight ends and receivers on the field, leaning on all it met while that is thin (`metCalls`). With that film the coaches slider makes no difference here. With under 100 such snaps (the season was played mostly on classic, or each team's own film is off) it goes by all the staff's film of the calls instead.
4. **The yardstick** (its best play of the kind) takes the same downs, spots and luck. The difference is judged, snap by snap.
5. **First look,** 32 snaps. An idea more than 0.1 behind is cut.
6. **Fresh snaps,** 160, given up halfway if it is behind. These alone decide: at least 0.1 ahead and at least 1.5 standard errors.
7. **Film:** the fresh snaps' score, and nothing else.

## What was measured (2026-12-31)

Ideas from two 12-team leagues' summers, each tried 200 to 300 snaps beside its yardstick, then both ways of judging replayed on those snaps. The sizes were set on 179 ideas (summers 1 to 3) and then checked on 95 the choice never saw (summer 4 of both). "True" worth is an estimate from those snaps.

| | Classic's test | Honest practice |
| --- | --- | --- |
| Keeps an idea no better than its yardstick (first set, unseen set) | 32%, 34% | 4%, 4% |
| Keeps one better by 0.2 | 65%, 62% | 53%, 45% |
| Keeps one better by 0.4 | 86%, 83% | 91%, 87% |
| Of what it keeps, really worse than the yardstick | 30%, 52% | 4%, 10% |
| Keeps, of 100 ideas | 26, 18 | 14, 5 |

- **Most ideas are bad,** and more so as a league ages: 0.16 worse than the best play on average in the first set, 0.29 in the unseen one. So honest practice keeps fewer as the years go by. Small gains (under 0.2) are the ones it misses.
- **A kept play's film still leans a little lucky:** the snaps that decide are also the film, so it reads roughly 0.05 to 0.08 better than it is (simulated). Classic's leans much more.
- **Playing the same snaps hardly helps** (the difference swings about 1.5, one play's snap about 1.1), so the surety comes from more snaps.
- **What it costs:** practice for a 12-team summer took 25 to 54 seconds on one core, against 13 to 14 before (three summers). It is shared over the host's threads like classic's.
- **How many are kept:** 19 of 102 ideas in those three summers, against 14 by classic's test.
- These leagues were played on classic, so the ideas met the league's calls, not each team's own.
- It isn't meant to slow scoring: what climbs is good new plays (lane NM), and this keeps those.

## In leagues (2026-12-31)

Two 12-team leagues of 8 seasons on the new learning, before the parts that help defenses borrow and forget, with this part on and off. Points a game, both teams; the climb is seasons 6 to 8 less seasons 1 and 2. Only 10 points or more was to count, set after two seasons of the first league had been seen.

| League | Climb, honest | Climb, classic's test | Kept of ideas tried, honest | Classic's test |
| --- | --- | --- | --- | --- |
| 2027 | 33 | 39 | 24 of 296 | 57 of 295 |
| 11 | 12 | 22 | 15 of 224 | 32 of 224 |

Both climbed less, by 6 and 10, neither by the bar: not shown, and two leagues can't settle it. Both still climb. Staffs kept fewer than half as many new plays. A whole summer took 56 to 81 seconds on one core of a busy machine, against 32 to 39.
