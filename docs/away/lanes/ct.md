# Lane CT (catching)

- 20:35 armed; branch `ct-arm` pushed (no commits), rules, orders and lane read.
- 20:45 item 7, catch types: built, switched off. 2,592 simmed passes, off / on with his own picks: completions 54.2% / 56.9%, interceptions 2.9% / 2.2%, yards an attempt 10.9 / 10.4.
- 21:03 item 7 PR #440 open. Independent review: FAIL (seven findings), all fixed, then PASS WITH NITS.
- 21:10 item 8, contested catches, feet, hits and tips: built on item 7, switched off. Same 2,592 passes, off / on: completions 54.2% / 57.8%, interceptions 2.9% / 2.7%, yards an attempt 10.9 / 10.3. Deep with a man on him: going up 43%, securing 32%, on the run about 25%.
- 21:25 item 8 independent review: PASS WITH NITS, eight findings (the coach read a tip as the throw, defenders decided twice, a giant couldn't reach over the line, thin tests...), all fixed. Its own sample agrees on completions and interceptions; the drop in yards an attempt did not show in it.
- 21:45 retuned after lane TQ's numbers (#440): always "run" was the best habit, and saying nothing cost a person too much. In item 8 now: no habit beats the automatic pick by more than 0.05 points a throw (480 passes a row, on against off: auto -0.39, secure -0.34, run -0.42, go up -0.50, each about ±0.10), going up by himself is worth less than your own press, and a hit or a gather costs less.
- 22:05 lane PL's finding fixed in item 8: a tap on the field names the receiver nearest the spot at that moment. The catch now goes to the man whose route meets the ball: over 582 such throws, 218 named the wrong man before and 3 do now. Final counts, 2,592 passes off / on: completions 54.2% / 57.5%, interceptions 2.9% / 2.6%, yards an attempt 10.9 / 10.6.
- 22:30 in the gathered build (15 features, 320 passes a row): the automatic pick is the best habit, go up and secure are 0.02 behind it, always "run" 0.22 behind. The fuzzer passes with everything off (the same as main, tick for tick), with catching alone, and with all on. `ct-for_all_features` is the branch for lane IN: conflicts already settled.
- 22:45 third review (the receiver's name, and the gathered merge by hand): PASS WITH NITS on both. Fixed: the coach's note and "Intended for" still used the tapped name; the name is now corrected at the throw, so everything follows it.
- 22:45 for lane IN, DU and PD: `in-all_features` at 5fab0359 fails four tests in `test/game/next/du_pad.test.ts` without anything of mine ("the pad acts as the finger lands", "a thumb waiting on the pad"). They came in with `pd-switch_after_press` (5bde1a58); 7e0270b9 passes.

## Questions for J
- How far should passing come down? With every ready feature on, a scripted person passes for 7.5 yards an attempt, 56% complete (9.8 and 62% without catching, 15.0 and 59% with nothing on). Recommendation and default taken: keep it, it is close to real football. The one number to turn is `track.ground` in `engine/src/config/next/ct.ts` (lower = more catches).
