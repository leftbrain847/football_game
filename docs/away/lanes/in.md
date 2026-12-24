# Lane IN

- 20:34 armed; first push `in-lane_start`.
- 20:37 private test page created (setup only, nothing new on); the publish path works.
- 20:45 `in-all_features` is up with `tools/next_play/`: `gather.sh` (merges lane branches one at a time, undoes any that conflict or fail typecheck or their tests), `build.sh` (page with dev hooks), `play.mjs` (plays quick game, defense, Oklahoma Run, franchise and Learn to play headless at 390x844 and 844x390). Baseline: 30 plays, no errors.
- 21:14 merged #428 (every run on its head green). 21:13 J made IN acting guide.
- 21:16 #428's squash made every lane PR conflict falsely; tested a clean fix on all 18 and posted it on 16 PRs (the others had already moved) and in the orders PR (#447).
- 21:28 CI runs can't be cancelled from here (403), so outdated runs hold their places in the queue.
- 21:42 `fuzz.mjs`: with everything off, 300 snaps equal `main` tick for tick; each of 13 ready features alone and all together: no exception, no NaN, every play ends, repeatable. Watch: OL alone takes scripted passes from 6.8 to 11.7 yd (one 300-snap sample; TQ to measure).
- 21:43 first real test page, build f65c9048, a private artifact. 57 plays in five modes at both sizes, no errors; the one stop was the script not taking an extra point.

## Questions

None yet.
