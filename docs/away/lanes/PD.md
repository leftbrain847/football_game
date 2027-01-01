# Lane PD: Learn to play

- 18:05 ARMED PD: skills loaded, push access confirmed, next wake-up 18:35.
- 18:48 #816 opened, held for J: moves in the lessons land on touch, a spin goes round the tackler, a move wins only in the last half second.
- 18:48 #817 opened, held for J: a card with a picture for every lesson and drill, four words at most in play, the right touch lit after a miss.
- 19:00 An independent review failed both. #816: a quick second move cancelled the first one's hit, and Two in a row needed the stick held. #817: one red check (a style value with no default). All fixed and pushed; no check or expected result changed.
- 19:10 Second reviews: both pass, small notes only.
- 20:17 and 20:20 #817 and #816 merged, each green, on J's OK of 19:44. Tested together before the second went in: 88 lesson, drill and move tests pass. The queue for PD is done; the questions below are still open.
- 22:40 ET, 12-31 | The guide's order of 21:35 taken up: the new learning with and without defenses that evolve. The bar was on the branch before any league was played.
- 00:58 ET, 1-1 | Done, results below: they don't help. They stay off.
- 01:00 ET | The guide's order of 00:55 started: defenses acting harder on what they know (`weigh`), on and off, build `bfdfd717`, seeds 21 to 24.
- 02:45 ET | Done, results below: fewer points on average, but not shown by the bar. This machine is free.
- 03:10 ET | The guide's order of 02:55 taken up: whole leagues at Coaches 1.5, for NS's table. Played with NS's script; its seed 11 and the start of 12 came out the same as NS's own to the last number.
- 04:10 ET | Done, the row is below. This machine is free.
- 05:15 ET | The guide's order of 05:10 taken up: the proposed setup in whole leagues, seeds 14 to 17, build `8a0030ee`.
- 06:45 ET | Classic played again here for seeds 15, 16 and 17, since NM found it drifts between builds after season 7. Then new as it ships on the same four seeds, for the 06:25 order.
- 07:35 ET | Done, results below. This machine is free.

## The proposed setup against classic and new as it ships (rows for NM's table)

**It climbs less than classic, and misses the bar.** One build, `8a0030ee`, for every league: 12 teams, ten seasons, seeds 14, 15, 16 and 17. Proposed: new as on main, the matrix off, offenses acting on their film too (`weigh.offense`), Coaches and Players 1.0. The bar was on the branch before any league was played.

| | Seasons 1-2 | Seasons 8-10 (14, 15, 16, 17) | Climb (14, 15, 16, 17) | Points a drive, late | New plays' share, late | Top play, late | Different plays at the end |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Classic | 43 | 66 (67, 63, 75, 61) | 24 (19, 22, 34, 20) | 3.11 | 81% | 33% | 54 (55, 54, 54, 53) |
| Proposed | 44 | 61 (65, 52, 60, 66) | 17 (12, 13, 20, 23) | 2.79 | 70% | 22% | 39 (37, 27, 41, 50) |
| New as it ships | 42 | 60 (57, 58, 67, 57) | 18 (6, 18, 28, 19) | 2.57 | 56% | 21% | 41 (39, 41, 38, 47) |

- **Against classic:** the climb is 6.8 points less, ± 3.6. The bar was 10, and more than twice the error. Three leagues climb less, one a little more.
- **Against new as it ships:** no difference to see, 0.7 less, ± 3.5. So these four leagues show neither a gain nor a cost in scoring from the two changes together. They can't see one under about 7 points.
- **Part of the gap to classic is fewer ideas:** new plays' share is 11 points lower and leagues hold 39 different plays against 54. It is not a clean win on scoring.
- **New plays are used more than in new as it ships:** 70% of late snaps against 56%, more in all four leagues.
- Scoring still climbs on all three.
- `weigh.offense` is a constant of this build, not a league setting, so the script turned it on for the run. Every team here learns by new, so it comes to the same thing.

Scripts and numbers: `scratch/pd/proposed/` on branch `pd-evolve_runs` (`table.py` prints this table).

## Coaches at 1.5, whole leagues (one row for NS's table)

Build `bfdfd717`, new learning as shipped but for the slider, 12 teams, ten seasons, seeds 11, 12, 13 and 2027. NX plays 1.0 and NM 2.0 on the same seeds.

| Coaches 1.5 | Seasons 1-2 | Seasons 8-10 | Each league (11, 12, 13, 2027) |
| --- | --- | --- | --- |
| Points a game | 41 | 63.1 | 46, 69, 66, 71 |
| The climb | | 22 | 3, 32, 21, 31 |
| Points a drive | 1.85 | 2.70 | 2.06, 2.70, 2.71, 3.33 |
| New plays' share of snaps | 2% | 62% | 40%, 72%, 60%, 77% |
| Top play's share | 24% | 20% | 13%, 24%, 21%, 23% |
| Different plays in the league, at the end | | 37 | 33, 36, 28, 49 |
| Teams' plays alike | 76% | 62% | 63%, 54%, 62%, 70% |
| Teams' defensive calls alike | 66% | 67% | 69%, 67%, 67%, 64% |
| Win shares, spread between teams | 20 | 19 | 16, 20, 21, 19 |

- **Scoring still climbs at 1.5,** in three leagues of four. League 11 hardly moved, and it is also the one with the fewest snaps on new plays.
- For NS's tables of seasons 6 to 8: seeds 11, 12 and 2027 come to 60 points a game, 2.58 a drive, new plays 51% of snaps, plays alike 60%, calls alike 68%, win shares 21 apart.
- No gap against 1.0 or 2.0 is claimed here: those rows are other lanes', to be set beside this one seed by seed.

