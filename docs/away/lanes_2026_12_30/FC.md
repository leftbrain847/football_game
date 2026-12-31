# Lane FC: faster checks (night of 2026-12-29)

- 23:01 PT | armed: skill loaded, repo confirmed, orders read, branch prefix `fc-`
- 23:30 PT | #609 open, **held for J**: every test spent about a quarter of its time looking up names between files, not playing football. On GitHub: 19% less test time, slowest runner 8.6 to 10.4 minutes in place of 10.8 to 12.6. Independent review: pass, notes fixed
- 00:12 PT | #625 open, **held for J**: `league_run`, the test that ran out of time four times, 93 s to between 28 and 36 s on one machine (not yet timed together with #609). Its league, season and games are the same to the last digit. Independent review: pass; it caught that a check I added could not fail, fixed
- 00:40 PT | #638: practice of a house rule skips snaps the rule can't touch: up to half as long, same answers. Merges on green (changes no test)
- 00:48 PT | #625 also: six files that play only standard games no longer build the simmed league, 100 to 15 s for the six. Second review: pass
- 00:48 PT | #638 and this log wait in GitHub's queue: 75 runs were queued at 00:48, and runs that finished around 00:30 had waited 15 to 25 minutes for a runner
- 01:10 PT | looked for the same kind of waste in 16 more slow files: none. What is left is games and practice the tests need
- 01:21 PT | built "start only the runners a change needs" (#649, and app_builder #56), had it reviewed, and **closed both: not worth it**. Over 32 open pull requests it saves about 4% of runner time, and every big change would wait in GitHub's queue twice
- 01:22 PT | #638 merged on green; main's last finished run (8d30bc7) was green

## For the guide

- What slows the night is GitHub's queue: 101 runs waiting at 01:06, and full runs take 4,000 to 4,800 runner-seconds each. #609 takes 19% off the test time in every one, more than anything else here. It waits for J.
- Main had only one full run finish between 00:13 and 01:15; newer merges replace the waiting one. A break on main could take an hour to show.

## Questions for J

1. **#609, every test about a quarter faster?** Recommendation: yes, first. It changes how the tests are loaded, not one test, limit or expected value. Default taken: held. Paste: "OK to merge football_game #609"
2. **#625, the test that kept running out of time?** Recommendation: yes. It changes the setup of that test and of the league 29 test files shared. Default taken: held. Paste: "OK to merge football_game #625"
