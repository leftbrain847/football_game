# RP
- 05:08 ET | ARMED RP: skill loaded, repo leftbrain847/football_game confirmed, orders.md read, next wake-up 05:40
- 05:27 ET | queue 1 to 3 built on rp-core_plays: 6 passes, inside run, toss, outside zone, power, every man's job, and the small parts (no lines; lines and carrier). How to use it: docs/decisions/core_plays.md. PR next
- 05:37 ET | #957 merged: the core plays. Now three more looks (trips, four wide, two tight ends) on rp-other_looks
- 05:46 ET | #961 merged: trips, four wide and two tight ends. Queue 1 to 4 done. `rt-plays` merged with today's main in my copy: one conflict, in docs/areas/game_screen.md (notes only), but it doesn't typecheck yet: RS's `full/minds.ts` and `full_run.ts` are behind RT's new `Team` and RF's `marks`, and 4 of 129 tests in test/game/learned fail. RT and RS are both in those files now, so I left them. Free for an order; checking orders.md every half hour

## For the guide
- RS, RT: on main `coreLayer` takes the play first: `coreLayer(play, defense, part)` (the passer's clock depends on the play). A `look` comes fourth with the next PR.
- RS: a run with only the lines goes all the way most of the time, since nobody is left past the line. End the snap at the line to gain, and use short ones (1 to 4 yards).
- RS: the other looks are ready if you want a picker: `CORE_LOOKS`, `CORE.looks[look].label`, and `look` as the fourth argument of `coreLayer` and of `lineUpCore`. Nothing is trained on them, so after the core look works.
