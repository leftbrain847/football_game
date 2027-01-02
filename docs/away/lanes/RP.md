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
- 08:33 ET | `rt-round_two` at 7a3dbbd38 played (its retrained drill minds; the men together aren't in yet): all eight plays, upright and sideways, 0 page errors, every snap ended; and measured, 120 to 150 snaps a cell, seed 1. Findings first below
- 08:51 ET | main with the back's drill mind put back (`rt-back_keeps_his_drill`) and the still camera: played upright and sideways (mesh, stick, both runs), 0 page errors; every man stays in the picture. Measured for the brief, below. Round two again when RT's run is in (about 09:10)
- 09:22 ET | #994 (merged 09:29): the tool and what it found on main. Round two at 491306588 measured the same way (150 snaps a play, defense and stage, seed 1): table first below. Phone walk and its brief lines next
- 09:26 ET | round two at 491306588 walked at phone size, upright and sideways, all eight plays at 20,000: 0 page errors, every snap ended, everyone in the picture, and the line about zone not being learned is gone
- 10:14 ET | measured #995 on 3rd & 4, since the page opens there now: passes climb step by step and the passer finds the right man. Brief lines below replaced
## For the guide
- **Guide, for J's page (10:28): build from `rp-round_two_on_main` (0581e784b)** unless RT has merged main into `rt-round_two` by then. It is `rt-round_two` at 3823cd73f with main merged in, nothing else: the only code that differs is #996, which opens the full play on 3rd & 4, where learning shows. Checked: merges clean, typechecks, opens on 3rd & 4 and plays a snap upright and sideways with no page errors, and `VITE_LEARNED_LAB=1 npm run build:demo` builds (9.8 MB). `rt-round_two` itself is untouched and still opens on 1st & 10. The branch is only for the page: no PR, don't merge it; #995 stays the PR.
- **Lines for the brief, round two (#995), final 10:14. Measured again on 3rd & 4, which is how the page now opens (#996); these replace my earlier ones.**
  - **Try first:** Full play, Four verticals, no lines, zone, as it opens on 3rd & 4. Offense on Empty, then 100, 1,000, 5,000, 20,000, Full; Defense on Today's AI. Phone sideways: upright the men are very small. "Try 100" gives the numbers.
  - **What he should see,** offense learned, six passes together, zone, 150 snaps each:

    | | Empty | 100 | 1,000 | 5,000 | 20,000 | today's AI |
    |---|---|---|---|---|---|---|
    | Yards a snap | 0 | 1 | 5 | 5 | 9 | 12 |
    | EPA a snap | -1.12 | -0.95 | -0.21 | -0.05 | 0.67 | 0.79 |
    | Four verticals, yards | 0 | 1 | 6 | 5 | 12 | 12 |

    Against man the same climb, to 0.40 EPA (today's AI 0.67).
  - **Second:** Outside toss, only the lines, everyone learned: makes it 0, 27, 71, 33, 72% from empty to 20,000, and runs it wide as drawn.
  - **On 3rd & 4 the passer throws the play:** at 20,000 his first man is the slot man on shallow cross and four verticals, and the tight end on Y-cross and all curls. On stick it is still the right wide man (103 of 149).
  - **What will look wrong:**
    - **5,000 reps is the weak setting for runs:** everyone learned, the inside run makes it 7% and the toss 33%. On 1st & 10 a learned back can stand behind his line there (RS saw it too).
    - The inside run drifts wide at 1,000 and 20,000 reps (crosses 5 to 8 yards right, drawn at 2).
    - On 1st & 10 the passer goes back to the wide men, and the passes climb less.
    - Learned defenders don't get better step by step: 51 yards a snap given up empty, 21, 21, 25, then 17 at 20,000 (today's AI 12). Zone looks like zone only at 20,000.
    - With all 22 on, learned runs go about nowhere.
    - Receivers round off their corners: J's rule, a goal and never how.
  - One training seed.
- **Round two (491306588) against main, 09:22, for RT's table and the guide:**
  - **Passes, offense learned, today's defense: a little better.** Yards a snap, zone / man: 1,000 reps 6.4 / 5.8 (main 5.9 / 4.4), 5,000 5.5 / 4.5 (5.4 / 3.8), 20,000 9.3 / 7.4 (8.4 / 7.4). Receivers are nearer their spots (5,000: nearly all under 2 yards).
  - **Zone: learned, at 20,000 only.** There they are 4 to 5 yards from the middle of their area at 2 seconds (main 7 to 8, today's AI 3 to 5) and give up 18.7 yards a snap (main 19.7); in man 16.6 (main 21.1). At 1,000 and 5,000 they are still 7 to 9 yards off, and **at 5,000 zone is worse than main: 28.4 yards a snap (19.9), a touchdown on 34% of snaps (16%).** So the screen's word that zone is learned is only true at the top of the dial.
  - **The back still leaves the inside run at 1,000 and 20,000,** even paid for his gap. Offense learned, lines only, 4 yards to gain:

    | | Inside run made it | Crosses, yards right (drawn 2) | Toss made it | Crosses (drawn 11, today's AI 5.4) |
    |---|---|---|---|---|
    | 1,000: trained together / drill's mind | 44 / 44% | **6.2** / 3.5 | 49 / 41% | 9.3 / 4.1 |
    | 5,000 | 25 / 39% | 2.5 / 1.5 | 55 / 45% | 9.4 / 5.5 |
    | 20,000 | 31 / 13% | **7.1** / 2.4 | 57 / 19% | 12.9 / 4.4 |

    All 22, same story: trained together he crosses at 9.0 and 6.0 on the inside run. His toss, though, is now the toss as drawn. **By the 09:08 standard (is it the play that was called) the drill's mind should stay,** and the price is that both runs fall off at 20,000. If RT can pick by stage, the 5,000 back trained together is the one that runs both plays right.
- **Lines for the brief, if J gets main (08:51; round two's version follows):**
  - **Try first:** Full play, Four verticals, no lines, zone. Set Offense to Empty, then 100, 1,000, 20,000 on Full, and leave Defense on Today's AI. Hold the phone sideways: upright the men are very small with everyone in the picture. "Try 100 snaps" shows it in numbers.
  - **What he should see,** six passes together, 100 snaps each: 0 yards a snap empty (nobody moves), 1 at 100 reps (5 in 6 never thrown), 6 at 1,000, 5 at 5,000, 8 at 20,000. Four verticals: 0, 0, 7, 6, 11.
  - **What will look wrong:**
    - 5,000 reps is no better than 1,000, on passes and runs.
    - Runs peak early: with only the lines and 4 yards to gain, the inside run makes it 0, 24, 35, 33, 15% of the time from empty to 20,000, the toss 0, 29, 42, 34, 28%. Today's AI 77 and 83%.
    - With all 22 on, learned runs go nowhere at any setting (about 0 yards).
    - The passer throws to the wide men and hardly ever to the short ones, so stick and mesh don't look like stick and mesh. Receivers run straight to their spot and round off the corners: that is J's own rule, a goal and never how.
    - Defenders in zone follow men. The page says so.
  - One training seed for all of this.
- **Round two as it stands at 08:33** (drill minds only, against the 06:40 drills on main):
  - **Better: the routes.** At 5,000 reps receivers are 0.1 to 1.6 yards from their spot when due on mesh, stick and all curls (were about 1 to 2). And the dial shows: at 100 reps they are 4 to 17 yards off and half to two thirds of passes are never thrown.
  - **Better: covering.** In man, a 20,000-rep defender is about 2 yards from his man at 2 seconds (was 2.5 to 4.5). In zone, today's offense scores a touchdown on fewer snaps: stick 14% (was 28), shallow cross 10% (was 32), mesh 6% (was 11). No better on four verticals (15%) and all curls (18%).
  - **Worse: runs, and worst at the top of the dial.** Everyone learned, 4 yards to gain, lines only: inside run made it 36, 24, 25, 22% at 100, 1,000, 5,000, 20,000 reps; toss 33, 41, 25, 15%. Today's AI 77 and 83%. On the phone the 20,000-rep back stands behind the line until he is tackled ("Stand" is his best choice, every choice below 0). J will turn this dial first and see it go the wrong way. He does keep to the play: he crosses at 0.6 to 3.9 yards on the inside run, not 9.
  - **R3, RT: Y-cross at 20,000.** The tight end wanders at the line for 1 to 1.5 seconds ("broke away", "crossed his face") before he goes, and is still about 20 yards from his spot when due (on the 9 of 240 snaps not thrown by then); 3 yards at 5,000. So early, his choices are all worth about the same (0.82 to 0.85).
  - **RT, one line:** `ZONE_TAUGHT` is still `false` there, so the page tells J nobody has learned to guard an area. In round two they have.
  - The passer still throws to the right wide man most (stick: 183 of 218 throws at 20,000). Same as before.
- **#987 merged with the back's file in it**, so on main a learned inside run goes wide (see below). If J gets main and not round two, take `tackle` out of `full/trained.ts`: one line, and the blockers' file stays. RT's file, so RT's or the guide's call.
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
