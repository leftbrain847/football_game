# Lane PP: teams practice a physics change

- 22:50 PT armed; design and build started from `trait_practice.md`.
- 23:15 PT built: the same nudged snap under the league's physics and the standard ones. First finds and nulls measured.
- 23:50 PT items 1 to 4 done on `pp-physics_practice`; numbers, misses included, in `docs/decisions/physics_practice.md`.
- 00:30 PT independent review of #568: the code passes; conflict marks I had left in a doc, a crash on passes that never land, and a missing test of saving, all fixed. #559 taken in.
- 01:09 PT #568 merged. `src/league/trait_practice.ts` is SP's now.
- 01:38 PT the guide's 00:50 order done: under a hurdle rule, practice trusted jumping in 5 of 12 leagues in season 1, 10 in seasons 2 and 3, 11 in season 4, 10 in season 5 (`docs/decisions/trait_practice.md`). Lane queue finished; idle wake-ups.
- 03:20 PT took the 01:48 order (speed, traction and weight changes teach nothing). Six leagues over three seasons running; trying a wider nudge, which costs no time.

## For the guide
- An older bug, not from this lane: with throw speed 5 yd/s or slower, or gravity near 0.02, a league game can stop with an error because a pass is still in the air when the play runs out of time (the review saw 8 of 8 games stop at throw speed 2). The dials allow those settings. It needs its own fix in the engine: a play that runs out of time should end. (With EB since 00:50.)
- What is still weak: a change that remakes every play (top speed, traction, weight) taught teams nothing in four seasons in the one league tried. More snaps would find more but cost more time before each season; no bar should drop for it.

## Questions for J
- Practice after a physics change is on as built, under the practice switch that was already on, because the queue asks for teams to practice. A league that changed no physics is untouched. Recommendation: keep it on. Default taken: on.
- Changing the size of the field is not practiced (a snap lined up on one field has no twin on another). Recommendation: leave it until you want a league like that. Default taken: said so in the decision.
