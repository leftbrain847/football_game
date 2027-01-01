# What defenses see (new system, off)

Part of the new way of learning ([new_learning.md](new_learning.md)). Lane ND's parts, each its own switch.

## A thin matchup borrows from plays like it (`borrow`, 2026-12-31, `src/league/learning/borrow.ts`)

- **Before:** a call with little film against a play was taken to do what it does to the average play. A play seen three times was defended like any other.
- **Now** it starts from what the play makes, plus what the call does to plays: to every play, then to this kind of play (`play_kinds.ts`), then to this kind from the same backs, tight ends and receivers. Each step is believed by how much film it has. The matchup's own film is added after, as before.
- **Over the play's own average.** What a call does is measured against what each play usually makes. Otherwise a call that happened to meet the good plays is blamed for them, and a good play makes every call tried on it look worse than the calls nobody has tried. Borrowing raw film by kind, the first try, was no better than classic for that reason (worse in some leagues).
- **With the matrix:** a play the summer's tries cover goes by them, laid over the same two averages in place of the call's raw one (`usualOf`). Plays drawn up since borrow.
- Only the staff's own film is read: it borrows nothing it hasn't seen.

### What was measured

Two 12-team leagues aged 7 seasons (seeds 21, 22) to set the numbers, two more (23, 24) to score them. The truth: each league's 30 most-run plays against all 33 calls, 160 snaps a matchup. The film: made from that truth plus luck, as much as the league has or a sixth of it, and the league's real film. EPA a snap the chosen calls allow, less classic's:

| | Real film | Made, the league's | Made, a sixth |
|---|---|---|---|
| Set on (21, 22) | -0.008, -0.004 | -0.004, -0.001 | -0.015, -0.002 |
| Scored on (23, 24) | -0.010, -0.012 | -0.003, -0.003 | -0.010, -0.032 |

Over the matrix's tries, the two averages did better than the call's raw one in 10 of 12 such cells (by up to 0.012; one of the 10 is a tie in all but name; worse in 2, by up to 0.004).

**In leagues it doesn't show.** Half the defenses with it, half without, then swapped, matrix off, each team on its own film: 4 leagues, 24 seasons. Points allowed a game +0.04 ± 0.37, EPA a snap -0.001 ± 0.006. So it is kept for being nearer the truth, not for winning games: a gain of 0.01 a snap is about half a point a game, too small for 24 seasons to see. It will not stop scoring from climbing by itself.
