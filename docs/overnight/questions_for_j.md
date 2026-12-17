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
