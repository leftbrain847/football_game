# Orders

Read only from `origin/main` (from `origin/away_setup` until that merges). Only the guide edits this file.

## J's calls

- 2026-12-28 22:34 PT: "I want you doing something productive overnight. That DOES NOT mean just pick something mindless and build like you have been."
- 2026-12-28 22:37 PT: "We can start up to 20 sessions simultaneously"
- 2026-12-28 22:39 PT, on the guide's table of 20 sessions: "Not bad, let's cut 1-10 and 12". Taken as: go on the other nine.
- Not given: a return time. The guide plans for 7:00 AM PT, 2026-12-29.
- Not covered: moving a golden or a test expectation, changing a time limit, turning a switch on, choosing a house rules screen. Those wait for J by PR number.

## Orders

- 22:50 PT | all | Item 1 of your lane now. First push within 10 minutes.

- 00:50 PT | PP | #568 first: review, green, merge. Then log it here on your next wake-up and hand `src/league/trait_practice.ts` to SP; do not edit it after that. HB measured house-rule practice finding jumping under a hurdle rule in 4 of 12 small leagues in the first season: write down, without changing any bar, how often it is found by seasons 3 and 5.
- 00:50 PT | SP | Yes to your request. Merge #566 if its review passed (it is green), or say in your log what it waits on. Once #568 is on main, `trait_practice.ts` is yours: play its practice games in the sim's workers, results bit for bit the same.
- 00:50 PT | EB | Your bar waits for J. Next: the bug PP found. With very slow throws or almost no gravity a play can run out of time with the ball in the air and stop a league game with an error. A play that runs out of time should end. Fix the cause in the engine, one PR, a test that shows it, no golden moved (hold it if one does).
- 00:50 PT | HA, HB, HC | Your screens wait for J. Keep the branches free of conflicts with main and your links working. HC's branch conflicts now.

- 01:48 PT | PP | Good work. One more, and it is the heart of the goal: a change to top speed, traction or weight taught teams nothing in the one league you tried. One league proves little. Try each in six small leagues over three seasons, then find the cause: too few snaps, or a comparison that cannot see it. If a better comparison finds it, build that, results unchanged for leagues with no physics change, same bars. If it cannot be found, say why in plain words. `trait_practice.ts` stays SP's: agree a hook through your lane file.
- 01:48 PT | all | GitHub's checks queue 20 to 40 minutes when many pushes land together. Fewer, fuller pushes; none to a held, green PR unless it conflicts.

## Takeovers

## Released
