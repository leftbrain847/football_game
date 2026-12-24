# Lane MQ log (running quarterback, item 34)

- 22:05 ET | Armed late: the workspace could not start until 22:03 (account at its limit of running sessions).
- 22:20 ET | Item 34, part 1 (escape lanes, throw or go, slide, sideline) built. Next: spy and contain, then designed draws and sneaks.
- 22:32 ET | #469 reviewed (pass with nits, all fixed). Spy built on `mq-spy_contain`; its PR opens once #469 merges, because lanes don't stack.
- 22:37 ET | Spy review: FAIL, he could reach the passer but never sack him. Fixed (he joins the rush), with a test; second review next.
- 22:42 ET | Spy passes review. QB draw and sneak built on `mq-designed_runs` (engine and the quick-game picker). PRs open one at a time after #469.
- 22:56 ET | Runs reviewed (pass with nits): the pile no longer saves a loss or a safety, and a play whose feature is switched off redraws the picker. Checked on the real page, both ways up.
- 22:56 ET | Everything of MQ's settled for IN on `mq-for_all_features` (merged onto `in-all_features` 76431bc7). With every feature on, 1,200 pass plays, a 90-speed passer: scrambles from -1.9 to +4.5 yd each, 6.07 to 6.72 yd a play. Fuzz, 120 snaps a feature: no error.

## For the guide

- PB: `call()` has the same hole for the added plays. Switch New plays off while the picker is up, tap an old card, and the snap has no play. `isQbPlay` in `screen.ts` on `mq-for_all_features` is the fix for mine (from reading, not run for PB's).
- DU: 4 tests in `test/game/next/du_pad.test.ts` fail on `in-all_features` 76431bc7 without any of my work.
- AO: the computer's offense never calls the sneak. On fourth and 1 it makes the yard 67% of the time with an average passer, against 54% for inside zone and 68% for power (800 snaps each).

## Questions for J

None yet.
