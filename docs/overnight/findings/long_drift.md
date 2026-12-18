# LONG golden fingerprint drift

Status: CLOSED. J accepted the drift on 2026-12-18 (it came from approved changes #284 and #241); the pin on main stands.

Base: origin/main 6bf2df80 pins `long: 'ef9563c3b25c85db3d5f2050200e559b'` (`test/league/fingerprint.test.ts` line 80). The measurements below were taken at 7eabc896, where origin/main computed `b433563e5dc9fd7204f5576405eb3663`. The 6bf2df80 value was not re-measured for this note (no test run in the summary PR).

## Question
This note first asked about the pin `0caf340dfc29199924341d74264b943c`, which the test file no longer holds. origin/main (7eabc89) computed `b433563e5dc9fd7204f5576405eb3663`. CI never runs `LONG=1`, so nothing failed.

## Where the pin came from
- `bf712e2` (PR #268, "every caller flips plays", 2026-12-11) set `long` to `0caf340d`. Verified: the LONG test passes at bf712e2.

## Where the value first moved
- `072081a7` (PR #284, "a play and its mirror are one play; defenses learn the offense's side", 2026-12-12) changed the computed long value to `b80a2249`. Verified by measuring its parent `f66bbe19` (computes `0caf340d`) and the commit itself (computes `b80a2249`).
- #284's commit message says: "games: 5a9ff9c2 -> 71040bee (plays, inputs unchanged; long not run in CI, left alone)". The long pin was not re-pinned. The PR's stated intent was that standard leagues play as before, and its re-pin covered only games, engineVersion and the stepper pins.

## Later movement (bisect, measured at each step)
- Values seen on the way to origin/main: `b80a2249`, `ae9e2f3e` (e.g. at 99a79d02, Film Room #325), then `b433563e` (origin/main).
- `cd1e0c27` (A7 "League: adaptive staffs audible at the line", #241, 2026-12-13) is the first commit computing `b433563e`. Its parent `99a79d02` computes `ae9e2f3e`. Verified both directly.
- cd1e0c27 turns audibles on by default (`GameSimConfig.audible`). Its diff touches no fingerprint file. Its decision note (docs/decisions/ai_audibles.md) says `games` moves and re-pins it, and does not mention `long`.
- `2af13620` ("Re-pin the golden fingerprints for AI audibles, A7 #241", 2026-12-13) re-pins games, engineVersion and the stepper parity pins. Its message says the other results are unchanged. It does not touch the long line, so `0caf340d` stayed in the file.

Caveat: intermediate values did not form a clean monotone chain in the bisect (ae9e and b433 alternate across a few commits). The first-change points above are verified by direct measurement, but I did not resolve every intermediate step of the non-linear history.

## Was it intended?
- The change that moved the number (audibles on by default, #241) is an intended behavior change, and its decision note expects the game results to move.
- Nothing intended a silent move: the test's own header says any change to the hashes means the simulation plays differently, and that long must be re-pinned with an approval. #284 and #241 both left long unpinned (the first explicitly "left alone"). The re-pin commit 2af13620 named games, engineVersion and the stepper pins, not long.
- Conclusion: the drift looks like an unapproved, unrecorded side effect of intended changes. It is the result of CI not running LONG, not of a decision to change the long results. Whether b433563e is correct needs J's call, since the audible and side-tendency changes were approved only for the games pin.

## Suggested next step (not done here)
Ask J whether to re-pin long to `b433563e5dc9fd7204f5576405eb3663` (one PR, high risk because it changes a golden) or treat the audibles as needing a fix. Option: run LONG in a scheduled job so this cannot drift silently again.

## Method
- Shallow fetch: depth 200 was not enough (the pin commit fell outside it). The main repo was deepened by 150 more commits (`git fetch --deepen=150 origin main`). Bisect worktree: /home/claude/football_game-bisect (detached at origin/main).
- Bisect 1: good bf712e2, bad origin/main, verified endpoints. Bisect 2: first-commit-computing-b433 with good 072081a7 and bad origin/main. Each step ran `LONG=1 PRINT=1 npx vitest run test/league/fingerprint.test.ts`.
