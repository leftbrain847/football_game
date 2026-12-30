# TF: try it first

- 11:50 PT, 12-30 | ARMED TF: skills loaded, repo leftbrain847/football_game confirmed, orders.md read, next wake-up 12:20.
- 12:00 PT | found on the way: every league game cut ratings to between 0 and 100, whatever the league's shapes said. Fixed on its own, merged as #713.
- 12:45 PT | built on #668 and RS's branch: one "Try it first" for rules, physics and bodies; 12, 24 or 100 games each way; Play more adds; the league is never written to.
- Waits measured in a browser slowed to a quarter: 12 games each way 161 s, 24 in 349 s, 100 in 23 minutes. At full speed 35 s, 66 s, 4 minutes. The page says a range first, then its own pace.
- For anyone timing a page: the browser's own slow-down setting leaves workers nearly at full speed. Stop and start the whole page process instead.
- For LA: `trialPlan(state, picks)` (`src/league/rule_trial.ts`) gives both leagues, the one as it is and the copy with everything in. Start the long look from its `after`.
- For RS: the trial reads your box (`reshapeNow`) and `shapeArrivals`, and reshapes the copy with `reshapePlayers`. It changes nothing of yours.

- 13:20 PT | pushed, reviewed three times by a fresh agent (fail, then pass with nits, then pass), pictures in this chat. Waiting only for RS (#726), which it stands on; then the PR.

## Questions for J

None.
