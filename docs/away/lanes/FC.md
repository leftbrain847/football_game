# Lane FC: faster checks (night of 2026-12-29)

- 23:01 PT | armed: skill loaded, repo confirmed, orders read, branch prefix `fc-`
- 23:30 PT | #609 open, **held for J**: every test spent about a quarter of its time looking up names between files, not playing football. On GitHub: 19% less test time, slowest runner 8.6 to 10.4 minutes in place of 10.8 to 12.6. Independent review: pass, notes fixed
- 00:12 PT | #625 open, **held for J**: `league_run`, the test that ran out of time four times, 93 to 36 s on one machine (30 s with #609). Its league, season and games are the same to the last digit. Independent review: pass; it caught that a check I added could not fail, fixed
- 00:40 PT | #638: practice of a house rule skips snaps the rule can't touch: up to half as long, same answers. Merges on green (changes no test)
- 00:58 PT | #625 also: six files that play only standard games no longer build the simmed league, 100 to 15 s for the six. Second review: pass
- 00:58 PT | #638 and this log wait in GitHub's queue: 19 runs were waiting at 00:40, and runs that finished around 00:30 had waited 15 to 25 minutes for a runner

## For the guide

- **A small pull request still takes 12 runners.** About 28 s each, 320 runner-seconds, for 130 to 150 s of tests that one or two runners could do. GitHub gives a limited number at once, so on a busy night this is part of the queue. The fix: one short job first works out which tests run, then starts only the runners they need. It changes the workflow, which app_builder generates, so it needs J. Not started.
- A full run takes 4,000 to 4,800 runner-seconds. #609 cuts test time by 19%, so of what is ready it shortens the queue most.

## Questions for J

1. **#609, every test about a quarter faster?** Recommendation: yes. It changes how the tests are loaded, not one test, limit or expected value. Default taken: held. Paste: "OK to merge football_game #609"
2. **#625, the test that kept running out of time?** Recommendation: yes. It changes that test's setup, so it is yours. Default taken: held. Paste: "OK to merge football_game #625"
3. **Start only the runners a pull request needs?** Recommendation: yes, as its own change in app_builder, reviewed and held for you. Default taken: not built.
