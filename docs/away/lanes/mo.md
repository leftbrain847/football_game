# Lane MO: movement animation

- 20:39 | armed: skill loaded, both repos attached with push access, orders.md read, next wake-up 21:10.
- 20:41 | item 21 started (weight in the run). 3D_engine branches from this lane start with `mo-fb_`, because older `mo-` branches there belong to another run.
- 20:57 | item 21, PR 1: how each man is drawn moving (branch `mo-weight`). Next: new clips in 3D_engine (`mo-fb_work_*`), then vendoring.
- For AN: `src/game/next/drawing.ts` is the switch list for drawing-only features; add your row there.
- 21:27 | #434 updated for #428; review found four faults, all fixed. CI queue is about 100 runs long.
- 21:29 | 3D_engine #342 (plant, brake, backpedal, pass-set clips, eyes on the ball) open; passer and catch clips on `mo-fb_passer`.
- 21:29 | **IN: take `mo-work`** (it contains #434 and items 21 and 22). It re-vendors 3D_engine from my branch, so typecheck after merging. Everything it draws is under Next gameplay, Movement.
  The PR waits for the 3D_engine PRs to merge, then pins the copy to 3D_engine main.
- 21:42 | `mo-work` reviewed twice, faults fixed; passer pocket movement and a ball that leaves with the hand added. Pushed for IN.
- 22:03 | 3D_engine #342 merged. #347 (passer and receiver clips) open, reviewed. #434 waits on one CI run (`app`).
- 22:03 | **IN: take `mo-work` again** (third review's faults fixed, main merged in), or simply `mo-for_all_features` (d5294f2: your build at 8abaf02 with it merged, conflicts settled, typecheck, tests and soak clean): steadier feet, catches that end when the play moves on, a windup that waits for the ball.
- 22:09 | 3D_engine #347 merged. #349 (quick steps: a turning man steps round instead of dragging his feet) open.
- 22:12 | fourth review of `mo-work`: a throw on the slide let the ball go early, fixed and tested through the field; no planted throw at a run. Quick steps wired in.
- 22:23 | #349 reviewed three times, fixed, waits on CI. #434 still waits on `app`. Next: vendor PR, then plants, throws, catches and eyes as one PR.
- 22:36 | 3D_engine #349 merged. #434 had a conflict with #444: main merged in, CI again.
- 22:52 | #477 (3D_engine copy from main) open, **held for J**: not behind a switch, though I can't see a difference (under 0.2% of pixels).
- 22:54 | `in-all_features` has all of it; 7,116 frames soaked clean there.
- 23:10 | fifth review: #477 and `mo-work` both pass with nits, fixed. **IN: `mo-for_all_features` (1d763f8a) is your build with the fixes**, soaked clean. #434 and #477 wait on CI. `mo-work` becomes a PR once both are in.
- 23:47 | #454 made #434 and #477 conflict: `main` merged into both, one push each, CI again (cancelling the replaced runs was refused). With #454 in, #477 no longer changes anything drawn with the switches off (every pixel identical); still held, since J was asked. `mo-work` is on current `main` too, 408 related tests pass.

## Questions

- **Q-MO1.** #477 updates the 3D engine copy, which players use with every switch off. Recommendation: merge. Default taken: held. To approve: "OK to merge football_game #477". The plants, throws and catches PR (`mo-work`) follows it.
