# Questions for J (overnight run, 2026-12-17)

One line per question: id · question · options · what the run would pick. The run never stops to ask in chat; it
writes here and moves on. J answers on the line (`Answer: ...`) and the next wake-up acts on it.

- A1 · J decided a beaten tackler counts as a broken tackle in league stats (2026-12-17). The change also moves
  injuries (`src/league/injury.ts` maps `brokenTackle` to a "missed" contact, so games resolve differently) and the
  play event stream (plays fingerprint, stepper logs). · Options: (a) accept both and re-baseline the games and plays
  fingerprints and stepper logs in a high-risk PR with independent review; (b) keep injuries unchanged by skipping
  move-sourced broken tackles in the injury code, re-baseline only the play-log goldens. · Run would pick (a), for
  consistency with open-field missed tackles in `yac.ts`, which already get the same injury roll.
  Answer (J, 2026-12-17 03:47 in chat): accept the play log, accept injuries, fix the animation (done in #341).
  Remaining: ANIM-2 (contactsOf keeps the move contact, any beat, per the same answer), then the engine PR with
  re-baselined goldens, high risk, independent review before merge.
- A3 · see PR #343: the new `incomplete.defenderId` changes the league fingerprint hashes. The fingerprint hashes the
  event JSON, so a new field alone moves it (not yet checked whether any result changes). · Options: (a) accept the new
  hashes; (b) keep the field out of the fingerprint. · Run would pick (a) if game results are unchanged.
  Answer (J, 2026-12-17 11:36 in chat): accept the new hashes caused by the incomplete event's new defenderId.
- A3-stamp · PR #343: the A3 hashes are re-pinned (plays, inputs, long; games unchanged), but `test/league/fingerprint.test.ts` "the play log engine version follows the fingerprint" fails: `PLAY_LOG.engineVersion` in `src/league/playlog.ts` is still `4bd72db0-be8a0ffe` (its test says it must move with the hashes). · Options: (a) re-pin the stamp to `992ce2fe-be8a0ffe` in #343 (same pin as the hashes); (b) leave #343 as a draft until you say. · Run would pick (a) only with your OK, since it is a test expectation the run was told not to update on its own. Answer: (pending)
- A3-review · PR #351 (head b178c54c) is green: app.yml test job passed on b178c54c, and the ablation in the PR body shows the play-log re-pin is caused by the engine stamp (the field alone leaves logs unchanged). NOT merged: the high-risk rule needs an independent review by a fresh agent, and this run had no way to start one (no agent-launch tool in the session). Options: (a) a fresh reviewer run checks the ablation and merges on PASS; (b) you merge after reading the PR body. Run would pick (a). Answer: (pending)
