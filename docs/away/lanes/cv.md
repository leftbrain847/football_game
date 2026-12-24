# Lane CV: zone coverage

- 20:36 Started. Item 13 built on `cv-zone_match`: zones that match, off by default.
- 21:10 Item 13 PR opened, waiting on #428 and CI. Item 14 (eyes and breaks) started on `cv-eyes`.
- 21:28 #445 reviewed twice (FAIL, three bugs fixed with tests, then PASS WITH NITS, nits fixed), main merged in after #428. Waiting on CI.
- 21:32 Item 14 built on `cv-eyes`; its PR opens when #445 is on main (no stacking). For TQ: poach, quarters and sink give up a few more 20+ gains with the lane on.
- 21:50 Item 14 reviewed (FAIL: the zones got a tell at the throw, a played man used up the jump, a flickering stick wiped the read), all fixed with tests; second look PASS WITH NITS, nits fixed. CI has about 150 runs waiting.
- Tried and dropped: tucking the widest underneath zone in when nobody is out there (boots went from 6.9 to 14.5 yards).
- Stretch, disguise: the engine already shows one shell and rotates (`defense.disguise`, `state.defense.look`) and AD's `ad_look.ts` moves the men; both play with these zones on (disguised every snap: 5.2 to 4.9 yards).
- 22:00 #445 went red on the areas check (game screen notes missing for the switch); notes added, main merged, one push.
- 22:15 Extra item on `cv-plaster`: zones slide with a passer on the move and plaster their men (boots 5.8 to 4.5 yards). First review FAIL (the charge read the live passer, and leaned off him), fixed with tests. TQ's worst habit (slants to the slot at 2.5 s) is 43 yards off, 13 on, six zone calls.
- Tried and dropped: the man who has the target chasing the ball past his range (no measurable change once the rest was in).
- 22:33 Pushed `cv-for_all_features`: this lane's finished work as one commit on lane IN's branch, for the test page.
- 22:52 Third review of `cv-plaster` FAIL (men let go of a deep receiver with the ball in the air), fixed; the goal line leaked with the switch on (two deep 42% touchdowns against 37%), fixed.
- 23:10 Last review of `cv-plaster`: PASS WITH NITS, nits fixed. It carries item 14 and boots as one PR, because the last fixes run through both; it opens when #445 is on main.
- Watched it in the real page (390x844, quick play): no errors, the safeties move 3 to 4 yards with the drift.
- Can't cancel superseded CI runs from here (403).
- 23:25 #445 (item 13) merged as b2a54891, every run on its head green. `cv-plaster` (item 14 and boots) brought up to main and its PR opened.

## Questions
- The engine's `defense.match.launchShift` (zones slide with a passer on the move) has never done anything: `launchShiftOf` looks for the passer in a list `eligibleOf` has already taken him out of, so the slide is always 0 (3.3 yards on a boot when he is in it). Fixing it for every game moves goldens. Recommendation: fix it with the next golden re-pin. Default taken: left alone; only this lane's switch slides.
- Should the screen show that your drift moves the zones (a short cue or a line in Learn to play)? Recommendation: yes, a lesson line once the switch is on by default. Default taken: nothing drawn.
