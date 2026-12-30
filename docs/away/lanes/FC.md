# Lane FC: faster checks (night of 2026-12-29)

- 23:01 PT | armed: skill loaded, repo confirmed, orders read, branch prefix `fc-`
- 23:30 PT | #609 open, **held for J**: every test spent about a quarter of its time looking up names between files, not playing football. On GitHub: 19% less test time, slowest runner 8.6 to 10.4 minutes in place of 10.8 to 12.6. Independent review: pass, notes fixed
- 00:12 PT | #625 open, **held for J**: `league_run`, the test that ran out of time four times, 93 to 36 s on one machine (30 s with #609). Its league, season and games are the same to the last digit. Independent review: pass; it caught that a check I added could not fail, fixed
- 00:40 PT | practice of a house rule skips snaps the rule can't touch: up to half as long, same answers. Merges on green (changes no test)

## Questions for J

1. **#609, every test about a quarter faster?** Recommendation: yes. It changes how the tests are loaded, not one test, limit or expected value. Default taken: held. Paste: "OK to merge football_game #609"
2. **#625, the test that kept running out of time?** Recommendation: yes. It changes that test's setup, so it is yours. Default taken: held. Paste: "OK to merge football_game #625"
