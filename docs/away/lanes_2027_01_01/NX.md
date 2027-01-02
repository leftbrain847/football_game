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
- 00:15 ET merged: plays tried at their own polish (#867).
- 00:45 ET offenses acting as hard on their film as defenses now do: they win back 2.5 ± 0.7 of the 5.3 ± 0.8 points a game. Same season played three ways, 12 seasons of two leagues, build `bfdfd717`. Left off; question 1.
- 00:50 ET started on `bfdfd717`: new, and new with the matrix off, seeds 11, 2027, 12 and 13, ten seasons. Written before the result: the matrix earns its place if points a game over seasons 8 to 10 are lower with it by more than 3.5 on average, with about as many different plays in the league and as many snaps from new ones. If not, I'll recommend it off inside new.
- 03:50 ET **the matrix doesn't earn its place.** On `bfdfd717`, seasons 8 to 10:

| Seed | New | New, matrix off | Matrix on, its findings kept from inventors |
|---|---|---|---|
| 11 | 57.2 points, 55% of snaps from new plays, 28 different plays | 50.7, 50%, 29 | 58.4, 59%, 33 |
| 12 | 49.5, 47%, 24 | 48.0, 36%, 23 | 48.8, 37%, 25 |
| 13 | 59.2, 47%, 25 | 59.4, 65%, 28 | 56.7, 45%, 27 |
| 2027 | 74.4, 71%, 34 | 59.8, 59%, 28 | 53.0, 58%, 30 |

  With it on, 5.6 ± 3.3 points a game more, where the bar asked for 3.5 fewer. Head to head inside a season, defenses that read it were 0.7 ± 0.7 worse. I recommend it off inside new; that moves a test's expected value, so the pull request is held for J.
- 03:50 ET acting on film (`weigh`) wins games on both sides of the ball: defenses 1.7 ± 0.7 points a game better head to head, offenses 1.8 ± 0.6. New's offenses are what lose the points against classic (#881), and this is one thing they lack. Built for offenses, off: question 1.
- 04:45 ET the head-to-head, finished (820 games an arm): defenses acting on film 1.6 ± 0.5 points a game better, offenses 1.8 ± 0.5, offenses acting and reading the tries too 1.6 ± 0.5 (the tries add nothing), defenses reading the matrix -0.5 ± 0.5. These replace the 03:50 figures.
- 05:30 ET offenses acting on their film is a part of its own now, `weighPlays`, on inside new: #914, green, held for J.
- 06:20 ET 32 teams on the proposed setup, beside classic on the same build (`8a0030ee`, seed 11, real schedule). One league each, so a look and not a result:

| Season | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Proposed: points a game | 42.3 | 46.2 | 59.3 | 54.9 | 57.6 | 56.5 |
| Snaps from new plays | 0% | 16% | 48% | 56% | 64% | 66% |
| Classic: points a game | 44.1 | 42.4 | 49.5 | 51.5 | 58.5 | 65.4 |
| Snaps from new plays | 0% | 3% | 29% | 51% | 60% | 73% |

  Two teams' offenses share 34% of their snaps by season 6 on the proposed setup, 39% on classic.
- 06:55 ET the same two leagues to season 10. **The proposed setup doesn't level off,** as it seemed to at season 6:

| Season | 7 | 8 | 9 | 10 | Seasons 8 to 10 |
|---|---|---|---|---|---|
| Proposed: points a game | 67.4 | 75.7 | 78.8 | 84.4 | 79.6 |
| Snaps from new plays | 76% | 83% | 85% | 86% | |
| Classic: points a game | 68.2 | 71.0 | 71.0 | 76.5 | 72.8 |
| Snaps from new plays | 80% | 83% | 86% | 87% | |

  In this league it climbs 37 points from season 1 to seasons 8 to 10, classic 29. One league each, so it can't say which is higher, but it gives no sign that scoring settles at 32 teams on either.
- 07:14 ET **the testing branch: `nx-all_held` at `567619f08`.** Main at `5978f9725` with #886, #902, #907 and #914 in. Typecheck and build pass; the learning tests pass (18 files, 164 tests). The full suite hasn't run on it: that only runs on a pull request, and this branch never gets one. For testing only.
- 09:36 ET the full test suite, all 12 shards, run by hand on `567619f08`: every shard green, 7,226 tests passed. The branch has moved twice since (`d015fd862`), and that one has not had the full suite.
- 09:36 ET my queue is done. #902 and #914 are green, merge with main without a clash, and wait for J; he has had one push about both. I look in every hour and keep them mergeable.

## For the guide

- **Lane NS's 1.0 row:** every season of my leagues is on branch `nx-results`, `scratch/nx/leagues/seasons.jsonl` (new, new without the matrix, new with its findings kept from inventors; points, new plays' share, different plays, how alike books are). Seasons 8 to 10 at 1.0: seed 11 57.2 points, 55% new plays, 28 different, books 68% alike; seed 12 49.5, 47%, 24, 77%; seed 13 59.2, 47%, 25, 76%; seed 2027 74.4, 71%, 34, 50%.
- **Waiting for J:** #902 (the matrix off inside new; "OK to merge football_game #902") and #914 (offenses act on their film; "OK to merge football_game #914"). Both green. They change the same line of `config.ts`, so whichever goes second needs main brought in first; I'll do that.

- **The matrix before #866 and #867 should not help, and I found the same as NR:** +0.1 ± 0.7 points a game. Two things had to be true. Defenses had to act on what they know: they leaned too gently and were swung by a few snaps in one situation (#866). And plays had to be tried as they are really run (#867). With both, the same season played twice gives 4.7 ± 0.7 fewer points, against 3.3 ± 0.7 with #866 alone.
- PL's and NM's runs on `a91a087c` have neither, so they can't tell. My runs above are on a build with both.

## For the other lanes

- NP: `findingsFor(now, staff)` is what stood out that a staff may build on; `f.plays` are the plays. Snaps against any call, everything else held still: `matrixPrep` and `matrixSnap` (`matrix/practice.ts`).
- NE: `matrixSnap` takes a coverage and rushers. A drawn defense needs its own layer: ask in your notes and I'll add it.

## Questions for J

1. In the new system defenses act harder on their film and offenses still act as classic does. Should offenses too? For: it wins them 1.8 ± 0.5 points a game, and new's offenses are what loses to classic. Against: it gives back about half of what defenses take off scoring (2.5 of 5.3 points a game). Recommendation: yes, since both sides of a team should use what they know, and scoring still ends up lower than with neither. Default taken: defenses only, until you say; it is one setting (`DEFAULT_WEIGH.offense`).
2. Turn the matrix off inside the new system? It doesn't help and is about a third of a summer's wait (37 seconds against 26 here). Recommendation: yes. Default taken: on, since turning it off changes what a test expects; the pull request is held.
