# Overnight log (Haiku run, 2026-12-17)

One line per task: `id · DONE/BLOCKED/SKIPPED · PR · one sentence`. Queue: `docs/overnight/queue.md`.

A1 · BLOCKED · PR #338 (draft, not merged) · A beaten move emits brokenTackle, but it shifts the league fingerprint, stepper, staff watch, move_anim and tackle_gap tests (all pass on main); goldens not updated, needs J's call. Using skill: ship-pr
A2 · DONE · PR #340 · The catch clip now follows where the ball meets the receiver (high, low, from behind or on the run, else at the ball), with interceptions the same and the tuck kept after each; the engine still reports a held height, so in-game picks stay speed-based until the catch point is recorded. Using skill: ship-pr
ANIM-1 · DONE · PR #341 · A juked or hurdled defender (move outcome beat) keeps his reaction when a brokenTackle names him in the same tick; the picker no longer sets fall for him, and a broken tackle with no same-tick beat still gives fall. Full local npm test: 3163 passed, 15 skipped (pre-existing).
A8 · DONE · PR #342 · Pass target discs (dot disc, ring, glow) fade with the passing game level via guideOpacity in the difficulty config: full at Rookie, gone at Hall of Fame, on your pass only. Using skill: ship-pr
A5 · DONE · PR #344 · Trade for him greys out with "Simming: stop it to trade" while the sim runs and re-enables when it stops; the hang was the hub's tradeFor guard toasting on a button that stayed enabled. Using skill: ship-pr
