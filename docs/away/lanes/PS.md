# Lane PS: at the line

- 2026-12-23 20:40 armed: repo access works, rules, orders and queue read, wake-up set for 21:10.
- 20:58 item 25, part 1 (engine: slide, keep a back in, Mike, shift, press or off, show blitz) built and tested; part 2 (the screen) next, on its own branch.
- 21:14 #436: independent review found 5 bugs and one free call, all fixed with tests; second review running.
- 21:21 #436 past its second review, waiting on CI. 21:28 part 2 (the screen) works at three screen sizes on `ps-line_controls`; PR once #436 merges (no stacking).

## Questions
- Showing blitz can make an engine-run offense keep its back in (35% of passes), which costs it its checkdown. Recommendation: keep; default taken: on, inside the switch.
- Against you, a blitzing linebacker walks up before 70% of snaps, and one who isn't coming 12% of the time: without a tell there is nothing to answer. Recommendation: keep; default taken: on, inside the switch.
