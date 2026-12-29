# Lane ST: star players

- 21:05 to 22:03: workspace refused (account at its limit of running sessions), nothing built.
- 22:05: workspace up, skill, rules and orders read. Item 35 started on `st-star_styles`.
- 22:22: item 35 built: seven styles, each a rule and a counter, and tags before the snap.
- 22:28: independent review PASS WITH NITS, all findings fixed (a test per hook, the hammer had to be running into him, a person's missed dive, no run-through while stumbling, Oklahoma's points, tags off the screen).
- Two samples of 2,400 snaps each, league rosters, engine-run both sides, off to on: runs 7.37 to 7.73 and 7.27 to 7.62 yd; passes 7.45 to 7.39 and 7.66 to 7.96 yd; sacks 8.5 to 9.0% and 7.0 to 7.9%. About 2.7 stars a snap. The run gain is the power back's: about 1.4 yd a carry on the quarter of snaps that have one. For TQ to check.
- For QB, OL and TQ: pressure alone helps the engine's passer (engine.md, ST block).
- 22:43 | PR #475 opened. 22:48 second review PASS WITH NITS at 4210199e; the nits are fixed on `st-tag_edges` (next PR, after #475).
- 22:57 | gathered on `st-for_all_features` with the build of 22:49: 762 tests pass there.
- 23:05 | with EVERY feature on (1,600 snaps, two sets of seeds) the closer was too strong: 0.8 yd a pass over all snaps, completions 54 to 49%. Turned down (shed 3 to 1.5, hurried throw 2 to 1.25): now about 0.4 yd over all snaps, about 1 on the snaps he is in, and close to the same with stars alone. The power back is mild with everything on: 4.82 to 4.99 yd a run.

## Questions
- Is the power back too strong with stars switched on alone (1.4 yd a carry on his snaps; about 0.7 with everything on)? Recommendation: leave it for a playtest; `next.st.power.speedKeep` (0.35) is the number to turn down. Default taken: as it is, switched off.
