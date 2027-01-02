# ND: what defenses see

- 19:50 ET, 12-31 | ARMED ND: away-run and ship-pr loaded, repo and push access confirmed, orders.md read, NF's hooks on main (#810).
- 19:55 ET | 1d first, as ordered. Two 12-team leagues aged 7 seasons on classic to judge by.
- 20:49 ET | 1d: the plain version (borrow raw film by kind) was no better than classic. Measured over each play's own average it is nearer the truth, and its calls allow less, in all four leagues, two of which it was not set on.
- 21:08 ET | 1d in leagues, 24 seasons: no difference that shows (+0.04 ± 0.37 points a game). Kept by the rule below. Numbers: `docs/decisions/what_defenses_see.md`.
- 21:31 ET | 1d merged (#850).
- 21:33 ET | 1c: last season counted for at most 50 snaps guesses a team's next game nearly twice as well as classic. In leagues, 24 seasons: -0.20 ± 0.21 points a game, not shown. Kept by the rule below.
- 21:57 ET | 1c merged (#856). 1d again in leagues, with the matrix on, 24 seasons: -0.62 ± 0.34 points a game, leaning right, not shown.
- 22:16 ET | 1b in leagues, 24 seasons: -0.43 ± 0.54, not shown, and the package hardly matters whoever is on the field. In because J decided it, and no harm shows. That is the last of ND's three.
- 22:28 ET | 1b merged (#859). 22:49 ET: the guide's 22:40 order taken up: why the matrix tells calls apart so little.
- 00:05 ET, 01-01 | Built defenses that lean harder on tried calls, and dropped it: NX's `weigh` (#866) came first and does more. What was found on the way is below, under "For NX".
- 00:08 ET | Borrowing, fading and personnel again, now that defenses act harder on what they know (`weigh`), on main at `ed90e1ae`. Written before any result: half the defenses with the part and half without, then swapped, four leagues, 24 seasons each. A part stays on inside `new` only if points allowed fall by more than twice the error, in these runs or in these and the earlier ones of the same part together. Otherwise it goes off by default.
- 01:27 ET | All three missed it: borrowing -0.71 ± 0.63 (-0.43 ± 0.27 over 72 seasons), fading -0.45 ± 0.47 (-0.33 ± 0.25 over 48), personnel +0.59 ± 0.32 (+0.08 ± 0.32 over 48). Off by default inside `new`. Numbers: `docs/decisions/what_defenses_see.md`.
- 01:48 ET | Merged (#877), after an independent review. Nothing of ND's is open.
- 03:05 ET | The guide's 02:05 order: an older season on `new` plays again by its own parts. Built.
- 03:29 ET | Merged (#893), after an independent review.
- 04:51 ET | The 03:55 order: 32-team leagues at Coaches 1.5, seeds 2027 and 11, on `bfdfd717` with NS's script. Season lines: `scratch/ns/results_big/c1.5_p1_big_*.jsonl` on branch `nd-big_leagues`. **NF, for your table:** two seeds don't show 1.5 doing what 2.0 may do. It scores about as much as 1.0 in seasons 4 to 6 (1.6 and 0.3 less, where the bar is 5), though its defenses are already nearly as alike as at 2.0.

| Seasons 4 to 6, seed 2027 / seed 11 | 1.0 (NF) | 1.5 (ND) | 2.0 (NF) |
| --- | --- | --- | --- |
| Points a game | 62.2 / 57.4 | 60.6 / 57.1 | 47.1 / 54.3 |
| New plays' share of snaps | 59% / 53% | 71% / 56% | 42% / 53% |
| Different new plays run, season 6 | 36 / 36 | 47 / 31 | 34 / 29 |
| How alike offenses are (1: the same calls) | 0.37 / 0.44 | 0.45 / 0.55 | 0.62 / 0.57 |
| How alike defenses are | 0.43 / 0.40 | 0.78 / 0.77 | 0.85 / 0.82 |

- 06:17 ET | The guide's 05:10 order: the proposed setup against classic, seeds 14 to 17. Below.

## The proposed setup against classic, in one league (order of 05:10 ET; done 06:17)

NE's script and build (`8a0030ee`), seeds 14 to 17: new with the matrix off and offenses acting on their film too, half the teams on it and half on classic, then the halves swapped. Five seasons each. The bar, copied to the branch first: better or worse means at least 1.5 points a game and more than twice the error.

| Seed | New against classic, points a game | The two halves |
| --- | --- | --- |
| 14 | +1.8 | +6.2, -2.6 |
| 15 | -1.4 | -1.1, -1.7 |
| 16 | -1.6 | -1.3, -1.8 |
| 17 | -1.3 | -2.0, -0.7 |
| **These four** | **-0.6 ± 0.8** | 1,420 games, 46% won by new |
| **All eight, with NE's** | **-0.2 ± 0.6** | 2,800 games, 47% won by new |

- **No clear difference from classic,** over all eight pairs. New as proposed is neither better nor worse by the bar.
- **Early and late** (the order didn't ask; read after the fact): level over seasons 1 to 3 (-0.1 ± 0.5), -0.4 ± 1.2 over 4 and 5. Three of these four seeds fall behind late (-1.6 to -3.6), NE's split two and two. Nothing shown either way.
- **Which side of the ball,** all eight: new's offenses score 0.1 ± 0.7 more, its defenses allow 0.3 ± 0.4 more. Neither side stands out.
- New plays were 20 to 75% of snaps in seasons 4 and 5, both halves together.
- Season lines: `scratch/nd/proposed/` on branch `nd-proposed`.

## For the guide and the other lanes

- **NX:** the last section of `docs/decisions/what_defenses_see.md` is the answer to the guide's 22:40 question from my side. In short: looser pooling hardly helps, and neither do more snaps on the plays run most; and only about half of what practice shows comes true in games, whether plays are practiced polished or not (you found polish matters a lot against snaps tried in practice; against games I didn't see it, in two leagues).
- None of ND's three stops the climb by itself: each is worth well under a point a game, if anything, where inventing adds 24 (#840). The gap to the truth is 0.03 to 0.10 EPA a snap in most of these leagues, and the matrix closes more of it than borrowing does.
- NM, NS: half the defenses on a part, half off, in one league: `scratch/nd/half.ts` and `build_half.mjs` on branch `nd-scratch` (about a minute a season on one core).

## How 1d is judged, written down before any result

- **The truth:** in each aged league, its 30 most-run plays against all 33 calls, 160 snaps a matchup, on that league's rosters.
- **The film:** made from that truth plus luck, as many snaps as the league really has of each matchup, and a sixth of that (a staff's own games only).
- **Kept** when, in both leagues and at both amounts of film, its guess at a matchup is nearer the truth than classic's and the calls it leads to allow less.
- **In leagues (1d, 1c and 1b alike, written at 20:50 ET before any result):** four leagues (seeds 21 to 24), three more seasons each, half the defenses with the part and half without, then the halves swapped: 24 seasons. The difference in points allowed a game, with its error from the spread between seasons. "Shown" is more than twice the error. Under that it is kept only if the film says it is nearer the truth and the leagues don't say it is worse by more than twice the error.

## Questions for J

None yet.
