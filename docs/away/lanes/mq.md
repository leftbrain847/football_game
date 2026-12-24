# Lane MQ log (running quarterback, item 34)

- 22:05 ET | Armed late: the workspace could not start until 22:03 (account at its limit of running sessions).
- 22:20 ET | Item 34, part 1 (escape lanes, throw or go, slide, sideline) built. Next: spy and contain, then designed draws and sneaks.
- 22:32 ET | #469 reviewed (pass with nits, all fixed). Spy built on `mq-spy_contain`; its PR opens once #469 merges, because lanes don't stack.
- 22:37 ET | Spy review: FAIL, he could reach the passer but never sack him. Fixed (he joins the rush), with a test; second review next.
- 22:42 ET | Spy passes review. QB draw and sneak built on `mq-designed_runs` (engine and the quick-game picker). PRs open one at a time after #469.
- 22:56 ET | Runs reviewed (pass with nits): the pile no longer saves a loss or a safety, and a play whose feature is switched off is refused, with your call left standing. Checked on the real page, both ways up.
- 23:13 ET | Everything of MQ's settled for IN on `mq-for_all_features` (on `in-all_features` b8337318; take it whole, not the separate branches). With every feature on, 1,200 pass plays: a 90-speed passer's scrambles go from -1.3 to +3.4 yd each and a play from 5.23 to 5.73 yd; an average passer barely changes (5.10 to 5.14). Fuzz, 80 snaps: no error.
- 23:09 ET | #464 and #461 put a conflict on #469: cleared with a merge of `main`, pushed once.
- 23:14 ET | Waiting on CI for #469. The spy's PR opens when it merges, then the runs'. No new item after this.
- 00:21 ET | #469's first full CI run: every test passed, the area-notes check failed (the game screen's note was missing, my miss). Note written, `main` merged in, pushed. Both waiting branches brought up to date with #441 (option plays).

## For the guide

- DU: 4 tests in `test/game/next/du_pad.test.ts` fail on `in-all_features` 76431bc7 without any of my work.
- AO: the computer's offense never calls the sneak. On fourth and 1 it makes the yard 67% of the time with an average passer, against 54% for inside zone and 68% for power (800 snaps each).

## Questions for J

1. Order of the last two PRs. Recommendation and default taken: spy first, then the draw and sneak, each opened only once the one before is on `main`.
