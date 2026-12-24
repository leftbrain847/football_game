# Lane PS: at the line

- 2026-12-23 20:40 armed: repo access works, rules, orders and queue read, wake-up set for 21:10.
- 20:58 item 25, part 1 (engine: slide, keep a back in, Mike, shift, press or off, show blitz) built and tested; part 2 (the screen) next, on its own branch.
- 21:14 #436: independent review found 5 bugs and one free call, all fixed with tests; second review running.
- 21:21 #436 past its second review, waiting on CI. 21:28 part 2 (the screen) works at three screen sizes on `ps-line_controls`; PR once #436 merges (no stacking).
- 21:35 part 2 reviewed (PASS WITH NITS on cc8bd31); five of six nits fixed with tests, one left: past 45 degrees of camera turn a sideways swipe on defense still shifts the line sideways.
- 21:40 stretch built on `ps-hard_count`: tap your QB for a hard count. A man who jumps is over the line, and lane WX's flags call offside on him (checked with both together, 154 of 154).
- 21:42 for IN: `ps-gathered_for_in` is `in-all_features` (caf1a84c) plus `ps-hard_count`, conflicts settled, played in Chrome with everything on. It also puts back two `return`s the earlier gather dropped in screen.ts after a d-pad or man lift at the line.
- 21:42 for KI: `startReturn` (`sim/next/ki_return.ts`) reads `config.next.ki` without checking `next` exists, so a config saved before the slots throws; found in the gathered build.
- 21:52 `ps-defender_jobs` (on top of the hard count): flick one of your defenders to blitz him, drop him or give him the flat.
- 22:49 the last fixes on the hard count and the defender jobs reviewed: PASS WITH NITS on both (19513f06, 2e176fc9). Fixed since: a safety told to blitz stood still against a run; the log test now carries a hard count and jobs. Played 9 offense and 3 defense snaps in Chrome on the gathered build, no errors.

- 23:58 wind-down. #436 (head fd8125f0, reviewed) conflicts with `main` again (#429, #454, #473 and others; import lines, one draw call), left as it is. `ps-hard_count` and `ps-defender_jobs` (contains the hard count and #436) are pushed, no PR yet: one at a time after #436. For IN: `ps-for_all_features` is `in-all_features` plus this lane's one fix it lacks (a safety told to blitz comes from the snap on a run).

## Questions
- Showing blitz can make an engine-run offense keep its back in (35% of passes), which costs it its checkdown. Recommendation: keep; default taken: on, inside the switch.
- Against you, a blitzing linebacker walks up before 70% of snaps, and one who isn't coming 12% of the time: without a tell there is nothing to answer. Recommendation: keep; default taken: on, inside the switch.
