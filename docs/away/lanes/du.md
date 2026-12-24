# Lane DU: your defender

- 20:38 armed. Branch prefix `du-`, next wake-up 21:09. Starting item 17 (rush the passer yourself).

- 20:49 item 17 built on `du-rush_moves`: engine, d-pad, ring, tests. Next: item 18.

- 21:02 PR #431: review found 5 problems, all fixed; second review passed with nits, nits fixed. CI had failed on missing league notes: added. Item 18 (swat or pick, hands up, hit, strafe) under way on `du-ball_and_hits`.

- 21:13 item 18 built on `du-ball_and_hits`: swat or pick, hands up, the hit, strafing, the switch. Its PR opens when #431 has merged; review starts now.

- 21:29 item 18: review found 3 real problems, fixed; second review passed. Extra on `du-get_off`: beat the snap, too soon and too late words. #431 waits on CI (queued).

- 21:41 `du-get_off` review: FAIL, then fixed ("Too late" could never show; mashing through the snap; one get-off a snap). Second review next. Related tests: 883 passed, 1 skipped before these fixes.

- 22:16 `du-get_off` reviewed twice (PASS WITH NITS, nits fixed), Controls sheet added. `du-strip_sack` built, review next. #431 brought up to `main` after #449 and back in the CI queue. All of it is in IN's test build. Found with everything on: zone matching makes the passer hold the ball on quick calls, sacks 6% to 17% (told CV, #445).

- 22:51 strip sack reviewed (PASS WITH NITS, nits fixed). Items 17 and 18, the stretch switch and three extras are built, reviewed and in IN's test build. 40 defensive plays with every lane's features on and random inputs: no error. Nothing left to build before the gates: #431 waits on CI (359 runs queued), then PRs in this order: `du-ball_and_hits`, `du-get_off`, `du-strip_sack`.
- 22:51 told their lanes: `ad_look.ts` (`Math.hypot`) and `ps_line.ts` (`**`) fail `det.test.ts`.

- 00:13 wind-down (IN, 23:55): #431 was green so far, then conflicted again in `state.ts`; left as it is. The rest of the lane is on `du-ball_and_hits`, `du-get_off` and `du-strip_sack` (each holds the one before), pushed, no PR opened. Hourly wake-ups that only read `orders.md`.

## Questions
None yet.
