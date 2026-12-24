# Lane IN

- 20:34 armed; first push `in-lane_start`.
- 20:37 private test page created (setup only, nothing new on); the publish path works.
- 20:45 `in-all_features` is up with `tools/next_play/`: `gather.sh` (merges lane branches one at a time, undoes any that conflict or fail typecheck or their tests), `build.sh` (page with dev hooks), `play.mjs` (plays quick game, defense, Oklahoma Run, franchise and Learn to play headless at 390x844 and 844x390). Baseline: 30 plays, no errors.
- 21:14 merged #428 (every run on its head green). 21:13 J made IN acting guide.
- 21:16 #428's squash made every lane PR conflict falsely; tested a clean fix on all 18 and posted it on 16 PRs (the others had already moved) and in the orders PR (#447).
- 21:28 CI runs can't be cancelled from here (403), so outdated runs hold their places in the queue.
- 21:42 `fuzz.mjs`: with everything off, 300 snaps equal `main` tick for tick; each of 13 ready features alone and all together: no exception, no NaN, every play ends, repeatable. Watch: OL alone takes scripted passes from 6.8 to 11.7 yd (one 300-snap sample; TQ to measure).
- 21:43 first real test page, build f65c9048, a private artifact. 57 plays in five modes at both sizes, no errors; the one stop was the script not taking an extra point.
- 22:11 asked every lane for a branch made on top of the gathered build; 23 lanes sent one. That worked far better than settling their conflicts here.
- 23:08 second test page, build b8337318. 23:46 last one, build 99dd8e6d: 26 gameplay switches plus sound, big hits and vibration, all on. Fuzz: everything off equals `main` tick for tick over 200 snaps; each feature and all together hold up. 50 plays in five modes at both sizes, no page errors.
- Known in the gathered build: `ps_line.test.ts` "a config saved before the slot existed" fails (other lanes read `config.next` unguarded); `ki_screen_run.test.ts` waits 4 s for a result that now takes longer. Tests that turn every feature on had to be narrowed there (PT, AO).
- Merged as acting guide: #428, #437, #449, #444, #447, #473, #458. Lanes merged #432, #450, #461, #464, #442, #445, #439, #454.
- **#461 and #464 changed a test already on `main` (one case each, from earlier tonight) and were merged by their lanes without J's OK**; #461 three minutes after I marked it held.
- Merges close together cancel each other's full run on `main`. Checked here at 5091a025: typecheck, the engine and game tests and the fingerprint pass.
- 22:25 to 22:40 lost: my test script ran the whole suite when a merge changed no tests.

## Questions

- IN-1: keep `tools/next_play/` (gather, fuzz, play) on `main` for the next run? Recommended yes, as its own PR. Default taken: it stays on `in-all_features`.
