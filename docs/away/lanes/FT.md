# Lane FT: first ten minutes and slow phones

- 01:30 PT | started. Walked a new player on the built one-page game at 390x844, cleared browser: tutorial, title, a quick game, a new league, a whole season, the draft, the next season. Then again with the browser slowed 6x.
- 02:00 PT | #664: the live page sims in the background. #665: a background job that fails no longer waits forever (found by #664's reviewer; goes first).
- 02:24 PT | #670, held: words and the running lesson. 02:39 PT | #677, held: the Team page follows a season as it sims.
- 03:08 PT | #664 merged. #681: on a short phone (an iPhone in Safari) the play picker ran off the top and nobody could call a run.
- 02:50 PT | an independent review of `ft-learn_ahead` failed it twice over (a dead worker could hang the first game; a result learned before a trade could be kept). Both fixed and tested before any PR.
- 02:50 PT | waiting for machines to finish the open two: `ft-learn_ahead` (shorter waits, on top of #665) and `ft-play_names` (wrong names and dates).

- 04:05 PT | #665 merged. #677 green and waiting for J; #688, held: the page says it is loading. This PR is `ft-learn_ahead`; `ft-play_names` follows when #681 is in.

- 11:15 PT | J merged #625, #670, #677 and #688. Merged earlier by this lane: #664, #665, #681, #694. Last one open: this, #690.

## What a new player hits, worst first

| | What happens | Now |
| --- | --- | --- |
| 0 | Upright on a phone under about 760 px tall, PASS and RUN are off the screen: no run can be called | #681 |
| 1 | His first franchise game waits 35 to 41 s here, 1 to 2 minutes on a slow phone, and the page freezes 1 to 3 s at a time | #664 ends the freezes, `ft-learn_ahead` starts the work while he reads the Team page (37 s became 15 after 20 s of looking round, with one worker) |
| 2 | The running lesson snaps itself again and again after a miss | #670 |
| 3 | "Leave game" throws a quick game away in one tap | #670 |
| 4 | A season sims for minutes and the Team page stays at 0-0 with an empty schedule | #677 |
| 5 | Season over, and three places say week 19 is next; the saves list says Preseason in week 7 | `ft-play_names` |
| 6 | The play list calls plays by inner names ("Rb screen", "Pa post cross") and tells a sack on one as a loss | `ft-play_names` |
| 7 | The tutorial's Play button opens the menu; "Learning the new rules" on a league with none | #670 |
| 8 | Slow phone: about 2.5 s frozen while the players load, in the middle of the first lesson | 3D_engine (below) |
| 9 | Slow phone: the tap on an opponent froze 3.4 s | 2.4 s on `ft-learn_ahead` (one pair of runs) |
| 10 | Slow phone: 3 to 5 s of blank page before anything shows | #688 |
| 11 | A quick game offers 15 plays with nothing to say which to try first | not fixed: J's taste |

## Finds outside this lane

- **Touchdown catches count too many yards** (B4, or whoever re-pins next). A catch in the end zone is credited to where he caught it, not to the goal line: 13 yards from the 4. Over 16 simmed games, 52 touchdown throws were 2.5 yards too long on average, 8.5 at worst; runs are right (0.1). `applyStandard` in `engine/src/series/series.ts` should credit `yardsToGoal` on a touchdown, as the ruled path above it does. It moves every pinned league result, so I left it alone.
- **3D_engine:** loading the players spends about 40% of its time smoothing face shapes (`denoiseMorphs`), the same answer every time. Worked out once when the files are made, it would cost nothing on the phone.
- **WP:** I touched `src/client/franchise/season.ts` (#677) and one line of `hub.ts` (`ft-play_names`). Both are small; I will do the merging if they meet yours.
- The licence check does not look inside worker code, and no CI job builds the one-page file. Nothing is wrong today. Both are changes to checks, so they are J's.

## Questions for J

None.
