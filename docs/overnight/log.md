# Overnight log (Haiku run, 2026-12-17)

One line per task: `id · DONE/BLOCKED/SKIPPED · PR · one sentence`. Queue: `docs/overnight/queue.md`.

A1 · BLOCKED · PR #338 (draft, not merged) · A beaten move emits brokenTackle, but it shifts the league fingerprint, stepper, staff watch, move_anim and tackle_gap tests (all pass on main); goldens not updated, needs J's call. Using skill: ship-pr
A2 · DONE · PR #340 · The catch clip now follows where the ball meets the receiver (high, low, from behind or on the run, else at the ball), with interceptions the same and the tuck kept after each; the engine still reports a held height, so in-game picks stay speed-based until the catch point is recorded. Using skill: ship-pr
ANIM-1 · DONE · PR #341 · A juked or hurdled defender (move outcome beat) keeps his reaction when a brokenTackle names him in the same tick; the picker no longer sets fall for him, and a broken tackle with no same-tick beat still gives fall. Full local npm test: 3163 passed, 15 skipped (pre-existing).
B4 · BLOCKED · no PR yet (branch overnight/b4-board-cleanups pushed) · c9 two-point try test and line-change text config are in, c10 line 45 fixed and stale worktrees listed; not opened because 3 overnight PRs (338, 342, 343) were on CI at the cap, and full npm test was not run (4 vitest runs active). Ship with ship-pr when a slot frees. ship-pr: not run
