# Log

One line per merge: time, PR, item, what it does.

- 15:52 #393 run files. 16:32 #394 guide takes over lane FG.
- 16:49 #395 FG1: main already kept the paint (since #391); a test now guards it.
- 17:02 #396 FG2: the d-pad's play picker, not wired yet. 17:13 #397 J's 16:42 answers.
- 17:33 #398 FG3: tests record exactly what tap sends. 18:29 #399 FG3: tap is the only throw.
- 18:40 #400 FG4 camera trio: open, HELD for J (changes test expectations), under independent review.
- 18:54 #401 log. 20:40 the private UAT page was rebuilt from main bfe3f95.
- Held for J, stacked in this order, each reviewed by a fresh Opus agent: #400 camera trio (pass with nits, fixed), #402 buttons into the pause menu (pass with nits, fixed), #403 thumb sides (pass with nits, fixed), #404 pre-snap camera (pass with nits; needs no OK of its own), #405 pre-snap d-pad (failed: a tap on a blank part of the route card could snap the ball; being fixed, second review to follow).
- 22:33 #400, #402, #403 (J's OK, 22:29) and #404 merged. 22:37 #406 log.
- 22:53 #407: every camera slider number is measured from one reference shot, whatever view is picked.
- #405, the pre-snap d-pad: review findings fixed in 63b13a4, CI green, second review running. Held for J.
- 23:28 #405, the pre-snap d-pad, merged on J's "Yes, merge 405" (second review passed). All six of J's items are on main. #408 log.
- 23:30 J opened the UAT: the first lesson at Medium was drawn from far off. Cause: the presets sat on the Auto framing, which refits to the men on the field. The #407 line above ("every slider number is measured from one reference shot") was wrong: the reference itself moved. #409 replaces it with one fixed camera; J on its test build, 23:46: "Camera's good now". Held for J's OK by number (changes test expectations).
- 2026-12-22 02:10 J: "Everything else is good to merge to main and ship." 02:19 #409 (fixed camera), #411 (hurry-up and spike), #412 (defense views) merged. 03:14 #413 (Oklahoma Run: beaten tacklers are done, long runs stop looping back) merged. The live page is rebuilt from that main.
- FG10 (missing HIKE in league games): not reproduced; about 38,000 line-ups through the league stepper, none refused. No code change.

## 2026-12-22, the reorganisation (plan: docs/decisions/reorg_2026_12_22.md)

- #419 New franchise: take over or bring your own team; every start opens on the rules. Merged 14:32.
- #420 Design without a franchise: plays, defenses, teams, rules; quick games ask before using changed rules.
- #423 Roster: one screen for every player and team, Stats / Ratings.
- #421 Film: reels outside leagues, one search (Count / Watch), Save to reel in the pause menu. First CI run red: a button after the whistle broke the rule that every button but the camera toggle is in the pause menu; the button went, the tests stayed.
- #422 Save a snap or a reel as a video.
- #424 The new tabs. J, 14:17: "OK to update ds.test.ts and sandbox.test.ts for the new layout and merge." Independent review: FAIL (a play added while the league sims was lost), fixed; second and third looks PASS. Merged at 3275a86.
- Rough edge: squash-merging a stacked base made the next PR conflict; #421 and #422 went in as merge commits so the stack stayed whole.
