# Lane CV: zone coverage

- 20:36 Started. Item 13 built on `cv-zone_match`: zones that match, off by default.
- 21:10 Item 13 PR opened, waiting on #428 and CI. Item 14 (eyes and breaks) started on `cv-eyes`.
- 21:28 #445 reviewed twice (FAIL, three bugs fixed with tests, then PASS WITH NITS, nits fixed), main merged in after #428. Waiting on CI.
- 21:32 Item 14 built on `cv-eyes`; its PR opens when #445 is on main (no stacking). For TQ: poach, quarters and sink give up a few more 20+ gains with the lane on.
- 21:50 Item 14 reviewed (FAIL: the zones got a tell at the throw, a played man used up the jump, a flickering stick wiped the read), all fixed with tests; second look PASS WITH NITS, nits fixed. CI has about 150 runs waiting.
- Tried and dropped: tucking the widest underneath zone in when nobody is out there (boots went from 6.9 to 14.5 yards).
- Stretch, disguise: the engine already shows one shell and rotates (`defense.disguise`, `state.defense.look`) and AD's `ad_look.ts` moves the men; both play with these zones on (disguised every snap: 5.2 to 4.9 yards).

## Questions
- The engine's `defense.match.launchShift` (zones slide with a passer on the move) has never done anything: `launchShiftOf` looks for the passer in a list `eligibleOf` has already taken him out of, so the slide is always 0 (3.3 yards on a boot when he is in it). Fixing it for every game moves goldens. Recommendation: fix it with the next golden re-pin. Default taken: left alone; only this lane's switch slides.
