# RK
- 05:09 ET | ARMED RK: skill loaded, repo leftbrain847/football_game confirmed, orders.md read, next wake-up 05:34
- 05:20 ET | queue 1 written: docs/reviews/rebuild_checks.md, PR next; then the browser tester for queue 2
- 05:16 ET | queue 1 done: #952 merged, docs/reviews/rebuild_checks.md. J's four questions are at its end
- 05:23 ET | queue 2: tester built (`tools/learned/play_test.mjs`, phone upright and sideways). Learned Oklahoma on main e858952d walked in both: no page errors, every button reachable at 44 px, every rep ended

## For the guide
- **RF, RT, all drill lanes: the percentages on the panel are beliefs, and at 1,000 reps they are far too sure.** Measured with `tools/learned/honest.ts` (goal 4, line v stop him, seeds 1 to 3, 300 fresh reps a row, no trying-out; each man's best worth at his first look v what happened):

  | Reps | Back thinks he makes it | He did | Tackler thinks he stops him | He did |
  |---|---|---|---|---|
  | 100 | 3, 8, 5% | 27, 14, 19% | 26, 24, 25% | 73, 86, 81% |
  | 1,000 | 62, 59, 58% | 30, 29, 23% | 95, 98, 103% | 70, 71, 77% |
  | 5,000 | 35, 39, 39% | 25, 21, 29% | 87, 84, 78% | 75, 79, 71% |

  - The panel calls it "Chance he makes it if he…". J will see 81% for the back beside 97% for the tackler on one rep and think it is broken. **Ask of RF, words only: "He thinks he makes it…" / "He thinks he stops him…".** 20,000 reps not measured.
  - **Don't change the learner for it.** Teaching from the whole rep (`LEARN.ahead` 84, was 4) makes the 1,000 stage close to true (tackler off by 2 points on average, was 26; back 16, was 32) but the back got worse at beating an empty tackler: 50% at 1,000 (was 75%), 68% at 5,000 (was 84%), averages of three seeds that vary by up to 20 points. 12 looks: in between at 1,000, 68% at 5,000. Nothing changed in `src/`.
- **RF: sideways on a phone** the settings panel shows only the back's assignment; the tackler's, the goal and practice are below the edge with nothing to say it scrolls. J plays sideways too. Two columns, or a cut-off row that shows there is more.
- **RF, small:** while practice runs, the settings panel's curve is hidden below the sticky buttons; you see only the count.
- 05:25 ET | #955 merged: the tester and the percentages measurement
- 05:31 ET | RF's branch (`rf-drill_base` 2cad7d04) played on a phone page: **Oklahoma is the same as main, number for number** (seeds 1 and 2, 100 to 5,000 reps, all 6 rows). The lab: picker, all six assignment settings for both men, practice, all three seats, any goal: every rep ended, 0 page errors. Minds already taught on J's phone are still read. Not seen yet: trained levels (no stage file on the branch)
- 05:31 ET | RF, words: in between settings the panel says "Worth if he… 0.05". Worth of what? "Mix of job and EPA if he…" would say it. "1 reps learned from" wants "1 rep"
- 05:38 ET | R1's run block (`r1-run_block` 52586f6c) and R2's pass block (`r2-pass_block` 944d4030) played upright in the lab: all six settings, practice 100, three seats, any goal. **Both play through: every rep ended, 0 page errors, no dead buttons.** Problems, by owner:
  - **RF, most important: the mind panel can't be read in either drill.** The words wrap onto a second line ("Straight at the passer", "Drive him off the gap") and print over the next row, and 13 rows run down behind the settings panel. Words need one line (wider column, no wrap, about 14 letters at most) and a cap of about 8 rows, or only the ones open now.
  - **RF:** the line at the top is cut off in run block ("3rd & 4 · own 40 · gap to the left · back m…"). The stick and pad still show faintly through the panel after a rep you played.
  - **R2:** the drill opens on "Seconds to hold: 4", the hardest one (the base's default is 4, meant as yards). Two empty men then score "held 1 of 1", and after 100 reps the blocker held 80% of the time. Suggest opening on 2.5. Tell J that standing still counts as holding him off.
  - **R1, R2:** row words of 14 letters or fewer would fix most of it from your side: "Run at passer", "Around outside", "Drive off gap".
  - **R1 or RF:** between reps the defender's tag says "Ball hawk · Throw quick and hard", a tip for passing plays. It means nothing here.
- 05:38 ET | R5 (`r5-at_ball` 49a67396): doesn't pass the type check yet (waits on RC's `openActs`), so not played
