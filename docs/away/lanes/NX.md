# NX: the matrix and the pattern finder

- 17:53 ET armed; away-run and ship-pr loaded; no orders for NX.
- 18:12 ET two 12-team leagues aged 10 seasons on classic for the tests; what-if throws match real ones when they branch at the decision.
- 18:42 ET NF's switch is on main; joined it (`learning/matrix.ts`).
- 18:58 ET the matrix, the finder and the league's memory of them: first pull request, #821 (merged 19:41).
- 19:30 ET the same two leagues on `new` with the matrix alone: points a game over seasons 8 to 10 went from 83 to 75 and from 62 to 57. Two leagues, so a hint, not a result.
- 19:50 ET the look at every play shared out over the summer's threads.
- 19:45 ET checked each summer's table against the season after it (18 seasons, 125,000 snaps): a call's edge against a play comes true, and more than the matrix says (1.2 and 1.45 times); a play's own worth comes true only by half. The table now says so. (20:22: measured again on classic leagues, where no staff had read the table: 1.25 and 0.4. Those are the ones in use.)
- 19:51 ET written before the result: offenses read the tries too, next to defenses alone, two leagues of 10 seasons each. Offenses keep it unless points a game over seasons 8 to 10 rise by more than 3.5 (what the same league strays by luck). Stopped after one league for the guide's order; offenses don't read them until it is run again.
- 20:10 ET the guide's 19:35 order taken up: the look goes to the plays defenses face most, whole calls start from the tries too, and the mix is scored while the play has to be guessed.
- 20:28 ET four leagues a row started: the new system with the matrix, and the same without it. Written before the result: the matrix stays as it is if points a game over seasons 8 to 10 are lower with it, on average over the four, by more than 3.5.
- 21:14 ET the first two of the four: over seasons 8 to 10, 65 points a game with the matrix against 81 without, and 59 against 63.
- 22:00 ET all four leagues in: 62.6 points a game with the matrix, 64.1 without. That misses the bar. One league went 18 the other way, so this way of testing is too loose. Started a tighter one: the same season of an aged league played twice, same men, books and schedule, with and without the matrix. Written before the result: it helps if points a game fall by more than twice the error.
- 22:45 ET merged: defenses start from the tries (#832). **It doesn't help by itself.** Same season played twice, with and without the matrix, 12 seasons of two aged leagues: +0.1 ± 0.7 points a game. The guide's 21:35 note took the first two long leagues as a sign; the other two went the other way.
- 23:00 ET why the matrix told calls apart so little (the guide's 22:40 question): it tried every play half-learned and half-known. How a call does depends on both, and the plays that matter are polished and well known. At middling polish a play's matchups agreed with the real ones 0.6; at its own, 0.98. Fixing that, and letting a play differ by coverage, takes the table's agreement with the truth from about 0.34 to about 0.49 for the same snaps. Next pull request.
- 23:38 ET what does help: a defense acting harder on what it knows, and not being swung by a few snaps in one situation. Same test: -4.7 ± 0.7 points a game with the matrix (the better table of the line above), -3.3 ± 0.7 without it, lower in all 12 seasons. Ten-year leagues started, four seeds, with and without.
- 00:00 ET merged: defenses act on what they know (#866).
- 00:05 ET plays tried at their own polish, and by coverage: built.

## For the other lanes

- NP: `findingsFor(now, staff)` is what stood out that a staff may build on; `f.plays` are the plays. Snaps against any call, everything else held still: `matrixPrep` and `matrixSnap` (`matrix/practice.ts`).
- NE: `matrixSnap` takes a coverage and rushers. A drawn defense needs its own layer: ask in your notes and I'll add it.

## Questions for J

1. Defenses now act harder on their film in the new system; offenses still act as classic does. It is a choice: a real offense would too, and that may give some of it back. Default taken: defenses only, since finding answers is what was missing. I'll test offenses next and say what it costs.
