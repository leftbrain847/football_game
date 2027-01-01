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

## In leagues

Points a game are for both teams. ± is one standard error. The climb is the last three seasons less the first two; it was to count at 10 points and two errors, set beforehand.

**The evening's build** (`105c59bad` with this part added: no borrowing, fading or later matrix), 12 teams, 8 seasons, this part on and off:

| League | Climb, on | Climb, off | New plays kept of those tried, on | Off |
| --- | --- | --- | --- | --- |
| 2027 | 33 | 39 | 24 of 296 | 57 of 295 |
| 11 | 12 | 22 | 15 of 224 | 32 of 224 |
| 12 | 9 | 24 | 11 of 160 | 25 of 160 |
| 13 | 7 | 23 | 13 of 192 | 40 of 192 |

It climbed 11.8 ± 2.5 less, past the bar, with fewer than half as many new plays.

**Everything merged by 22:40 ET** (`a91a087c`), ten seasons, seeds 11, 12, 13 and 2027. Classic and the strict bar are lane NM's leagues. Shares, different plays and points are late in the league (seasons 8 to 10; books after season 10).

| | Climb | Points late | New plays' share of snaps | Different plays in the league | New plays kept a league |
| --- | --- | --- | --- | --- | --- |
| Classic | 24 | 67 | 80% | 53 to 62 | 56 |
| New, honest practice as shipped (strict) | 17 | 59 | 56% | 27 to 36 | 16 |
| New, honest practice off | 20 | 61 | 66% | 45 to 65 | 46 |
| New, the easier bar (below) | 28 | 69 | 67% | 29 to 63 | 29 |

- **On that build it no longer slows the climb by anything that can be shown:** 2.9 ± 1.6 points less than with it off. The 11.8 of the earlier build did not repeat.
- **It does cost variety.** About a third as many new plays are kept, and the league runs half as many different ones. Their share of snaps is 9.9 ± 3.0 points lower; 10 was to count, so by that bar it just misses.
- **It isn't all of the drop from classic:** with it off, new plays still get 14 ± 2 points less of the snaps than on classic.

## An easier bar (`LearningConfig.ideaBar`, 2027-01-01)

`strict` is the default and is everything above. `easier` is there to be measured until J picks: cut at the first look only when more than 0.3 behind, then at least 0.1 and 0.8 standard errors ahead on the fresh snaps. It was chosen on the 274 measured ideas, before any league of it was played, as the loosest setting that kept both kinds of bad idea under 15%.

| On the measured ideas (first set, later set) | Classic's test | Strict | Easier |
| --- | --- | --- | --- |
| Keeps an idea no better than its yardstick | 32%, 34% | 4% | 14% |
| Of what it keeps, really worse | 30%, 52% | 4%, 9% | 10%, 18% (12% together) |
| Good ideas (better by over 0.1) caught | 69%, 60% | 58%, 47% | 75%, 67% |
| Keeps, of 100 | 26, 18 | 14, 6 | 20, 10 |

So it catches more good ideas than classic's test and far fewer bad ones. In the later set alone, where good ideas are rare, more than 15% of what it keeps is really worse.

**In whole leagues it failed the rule set for it** (`a91a087c`, the table above). It brought back new plays' share of snaps (11 ± 6 points over strict), but scoring climbed 10.8 ± 5.3 points more than with strict, and 10 and two errors was the limit. The leagues differ a lot: 28, 7, 41 and 34. In league 13 a single play was half of all snaps.

## Old against new in one league (2027-01-01)

Half the teams on new and half on classic, then the halves swapped; five seasons, build `bfdfd717`. Points a game of new's teams less classic's, ± one standard error over seeds. Strict is lanes NM's and PB's. **Honest practice is not why new trails classic.**

| Seeds | Measure | Strict | Honest practice off | Off less strict |
| --- | --- | --- | --- | --- |
| 12, 13, 2027, 15, 16, 17 (decide) | Five seasons | -0.6 ± 0.3 | -0.8 ± 0.4 | -0.2 ± 0.2 |
| | Seasons 4 and 5 | -1.3 ± 0.4 | -1.3 ± 1.0 | 0.0 ± 0.8 |
| All eight | Five seasons | -1.3 ± 0.5 | -0.9 ± 0.3 | 0.4 ± 0.5 |
| | Seasons 4 and 5 | -2.1 ± 0.6 | -1.1 ± 0.7 | 1.0 ± 1.0 |

- **The first two seeds misled.** Seeds 11 and 14 were played first and made off look better by 3.7 and 0.4 points. The rule for the other six, which alone decide, was written before they were played: off had to be ahead by two standard errors. It isn't ahead at all.
- **New plays' share of snaps** in seasons 4 and 5 is no different either, 2 ± 4 points more with it off. That share is of the whole league, half of which is on classic.
- **The easier bar** was played on seeds 11 and 14 only: -2.6, against strict's -3.3 there. Two seeds settle nothing, as the above shows.

## Where it stands

Strict stays on inside new. It does what J asked for (ideas tested against the defenses a staff has faced), and it neither wins nor loses games by anything that can be shown. Its cost is variety over ten seasons (27 to 36 different plays in a league against 45 to 65) and a longer summer. Switching it off buys the variety back with plays of which about a third are really worse than what the staff had.

## Do kept plays beat the best answer? (2026-12-31)

No: they beat the calls their staff met, and nothing better than that is shown. All 33 kept plays of those two leagues that a later matrix had tried, each beside the play it was measured by: the same mastery, downs and luck, 300 fresh snaps a cell, four pairs of teams. Points a snap for the offense, averaged over the plays, with the standard error.

| Defense | Kept play | The play it beat | Kept play ahead by |
| --- | --- | --- | --- |
| Calls that staff met | 0.51 | 0.34 | 0.17 ± 0.04 |
| The matrix's pick for the play | 0.35 | 0.23 | 0.12 ± 0.09 (not shown) |
| The best of all 33 calls, found on other snaps | 0.02 | 0.06 | -0.04 ± 0.06 |

- **A good answer takes the whole edge away,** and every one of the 33 had a call that did better than the ones met, 0.49 ± 0.05 a snap on average. The best call differs from play to play.
- **The matrix's pick gets about a third of that** (0.16 ± 0.06). It was the best call found for 3 of the 33, and for 14 it did worse than the calls already made. This is the matrix before #832, which looks hardest at the plays run most; not tried again since.
- **A real defense gets less than the last row:** it has to guess which play is coming.
- Ideas are left as they are. What is missing is the defense finding its answer, not a harder test for the offense.
