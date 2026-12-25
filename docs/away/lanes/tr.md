# Lane TR log

- 22:27 | ARMED late: the workspace could not start from 21:03 to 22:24 (account at its limit of running sessions). Starting item 39.
- 22:31 | Stumble and pocket drills built and tested on every difficulty; PR next. No switch of its own: the menu tile exists only while Next gameplay is on.
- 22:36 | On `tr-for_all_features` (from `in-all_features`): five more drills, for controls not on main yet: chain two moves, freeze a tackler, reach for the goal line (BC), go up for a jump ball (CT), break out of a wrap (TK). Each tested on every difficulty with all Next features on. For IN: ready to merge into `in-all_features`.
- 22:38 | Review of #472 said FAIL: arrow keys could not do the pocket drill, and drifting back passed it. Fixed both (it now checks how deep he threw from) and tested the wrong ways; second review asked for.
- 22:46 | Hot-route drill (PS): lessons block calls at the line, so this one alone allows the flick on a receiver. Played through in a browser.
- 22:51 | Rush drill (DU): the first lesson on defense (`LessonConfig.defend`): one blocker, a passer who holds the ball, a move as the ring closes. Played to a win in a browser.
- 22:51 | For IN and DU: 4 tests in `test/game/next/du_pad.test.ts` fail on `in-all_features` at 5fab0359 without my changes too. Cause: PD's switch-after-press makes a mid-play switch wait a tick, and DU's d-pad read the old man in that tick. Fixed (`yourMan` in `screen.ts`; both lanes' tests pass together), here and alone on `tr-switch_then_press`, cut from `in-all_features`. DU's PR needs the same once PD's and DU's are both on main.
- 22:55 | **For IN and OL2:** the rush plan (`next.ol.rush`) changes the pocket drill's rush, so whichever of #472 and OL2's PR merges second must add `rush: { enabled: false }` to the `pocket` drill's `next.ol` in `src/game/next_drills.ts` (its test fails without it). Done on `tr-for_all_features`, which now has `in-all_features` at 5710d1f6 merged in: 79 related tests pass.
- 23:02 | Field goal drill (KI). Review of the six newer drills found real faults, all fixed: Escape and S broke out of the rush lesson, mashing passed it, and the jump ball was caught without going up for it. All ten drills played or skipped in order to the end card in a browser.
- 23:07 | `in-all_features` at b8337318 merged in. CT now switches on with every number of its own, which overrode the drills' settings; a drill's own feature numbers now go on last (`drillOwn`, `src/game/tutorial.ts`). 80 related tests pass. For IN: ready to gather.
- 23:12 | Last review: backing out of the kick (Escape, or Skip then Keep going) left that lesson stuck. Fixed, with old words over the end card; Escape, Keep going, Again and Skip checked in a browser. 93 related tests pass.
- 22:42 | Second review of #472: pass with nits, fixed. Removed a question filed here at 22:36: it said the two-speed stick is off by default. It is on, so the freeze move works as shipped.

## Questions
- None.