Numbers: `scratch/pd/coaches15/` on branch `pd-evolve_runs`.

## Defenses acting harder on what they know (`weigh`), on and off

**It points the right way and misses the bar.** Build `bfdfd717`, new learning as shipped against the same with `weigh` off, seeds 21 to 24, ten seasons. The bar was on the branch before any league was played.

| | Seasons 1-2 | Seasons 8-10 (seeds 21, 22, 23, 24) | Climb | Points a drive, late | New plays' share, late | Different plays in the league |
| --- | --- | --- | --- | --- | --- | --- |
| `weigh` on (as shipped) | 41 | 61.8 (61, 59, 63, 64) | 21 | 2.58 | 63% | 41, 49, 28, 38 |
| `weigh` off | 41 | 66.9 (73, 67, 69, 58) | 26 | 3.00 | 69% | 39, 42, 38, 35 |

- **The bar:** at least 5 points a game fewer over seasons 8 to 10, and more than twice the standard error. **What came:** 5.0 fewer, ± 3.7. Big enough, not steady enough: three leagues had 6 to 12 fewer, one had 5 more.
- **Not bought by poorer offenses,** by the limits set beforehand: new plays' share is 6 points lower (the limit was 10), and leagues hold as many different plays on average (39 each way).
- Points a drive, shown but not the measure: 0.42 fewer, ± 0.15.
- **Read with NX's paired test** (3.3 ± 0.7 fewer in one season): that it helps within a season is shown there. That it lasts ten seasons is likely, not shown.
- Scoring still climbs 21 points with it on. It doesn't settle scoring.

Scripts and numbers: `scratch/pd/weigh/` on branch `pd-evolve_runs`.

## Defenses that evolve, with and without

**They miss their bar, so they stay off.** Build `8896ec1e` for every league here (before honest practice, #846, and before defenses act harder on what they know, #866). 12 teams, 10 games each, ten seasons, each seed played twice with only that switch different.

| | Seasons 1-2 | Seasons 8-10 | Climb (seeds 11, 12, 13, 2027) | Points a drive, late | New plays' share, late | Different plays in the league |
| --- | --- | --- | --- | --- | --- | --- |
| New | 41 | 60.8 | 20 (17, 14, 17, 30) | 2.72 | 66% | 64, 45, 60, 65 |
| New, defenses evolve | 42 | 64.6 | 22 (22, 28, 13, 26) | 2.67 | 70% | 72, 50, 58, 103 |

- **The bar:** at least 5 points a game fewer over seasons 8 to 10, and more than twice the standard error. **What came:** 3.8 more, ± 4.2. Two leagues were worse (by 7 and 14), two a little better (3 and 2). So it doesn't help that anyone can see, and four leagues can't say it hurts.
- **Staffs did use it.** They drew up and kept 24 to 32 new defenses a league, about 5 a book of 20, and those were a quarter to nearly half of the snaps called from the books.

**The tighter test:** season 11 of those four leagues, the same men, books and schedule, three draws each, 60 games a playing. Points a game:

| | Seeds 11, 12, 13, 2027 | Against the coordinator's own calls |
| --- | --- | --- |
| Books as they are | 63, 73, 65, 75 | 3.0 fewer, ± 2.2 |
| Only the starting defenses in them | 66, 71, 62, 79 | 2.4 fewer, ± 0.7 |
| No book, the coordinator's own calls | 68, 73, 64, 83 | |

- It misses its bar too (more than twice the error). So: **not shown to help in the same season either**, and nothing says the defenses themselves are bad.
- A lead, not a result, since the bar didn't name it: **the starting set alone** gave up fewer points in all four leagues. The defenses drawn up since added nothing to see on top of it (0.6 fewer, ± 1.8).
- Why whole leagues then score no less is not answered. Offenses answering over ten years, and leagues simply drifting apart, are both guesses.
- All of this is from before #866. With the coordinator's own calls better, a book has more to beat.

Scripts and every league's numbers: `scratch/pd/` on branch `pd-evolve_runs`.

## For the guide

- Answered 02:55 ET, no more `weigh` seeds. (If more on `weigh` is worth it, seeds 25 to 28 on the same build are the obvious next four (about 1 hour 45). Not started: adding leagues until a bar is met is how a bar stops meaning anything, so it should be your call, with a bar for all eight.)
- `Hud.coveredTop()` reads the see-through HIKE layer, not the top row, so it always answers "the whole screen". Only the lessons' camera reads it, capped at half. Left alone: fixing it moves the lessons' framing.

## Questions for J

1. **Real timing in the running lesson?** With each move's own best moment (truck and stiff-arm the last 0.3 s), a flick at 0.45 s would fail for all but the juke. Existing tests say it must win. Recommendation: play #816 first. Default taken: the last half second wins for every move.
2. **The real game's moves.** A won truck or stiff-arm there also lands at the end of the tackler's reach, all in one step, and a won spin has no way round him. They need the same setting (`moves.touch`) turned on in games. That moves league results, so it needs several leagues measured first (points, yards a carry, broken tackles) and pinned results re-made. Recommendation: its own step, after the new learning is settled. Default taken: not touched.
3. **Hints in real games** the same way (four words, beside what they are about)? Recommendation: yes, once you like #817. Default taken: not built.
