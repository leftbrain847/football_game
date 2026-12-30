# Orders

Read only from `origin/main` (from `origin/away_2026_12_30` until that merges). Only the guide edits this file.

## J's calls

- 2026-12-29, about 22:00 PT: "I'm about to board a flight. Pitch me ideas to have you work on over the next 5 hours. I have a lot of usage to burn over the next 24 hours"
- 2026-12-29, about 22:15 PT, on the guide's table: "My incline is 5,6,1 and clip factory, but riff on 4, I could pivot into the full night going into 6 and 4 if you find great ideas to add depth". Taken as: those four are his picks.
- 2026-12-29, about 22:25 PT, on the riff for 4: "I like 3,4,5 and 1 but don't want them locked yet"; "I want depth built into your decisions, your teams and Your favorite players". Taken as: nothing from 4 is built until he picks.
- 2026-12-29, about 22:45 PT, on player personality and a weekly column: "Good model, let's build it in. [...] the user should be able to understand the impacts. That last part (user understanding impacts) needs to be true across the board".
- 2026-12-29, about 22:55 PT, on one writer who follows the team for years: "Agreed. Less accounts, more depth, and stories followed over years. I care less about the players you cut and more about the ones you kept/ signed. This supersedes the player character stuff." and "I want max sessions going". Taken as: build the writer and the impacts work; the personality system waits.
- 2026-12-29, about 22:40 PT: "Agreed to all, but queue up the on hold shit to go if you run out of stuff to build." and "Queue up more to launch when the current ones finish - I'm on a 5 hour flight". Taken as: the second wave in queue.md, everything it switches on or shows held for him.
- 2026-12-29, about 22:55 PT: "Lead off with the speed up one - this should  cut uncesexary checks from ALL subsequent rounds". Taken as: his OK for one CI change, a pull request running only the tests it can reach (#607, the guide's), merged after an independent review. The full suite stays on main. No other check, limit or test changes under it.
- 2026-12-29, about 23:00 PT: "Give me an artifact with sections displaying all hidden/ non-obvious parts. Of the game." It "will be updated from here on out when I ask". The guide keeps that page.
- Not covered: merging #605, any changed test or time limit, any switch turned on, any new look on screen. Those wait for J by PR number.

## Orders

- 23:10 PT | FC | The guide's #607 is the CI half. You take the slow test files, starting with `test/franchise/league_run.test.ts`.
- 23:45 PT | first wave | Item 1 of your lane now. First push within 30 minutes.
- 23:45 PT | all | A pull request's green no longer means the whole suite ran. Before you merge, look at main's last finished run: if it is red and your change could be why, that comes first.
- 00:45 PT | all | GitHub gives us about 20 machines and 284 jobs were waiting for them at 00:41. From now on: (1) push your branch often, but open a PR only when the piece is finished; a branch without a PR costs one small job, a PR fourteen. (2) Never push to a PR while its checks run: the finished part is thrown away. (3) Your log goes in your next PR, never in one of its own. (4) At most two open PRs a lane that aren't held. Test on your own machine with `npx vitest related --run`. No check gets skipped or weakened for this.
- 00:45 PT | IM | Eight PRs open. Merge what is green, let the rest finish untouched, and open no more until you are at two or fewer that aren't held. Your next held screens go together in one PR if they are the same kind of change.
- 00:45 PT | FC | The jam is yours to shrink: which files and jobs use the most machine time tonight, and what in the code they test is slow. #609 and #625 stay held for J.
- 00:45 PT | B3, CF | No PR from you yet, which is fine under (1). Keep your log on your branch so the guide can read it.
- 01:55 PT | all | Two tests run out of time on GitHub on nearly any league change: the setup of `test/franchise/league_run.test.ts` (180 s) and "one clock" in `test/league/clock_presets.test.ts` (30 s). Both fixes are built and held for J (#625, #650), since they change test files. If one of them is your only red: say so in one comment, leave the PR red and go on to your next piece. Don't re-run, don't push again to get a luckier machine, don't touch the limits, don't merge on red. Any other red is yours to fix.
- 01:55 PT | all | GitHub started about 6 jobs in the last ten minutes, against 80 an hour ago. Expect long waits: work ahead on branches.
- 03:25 PT | WW, WO, WF, WJ | The page (#615) looks right; five things in the words were seen by a fresh reader in the joined writer. (1) "Amari Tatum is first at defensive end now. Jonas Wickham had been. He was pick 5 in 2028." The "He" points at the wrong man. (2) The same game told twice in one item ("beat Toledo 21-6 the last time, in 2027 ... had beaten them in the 2027 playoffs, 21-6"). (3) "There were one title in it." (4) The headline "1-3, then 6-1" over an item that doesn't say it. (5) Many weeks are one restated score; one opinion in 43 columns, and nobody mentions it when it comes true. Fix, then hold the whole joined writer as one PR.
- 03:25 PT | IM | #622: trading away the left tackle says "C. Mendoza takes over ... fit 85, was 85" when he is already the left guard, so the chart then has a hole the sheet never named. #631: the "Last offseason" button is cut off at 390 px, "3 more" doesn't look tappable, and nobody has seen the sheet open by itself after a season. #668: say the trial can take minutes; "What changed shows it on Team after you sim" needs rewriting; the reshape warning can open hidden behind Apply. Then bring your held PRs up to date with main, one push each.
- 03:25 PT | FT | #677: the banner says "WEEK 14 NEXT" while the card says week 15. Swap it with the rest.
- 06:50 PT | IM | #622: the new hole filler can start a man on both sides of the ball (trade away corner K. Coldiron and receiver H. Jacoby starts at corner too, while corner P. Juarez, same fit, sits). Skip anyone who starts on the other side, prefer a man at his own position, test a traded corner. #631 and #668: seen again, good.
- 06:50 PT | WJ, WO | #687: "I was wrong. He started seven of 17" about a man the column itself said took the job in week 17; the call and its settling must read the same facts. "1-3, then 8-2" still heads an item about something else.
- 06:50 PT | M2, M3 | #678: the preview's ranges are far narrower than what happens (Isom $35.6M to $36.4M shown, $29.7M signed; Guerrero "will be let go", then stayed). Measure the preview against the summer over several leagues and show ranges that hold about four times in five, or say less.
- 06:50 PT | M4 | #689: two pupils at "about half an overall point" and "about half an overall point in all"; "Taught Dariel Wakefield: a little over one offseason" reads as time, not size.
- 06:50 PT | PS | #685: three teams first ran the play the same week, so nobody was "the first"; "In all" left out a season with no note; "+0.79 a play" needs its count of snaps.
- 01:00 PT | second wave | M1, M2 at 01:00; SC, PS 01:15; FT 01:30; WJ 01:45; M3, M4 02:15. Not stalled before then.

## Takeovers

## Released
