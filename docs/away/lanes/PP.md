# Lane PP: teams practice a physics change

- 22:50 PT armed; design and build started from `trait_practice.md`.
- 23:15 PT built: the same nudged snap under the league's physics and the standard ones. First finds and nulls measured.
- 23:50 PT items 1 to 4 done on `pp-physics_practice`; numbers, misses included, in `docs/decisions/physics_practice.md`.

## For the guide
- #559 (SP) and this change both touch `src/client/league/learn.ts` and `src/league/store/rewind.ts`: whichever merges second takes main in; the lines do not disagree.

## Questions for J
- Practice after a physics change is on as built, under the practice switch that was already on, because the queue asks for teams to practice. A league that changed no physics is untouched. Recommendation: keep it on. Default taken: on.
- Changing the size of the field is not practiced (a snap lined up on one field has no twin on another). Recommendation: leave it until you want a league like that. Default taken: said so in the decision.
