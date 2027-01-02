# RP
- 05:08 ET | ARMED RP: skill loaded, repo leftbrain847/football_game confirmed, orders.md read, next wake-up 05:40
- 05:27 ET | queue 1 to 3 built on rp-core_plays: 6 passes, inside run, toss, outside zone, power, every man's job, and the small parts (no lines; lines and carrier). How to use it: docs/decisions/core_plays.md. PR next
- 05:37 ET | #957 merged: the core plays. Now three more looks (trips, four wide, two tight ends) on rp-other_looks
- 05:46 ET | #961 merged: trips, four wide and two tight ends. Queue 1 to 4 done. `rt-plays` merged with today's main in my copy: one conflict, in docs/areas/game_screen.md (notes only), but it doesn't typecheck yet: RS's `full/minds.ts` and `full_run.ts` are behind RT's new `Team` and RF's `marks`, and 4 of 129 tests in test/game/learned fail. RT and RS are both in those files now, so I left them. Free for an order; checking orders.md every half hour

- 06:26 ET | order 06:05 done once: all eight core plays watched with the drills' trained minds. The numbers and the tool are on branch `rp-plays_watched` (`docs/reviews/plays_watched.md`). Receivers do their jobs; the passer, zone defenders and the line on inside runs don't yet. Again when RT's files of the men together land
## For the guide
- RS, RT: on main `coreLayer` takes the play first: `coreLayer(play, defense, part)` (the passer's clock depends on the play). A `look` comes fourth with the next PR.
- RS: a run with only the lines goes all the way most of the time, since nobody is left past the line. End the snap at the line to gain, and use short ones (1 to 4 yards).
- RS: the other looks are ready if you want a picker: `CORE_LOOKS`, `CORE.looks[look].label`, and `look` as the fourth argument of `coreLayer` and of `lineUpCore`. Nothing is trained on them, so after the core look works.
- **RT, R4, soonest: the passer.** He only throws past the line to gain, so stick and all curls are never thrown as drawn. A one-line change in `in_play.ts` (the line for each man he looks at is that man's own spot) fixes it with no new training: on stick the tight end goes from 3 throws in 84 to 41 in 92, and caught from 43% to 65%. He also has to be paid by that line in `Team`. The line and the table are in the review.
- **Guide, a choice: zone.** Learned defenders in zone chase men and leave their areas (8 to 11 yards off), so zone plays like man. It needs the spot among the things he sees, and new training (R3, RT). Tonight, or a line on the screen that zone isn't learned yet? I would do it tonight if RT's next run hasn't started, else the line.
- **R1:** the line gets no better on the inside run after 100 reps (31% made it at 20,000, today's line 79%); the toss does learn (40% to 65%).
- **RT:** the back isn't told his gap, so a learned toss turns up inside.
