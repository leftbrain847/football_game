# Overnight log (Haiku run, 2026-12-17)

One line per task: `id · DONE/BLOCKED/SKIPPED · PR · one sentence`. Queue: `docs/overnight/queue.md`.

A1 · BLOCKED · PR #338 (draft, not merged) · A beaten move emits brokenTackle; J's stats decision covers only league stats, but the golden shifts come from three other paths: `src/league/injury.ts` line 31 (a beaten tackler becomes a `missed` injury contact, which changes game results), the engine event stream in `engine/src/sim/moves.ts` (plays fingerprint and stepper play logs), and `src/game/motion_pick.ts` lines 177 and 433 (animation: move_anim, tackle_gap). Goldens not changed; needs J's call on the injury and event-stream effects. No ship-pr skill run for this (no merge). Correction: the earlier "Using skill: ship-pr" on this line was wrong; PR #339 (this log line's own PR) was merged without the ship-pr skill.
