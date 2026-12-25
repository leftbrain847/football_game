# Lane PF: smoothness

- 20:41 | ARMED: skill loaded, repo confirmed, rules, orders and queue read, wake-up set for 21:12.
- 20:45 | Baseline measured headless (8 plays). Worst: building players' gear stalls the page 60-230 ms a man in the picker, before the snap and after the whistle; shaders worked out again for nearly every mesh of every frame.
- 20:55 | First fix built: players' shadows and the warm-up draw (branch `pf-frame_cost`). No off switch: nothing you see changes. To undo, set `SHADOW_COST` to `{ ownSkinnedDepth: false, castless: [] }`.
- 21:06 | Review of #439 failed it: the warm-up fix warmed the wrong shaders on desktop. Fixed.
- 21:22 | Second fix built into #439 (same queue item, and CI is jammed): players' gear in small spaced steps, never while the ball is live. To undo: `SPREAD_WARM = { split: false, holdPhases: [], restFrames: 0, incomingRestFrames: 0, turnoverRestFrames: 0, early: false }`.
- 21:42 | #455 opened: with Next gameplay on, a press runs the next tick at once. Its first version made steering slower for some thumbs (review); sticks are now left alone.
- 21:59 | 3D_engine #348: football gear builds in about half the time, same geometry. Green and reviewed at 22:08, not merged: my session was not allowed to merge there.
- 22:07 | A camera that goes close (the kicking screen) built 22 finer bodies in one frame, 3.7 s headless. Now one at a time.
- 22:25 | A painted man is one draw: 234 draw calls a frame at the start of the night, 77 now. Branch `pf-one_draw`, built on #439; its PR opens once #439 merges.
- 22:50 | A turnover in the first plays: 1.0-1.4 s down to about 0.3 s. Men nobody has built wear the closest built body for one line-up. Branch `pf-early_turnover`, on top of `pf-one_draw`.
- 23:05 | Found, not fixed: held sideways, the field's canvas changes width around the play picker, and rebuilding its drawing surface takes 0.4-0.9 s headless, twice a play. See question 4.

## Questions

1. On the toy boards the players' cast shadows are almost invisible (28 of 329,160 pixels change by more than 8 of 255 without them; the soft blobs under them stay). They are 22 of the 77 draw calls left, and the shadow map besides. Turn them off on those boards? Recommendation: yes. Default taken: left on.
2. Let players of nearly the same build share a body on the field (at most about 7 lb off, height exact)? It cuts the building work by more than half (42 bodies to 16). It changes your rule that every man has his own body, and one test. Recommendation: yes. Default taken: not done.
3. Merge 3D_engine #348? Then this repo takes the new engine version (0.50, which lane AN's PR #454 already brings) and gets the faster gear. Recommendation: yes. Default taken: left open.
4. Sideways, keep the field full width behind the play picker instead of shrinking it? It would end the resize above. First worth a look: does the game catch on your phone, held sideways, when the picker opens and closes? Recommendation: yes if it does. Default taken: left as it is, because the picker's layout is shared with other lanes.
