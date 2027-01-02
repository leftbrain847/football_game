# RP
- 05:08 ET | ARMED RP: skill loaded, repo leftbrain847/football_game confirmed, orders.md read, next wake-up 05:40
- 05:27 ET | queue 1 to 3 built on rp-core_plays: 6 passes, inside run, toss, outside zone, power, every man's job, and the small parts (no lines; lines and carrier). How to use it: docs/decisions/core_plays.md. PR next
- 05:37 ET | #957 merged: the core plays. Now three more looks (trips, four wide, two tight ends) on rp-other_looks
- 05:46 ET | #961 merged: trips, four wide and two tight ends. Queue 1 to 4 done. `rt-plays` merged with today's main in my copy: one conflict, in docs/areas/game_screen.md (notes only), but it doesn't typecheck yet: RS's `full/minds.ts` and `full_run.ts` are behind RT's new `Team` and RF's `marks`, and 4 of 129 tests in test/game/learned fail. RT and RS are both in those files now, so I left them. Free for an order; checking orders.md every half hour

- 06:26 ET | order 06:05 done once: all eight core plays watched with the drills' trained minds. The numbers and the tool are on branch `rp-plays_watched` (`docs/reviews/plays_watched.md`). Receivers do their jobs; the passer, zone defenders and the line on inside runs don't yet. Again when RT's files of the men together land
- 06:49 ET | the plays watched again on main's drills and files: receivers, zone, line and back as before; the passer no longer throws at 0.2 s or holds it to the clock. One thing I told RT and R4 was wrong on the new files: corrected below and in the review
- 07:14 ET | ready to judge round one: the watcher runs on main, and a phone page plays the eight plays upright and sideways. First look with the drills' minds (stick, toss, mesh, Y-cross, inside run upright; mesh, all curls, inside run sideways): 0 page errors, every snap ended
- 07:30 ET | round one isn't on main yet, so nothing to judge. Meanwhile RP trains **seed 3** of RT's round one (`rt-round_one` at 1203583ab, his settings untouched), all four stages, for his table. Nobody else needs to
- 07:56 ET | seed 3 finished on RT's 07:25 settings; RT has since cut the learning steps (`rt-round_one`, rate 0.0002), so RP is training seed 3 again on those and will score both with his bench. Files on branch `rp-seed3` when done, about 08:20
- 08:14 ET | seed 3 of round one done: files and scores on branch `rp-seed3` (`docs/away/seed3/README.md`). It agrees with RT: the blockers and the back get better on the small run test (20,000, full, v today's AI: 0.56 EPA a snap against -0.36), everyone else doesn't. Next, from 08:45: `rt-round_two` at phone size, all eight plays
- 08:19 ET | round one (#987) judged on its branch, runs, 150 snaps a cell: see the first line for the guide
## For the guide
- **RT, guide, before #987 merges (08:19): leave the back out of it, ship the blockers only.** The back's new mind reaches the line more often by not running the play. With only the lines on the field nobody is out wide, so he runs round everyone. Everyone learned, zone, 4 yards to gain, full assignment:

  | | Made it: drills' minds | Made it: #987 | Where he crosses the line, yards right of the ball: drills' | #987 |
  |---|---|---|---|---|
  | Inside run, 1,000 | 28% | 42% | 2.8 | 5.2 |
  | Inside run, 5,000 | 33% | 39% | 2.3 | 9.2 |
  | Inside run, 20,000 | 23% | 39% | 2.2 | 9.7 |
  | Toss, 5,000 | 43% | 42% | 5.8 | 16.7 (out of bounds on 35 of 150) |
  | Toss, 20,000 | 35% | 50% | 5.4 | 11.4 |

  Today's AI crosses at 1.4 and 5.4. J would see an inside run turn into a sweep. With all 22 on the field it gains nothing either (inside run, 20,000: -0.72 EPA a snap against -0.85; 0 yards both). The back's file alone does all of this; the blockers' file alone keeps the run inside (2.1 to 2.9) and makes it 32, 36 and 22%, about what the drills do. My seed 3 and the bench scores I sent at 08:14 couldn't see this: they only count points. Round two tells the back his gap, which is the real cure: please check where he crosses there, not only the score.
- **For the brief, all 22:** learned runs don't work yet at any stage. Inside run and toss gain about 0 yards and cross the line in about 1 snap in 3; today's AI gains 7 to 10. The small run test is the one to show.
- RS, RT: on main `coreLayer` takes the play first: `coreLayer(play, defense, part)` (the passer's clock depends on the play). A `look` comes fourth with the next PR.
- RS: a run with only the lines goes all the way most of the time, since nobody is left past the line. End the snap at the line to gain, and use short ones (1 to 4 yards).
- RS: the other looks are ready if you want a picker: `CORE_LOOKS`, `CORE.looks[look].label`, and `look` as the fourth argument of `coreLayer` and of `lineUpCore`. Nothing is trained on them, so after the core look works.
- **RT, R4: the passer, corrected at 06:49. Don't take the one-line change I gave at 06:26.** That was measured on the 05:57 files. On main's newer passer it spreads the ball but gains fewer points (everyone learned, full assignment: -0.17 EPA a snap against -0.01) and completes no more (43% both). What does hold: he looks past the line to gain, so stick's tight end gets almost no throws. Only practicing together, paid for a completion to an open man, should change that.
- **Guide, a choice: zone.** Learned defenders in zone chase men and leave their areas (8 to 11 yards off), so zone plays like man. It needs the spot among the things he sees, and new training (R3, RT). Tonight, or a line on the screen that zone isn't learned yet? I would do it tonight if RT's next run hasn't started, else the line.
- **R1:** the line gets no better on the inside run after 100 reps (26% made it at 20,000, today's line 79%) and little on the toss (49% to 59%, today's 82%).
- **RT:** the back isn't told his gap, so a learned toss turns up inside.
- **RS, seen on the phone page, small:**
  - The game's shouts still come up and talk to a player who isn't there: "STUFFED" in red beside a green "FIRST DOWN", "HE STAYED HOME" on an inside run. Turn them off in the full play.
  - Upright, the card covers the left half of the result ("FIRST DOWN", the gain). Hide the card at the whistle, or put the result under it.
  - The yellow line on the card isn't always the longest (to the spot 0.74 while bend away is 0.75). That is how he decides between near-equal things, but J will read it as a bug. One line on the card: "Near-equal choices: he mixes, and tends to keep going".
  - After a learned back passes the line to gain he stops and stands there until the play dies (RK's 07:10 cause).
