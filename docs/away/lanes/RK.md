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
- 05:30 ET | RF's branch (`rf-drill_base` 2cad7d04) played on a phone page: **Oklahoma is the same as main, number for number** (seeds 1 and 2, 100 to 5,000 reps, all 6 rows). The lab: picker, all six assignment settings for both men, practice, all three seats, any goal: every rep ended, 0 page errors. Minds already taught on J's phone are still read. Not seen yet: trained levels (no stage file on the branch)
- 05:30 ET | RF, words: in between settings the panel says "Worth if he… 0.05". Worth of what? "Mix of job and EPA if he…" would say it. "1 reps learned from" wants "1 rep"
- 05:35 ET | R1's run block (`r1-run_block` 52586f6c) and R2's pass block (`r2-pass_block` 944d4030) played upright in the lab: all six settings, practice 100, three seats, any goal. **Both play through: every rep ended, 0 page errors, no dead buttons.** Problems, by owner:
  - **RF, most important: the mind panel can't be read in either drill.** The words wrap onto a second line ("Straight at the passer", "Drive him off the gap") and print over the next row, and 13 rows run down behind the settings panel. Words need one line (wider column, no wrap, about 14 letters at most) and a cap of about 8 rows, or only the ones open now.
  - **RF:** the line at the top is cut off in run block ("3rd & 4 · own 40 · gap to the left · back m…"). The stick and pad still show faintly through the panel after a rep you played.
  - **R2:** the drill opens on "Seconds to hold: 4", the hardest one (the base's default is 4, meant as yards). Two empty men then score "held 1 of 1", and after 100 reps the blocker held 80% of the time. Suggest opening on 2.5. Tell J that standing still counts as holding him off.
  - **R1, R2:** row words of 14 letters or fewer would fix most of it from your side: "Run at passer", "Around outside", "Drive off gap".
  - **R1 or RF:** between reps the defender's tag says "Ball hawk · Throw quick and hard", a tip for passing plays. It means nothing here.
- 05:35 ET | R5 (`r5-at_ball` 49a67396): doesn't pass the type check yet (waits on RC's `openActs`), so not played
- 05:43 ET | R3's receiver v coverage (`r3-wip` 9d626d98), R4's passer v pressure (`r4-throw` 422997e3) and R5's at the ball (`r5-at_ball` eae49422) played upright the same way; R4's trained levels too (100 to 20,000, each man). **So all six two-man drills play through on their branches: every rep ended, 0 page errors, every button reachable.** What to fix:
  - **RF: the wrapped, overprinted panel words are in all five new drills.** One fix in the base cures them all. Most visible thing wrong tonight.
  - **RF:** the new row "100 · 1,000 · 5,000 · 20,000 · Yours" has no name. Say "How much he has learned (reps)", and add **Empty**: J asked for that end of the dial, and "Yours" stops being empty after the first rep.
  - **RF:** with that row in, the speeds and practice buttons are cut by the Snap bar with nothing to say the panel scrolls.
  - **R3:** the chips say "4 · 5 · 6 · 12 · 16 · 28"; the route's name is what J will look for ("Shallow", "Stick", "Curl"). The curve says "Open at the spot" and the panel "Chance he makes the catch": use one of them. At the line-up the receiver stands at the very edge of the screen, half out of it.
  - **R5:** both panels are blank for about the first second and a half (the lead-in). One line, "Waiting for the throw", would say it isn't broken.
  - **R3, R4, run block:** the line at the top is cut off ("shallow cross · 4 deep i…"). Drop "own 40" there.
- 05:57 ET | RS's full play (`rs-full_play` 9a85bbc5, opened in place of the tile) played upright and sideways: six passes on "No lines" and "All 22", the inside run on its first part, each at today's AI, empty and 1,000; then all six assignment settings and each man's card on the inside run. **Every snap ended, 0 page errors.** The map, the job in words and the man's card read well. No mind is hooked up on that commit ("No trained mind for this" everywhere), so nothing here says how minds play. For RS:
  - **Runs with an empty or learned passer never get going:** on the inside run the passer's card says "throw or hold. He stands", the linemen's "pass block", the ends' "rush". The order of 05:12 has the passer just hand off or toss. Hand it off for him whatever his dials say, and give the linemen their run block from the snap, not from the hand-off.
  - **Sideways the panel is a keyhole:** you see half the map and no dials, and the man's card covers the "Men and dials" button. Two columns (map left, dials right) would fit 844x390.
  - Upright: "Secondary" runs out of its button; "Keeps learning" is cut behind Snap. The widest receivers stand off the sides of the screen at the Medium camera: open this test on the wide one.
- Not played: outside toss, outside zone and power; the minds themselves; how smooth it is (this machine draws without a graphics chip, so its speed says nothing about a phone)
- 06:08 ET | #963 merged. R1 (`44bccffa`) and R2 (`c3357b19`) again, now with trained levels: all ten level settings each, every rep ended, 0 page errors, and the shorter words fit on one line. Words are fixed for R1 and R2; R3, R4 and R5 to re-check
- 06:08 ET | **RF, before J compares levels: a man set to "1,000" still does something at random on 45% of his looks** (8% from 4,000 on; `wanderAt`), because Learning is on by default and trying things out is how he learns. So 1,000 beside 20,000 shows mostly the randomness, not what he knows. Ask: picking a trained level turns that man's Learning off (J can turn it back on). RS's screen already starts with "Keeps learning: off"
- 06:11 ET | Main after #960 (RF): the live Learned Oklahoma is as J saw it: same words, and the same numbers on seed 3 at 100 to 5,000 reps
- 06:11 ET | R3 (`9b92806c`) and R5 (`19cfb258`) again, with trained levels: 20 reps each, all ended, 0 page errors. R3's and R5's words now fit, routes have names, the spot is drawn on the field. Left:
  - **RF:** the level row still has no name and no Empty; speeds and practice still hide under the Snap bar
  - **R3:** eight route buttons in one row cut off "Shallow" and "Cross": two rows
- 06:24 ET | The full play with trained minds (`rs-together` fa3247bf, files trained in the drills only), upright: Mesh, Four verticals, Inside run and Outside toss at empty, 1,000 and 20,000, all six settings, all 11 men's cards. Every snap ended, 0 page errors; the hand-off works; the wide camera and the button words are fixed
- 06:24 ET | **But with the drills' minds it isn't football yet.** `tools/learned/football.ts`, 60 snaps a cell, smallest part of the field, zone, 1st and 10, one trained seed:

  | Everyone at | Passes: yards, EPA a snap, gained yards | Passer throws after |
  |---|---|---|
  | Today's AI | 12.2, +0.42, 64% | 1.8 to 3.6 s |
  | 1,000 | 1.2 to 2.3 yards a play, all below 0 EPA | **0.1 s, every play** |
  | 5,000 | 1.6 to 17.0 by play | 1.6 to 2.5 s; on Mesh, Stick and All curls about half the snaps are never thrown |
  | 20,000 | 4.9 to 7.5 by play, 25 to 33% gained yards | 1.2 to 2.6 s |

  With only one part learned (20,000) and today's AI for the rest (360 passes, 240 runs a row; AI baseline +0.42 a pass, +0.46 a run):
  - passer +0.11 a pass, back -0.06, receivers +0.04, cover men and linebackers let up +0.59
  - line -0.08 a run, defensive front +0.30
  - **So no single man is the cause: everyone learned his drill and not his part of the play.** RT's training together is what should fix it. This is the "before" to hold it against: run the same tool on the new files
- 06:24 ET | **RS: a learned back isn't whistled at the line to gain.** Inside run, lines only, same 12 snaps: today's AI stops at 11 yards, a 5,000-rep back runs on to 24 to 36. The run ends right for the AI only, and the test covers only the AI
- 06:24 ET | RT: if the files trained together aren't clearly better by about 09:00, the honest default for J's first look is the mix he can read: today's AI everywhere, and he turns men on one at a time
- 06:28 ET | Main at 3e95db5b (after RF's #964), the lab upright and At the ball sideways: 42 reps, all ended, 0 page errors, no cut-off words. **Fixed and checked:** the level row has a name and Empty, picking a level turns his Learning off (read in the code), words on one line, only open options shown, "He thinks it works if he…", two columns sideways, practice buttons in view. At the ball has no trained levels on that commit
- 06:28 ET | RF, small: after a rep you can see "Empty minds (seed 1)" and "Empty, new seed" next to the new "Empty" button; "Wipe yours, start over" says what they do
- 06:51 ET | **All six drills are on main and play through with trained levels, upright:** 110 reps in the five new drills (main at 37f25fe7 and, for pass block, 772d2dae), all ended, 0 page errors, nothing cut off
- 06:51 ET | **Does turning the learning dial up make a man better? Mostly yes, and J can expect to see it.** `tools/learned/dial.ts`, main at 772d2dae, full assignment, any goal, 600 reps a cell (give or take 4 points), the shipped seed only. How often the offense's man succeeds, %:

  | Drill | His level: empty, 100, 1,000, 5,000, 20,000, v a 20,000-rep man | The other man's level, same steps, v a 20,000-rep offense's man |
  |---|---|---|
  | Oklahoma | 0, 24, 23, 27, 26 | 83, 32, 33, 28, 26 |
  | Run block | 15, 48, 48, 53, 56 | 96, 79, 68, 65, 56 |
  | Pass block | 24, 44, 41, 64, 76 | 100, 98, 90, 82, 76 |
  | Coverage | 0, 22, 39, 74, 89 | 93, 87, 85, 87, 89 |
  | Passer | 0, 38, 36, 48, 59 | 69, 62, 62, 60, 59 |
  | At the ball | 2, 24, 31, 29, 29 | 67, 55, 44, 37, 29 |

  - **R3: the cover man learns almost nothing that helps.** A 20,000-rep receiver gets open 93% of the time against a man who stands still and 89% against a 20,000-rep cover man. Worth a look at what stops him (right of way at the line, his options, or the goal), or a plain word to J
  - **R4: the rusher, the same but milder:** 69% completed against a man standing still, 59% against his best
  - **For the brief:** in Oklahoma and at the ball the offense's man is as good at 1,000 as at 20,000 against a trained man. J will see little between those two
- 06:51 ET | R2: the drill still opens on 4 seconds to hold (asked 05:35). Two empty men "hold" every time there
- Not done: sideways for the five new drills beyond At the ball; EPA-only and in-between settings by level
- 07:06 ET | R1, R2, R3 sideways (main 772d2dae): 43 reps before my own time limit, all ended, 0 page errors, both men's dials side by side
- 07:06 ET | **The full-play test on main (#977), everyone at 5,000, upright:** Stick, Shallow cross, Y-cross, All curls, Outside zone and Power on every part of the field, all six settings, all 22 men's cards: every snap ended, 0 page errors. With what was walked earlier on its branch, all ten plays have been on the screen
- 07:06 ET | The football there, same tool and snaps as 06:24 (drill minds of 06:58; nothing trained together yet), all passes and all runs:

  | Everyone at | Passes: yards, EPA, gained | Runs: yards, EPA, gained |
  |---|---|---|
  | Today's AI | 12.2, +0.42, 64% | 8.7, +0.46, 94% |
  | 100 | 7.6, +0.03, 30% | 4.1, -0.33, 48% |
  | 1,000 | 4.3, -0.53, 27% | 5.3, -0.23, 55% |
  | 5,000 | 2.5, -0.48, 21% | 6.4, 0.00, 78% |
  | 20,000 | 6.1, -0.17, 31% | 6.5, -0.06, 70% |

  Runs read like runs and mostly get better with reps. **Passes don't yet:** the 5,000-rep passer throws after 0.4 to 0.6 s on Mesh, Stick, Y-cross and Four verticals, before anyone is open. (Both sides learn at once, so this isn't who is better; it is whether it looks like football.)
- 07:06 ET | RS: the line-to-gain whistle still doesn't stop a learned back on main (a 5,000-rep back alone: 21.8 yards a run with the lines only, where the whistle is at 10)
- 07:10 ET | **RS, the cause:** `FullSession.inputs` sets `this.config.yac.maxMs = 0`, but for a driven carrier the engine plays a copy of the config it made the first time it saw it (`seats` in `engine/src/sim/minds_tick.ts`, line 202), so he never hears of it. Traced: maxMs reads 0 at 10.8 yards and he runs on. Changing the config object a snap is played on can't work for him; hand `step` a **new** config object at the line (`this.config = { ...this.config, yac: { ...this.config.yac, maxMs: 0 } }`). Not tried. The test should run it with a learned back too. I left the code to you
- 07:14 ET | The full-play test sideways (main 41de8124): Mesh, Four verticals, Outside toss on every part, all settings, every man's card: 35 snaps, all ended, 0 page errors. Map left, dials right, nothing hidden
- 07:14 ET | **The assignment dial: a man on Full is no better at his own job than a man on EPA only, and three are clearly worse.** `tools/learned/assignment.ts`, both men at 20,000 (the shipped seed), one man's setting changed and the other on Full, any goal, 400 reps a cell (give or take 5 points). How often the offense's man did his job, %:

  | Whose setting | Off | EPA only | 25% | 50% | 75% | Full |
  |---|---|---|---|---|---|---|
  | Ball carrier (higher is his job done) | 0 | **38** | 38 | 32 | 30 | **23** |
  | Tackler (lower is his job done) | 85 | 26 | 24 | 23 | 25 | 23 |
  | Run blocker (higher) | 15 | 53 | 53 | 56 | 53 | 50 |
  | Run defender (lower) | 94 | 48 | 48 | 48 | 51 | 50 |
  | Pass blocker (higher) | 23 | 75 | 75 | 76 | 72 | 70 |
  | Pass rusher (lower) | 100 | **61** | 67 | 65 | 70 | **70** |
  | Receiver (higher) | 0 | 83 | 85 | 83 | 79 | 77 |
  | Cover man (lower) | 92 | **57** | 62 | 67 | 72 | **77** |
  | Passer (higher) | 0 | 56 | 59 | 59 | 61 | 56 |
  | Rusher on the passer (lower) | 72 | 57 | 58 | 56 | 56 | 56 |
  | Receiver at the ball (higher) | 1 | 27 | 29 | 28 | 28 | 28 |
  | Defender at the ball (lower) | 67 | 29 | 27 | 27 | 28 | 28 |

  - **R3, a clue for the cover man:** paid in EPA only he stops far more catches than on Full (57 against 77), against the same receiver. So his options and the right of way aren't what holds him back; his Full pay, or how he learned from it, is
  - **RT, before round two:** the likely cause, a guess and not tested: Full pays 1 or 0 at the end, EPA says how close he came, so Full gives him less to learn from. Also possible: fewer of his reps were on Full. Worth one short run before the long one
  - **For J, in plain words if it stays:** Off and the rest differ a lot. From EPA only to Full he will see little, and in three drills the wrong way round
- 07:19 ET | Tested, so RT and R3 needn't guess (`tools/learned/only_full.ts`: 20,000 reps all on Full, where the shipped run gives Full a fifth of them; everyone on Full, 400 reps a cell, give or take 5 points):

  | | Shipped v shipped | New offense v shipped defense | Shipped offense v new defense |
  |---|---|---|---|
  | Coverage, open %, seeds 1, 2 | 77 | **86, 85** | 76, 81 |
  | Oklahoma, reached it %, seed 1 | 23 | 31 | 21 |

  - **The receiver and the back:** more practice on Full makes them better on Full. After 4,000 reps on Full alone (as many as the shipped run gives it) they were no better than shipped (61, 43 and 23), so mixing the settings does no harm; there are just few reps of each. Giving Full two reps in five is a cheap thing to try
  - **The cover man:** five times the practice on Full did nothing for him, while paid in EPA only he is 20 points better with the same body and options. **So R3: it is his Full pay.** A guess at why: it pays 1 or 0 at the end, so a cover man who gets closer but not close enough learns nothing from it
  - Scope: coverage on two seeds, Oklahoma on one; the other four drills not tried
- 07:41 ET | Main b9d24236: a learned back now stops at the line to gain (a 5,000-rep back alone 8.5 yards a run, was 21.8). "Try 100 snaps" works upright; sideways it ran but was at 70 of 100 after 26 s on this machine (no graphics chip; time it on a phone). 0 page errors
- 07:41 ET | **Correction to my 07:14 and 07:19 lines: R3 found the better cause, and I was wrong to blame the Full pay.** A man mixes options that are within 0.03 of each other (`mix` in `brain.ts`), and on Full most of his options are that close. I played the **shipped minds, no new training**, with 0.003 instead (a scratch copy; nothing changed in `src/`):

  | Everyone on the same dial, zone, 360 passes or 240 runs a cell | Passes EPA now → finer | Runs EPA now → finer |
  |---|---|---|
  | 100 | +0.03 → -0.19 | -0.57 → -0.74 |
  | 1,000 | -0.53 → -0.36 | -0.46 → -0.66 |
  | 5,000 | -0.48 → -0.50 | -0.17 → -0.10 |
  | 20,000 | **-0.17 → +0.09** | **-0.25 → +0.33** |
  | Today's AI | +0.42 | +0.46 |

  - **So with it the learning dial shows in a whole play:** runs climb step by step from -0.74 to +0.33, and 20,000 is the best on passes too. It is the biggest gain I have seen tonight and costs no training
  - In the drills the assignment dial stops pointing the wrong way for the back (31% on Full, was 23; 37 on EPA only), less so for the rusher (76 against 68) and not for the cover man (75 against 51): he also has to train with it, as R3 measured (61%)
  - **Guide: this is J's first question of the morning.** It is held only because one test expects an untrained tackler to stir (`rt-finer`), and nobody changes an expectation tonight. That stays so. A line he can paste: "OK to merge the finer choosing (rt-finer)". If round two trains with it on a branch, its files are ready the moment he says yes
  - Scope: one trained seed, zone only, smallest part of the field
- 08:21 ET | `rt-round_two` **as it stood at 07:50** (1b06841c: new eyes, new drill files, no finer choosing yet, nothing trained together), an early look so there is time. All six drills upright: 122 reps, all ended, 0 page errors, nothing cut off
  - **Football there, everyone on the same dial, zone, EPA a snap** (`football.ts`, 360 passes, 240 runs a cell; main's drill minds beside it):

    | Level | Passes: main, round two | Runs: main, round two |
    |---|---|---|
    | 1,000 | -0.53, -0.53 | -0.46, **-0.04** |
    | 5,000 | -0.48, -0.38 | -0.17, **-0.64** |
    | 20,000 | -0.17, -0.23 | -0.25, **-0.66** |

    So its new drill files alone make long-trained runs worse, not better. One group at a time against today's AI at 20,000: back +0.15 (main +0.33), line -0.15 (-0.26), front +0.20 (+0.37: the front got better). With the finer choosing: runs -0.32 at 20,000 and -0.67 at 5,000. The run together has to make that up: **hold its table against these**
  - Drills, 300 reps a cell: the cover man now gains at 100 reps (91 to 68% open) but not by 20,000 (79%); the pass blocker and the run blocker as before
  - **Red tests there, for RT's list for J:** `run_block.test.ts` "the blocker not the back behind him" (R1's change, known) and `full_play.test.ts` "runs every play…" (10 matchups came up where it asks for 11). The second isn't a fault in play: with trained minds "Play the ball", the one missing in the test's made-up minds, comes up in 292 to 299 of 300 passes
- 08:56 ET | **Round one judged on main (e49ed706).** All eight core plays at 20,000 on every part of the field, upright, and their first part sideways, plus every setting and every man's card: 71 snaps, all ended, 0 page errors. The still camera keeps the men in the picture in the frames I looked at; upright they are tiny, sideways is the way to watch
  - Everyone on the same dial, zone, EPA a snap: runs at 5,000 went from -0.17 to **+0.03**, at 20,000 from -0.25 to **-0.07**; passes did not change (-0.17 at 20,000; today's AI +0.42). Against the man call passes read the same (-0.20)
  - `rt-round_two` at ef864402 (finer choosing in, its own run together not yet): passes 1,000 **+0.17** and 20,000 -0.05, better than main; runs at 5,000 and 20,000 **-0.67 and -0.62, much worse than main**. Not ready to put in front of J until the run together repairs the runs

- 09:16 ET | **I missed what RP caught:** the back I praised at 08:56 (#987) scored more by running round the play. #991 put his drill's mind back, so my run numbers of 08:56 are void. Main at 51d1d459, everyone on the same dial, zone: runs -0.57, -0.44, -0.15, -0.32 EPA at 100, 1,000, 5,000, 20,000 (today's AI +0.46); passes unchanged (+0.03, -0.53, -0.48, -0.17; +0.42)
  - **Where the back alone crosses now** (`tools/learned/where_back.ts`, 150 snaps, lines only, yards right of the center): inside run 1.2, 0.5, 1.8, 1.4 by level, today's AI 2.0: **the called run.** Toss 2.9, 1.8, 2.4, 2.2, today's AI 5.2: he turns it up inside, so **not really a toss**

## Lines for the brief, if J opens MAIN (51d1d459; RP has his own, for round two)
**Try first** (200 snaps a step; "Try 100 snaps" shows him the same kind of number):
1. **Full play, Four verticals v zone, turn up only the passer.** 100: almost nothing works (0.6 yards, 4% gain yards, -0.69 EPA). 1,000: +0.06. 5,000: +0.28. 20,000: +0.36 (15.6 yards). Today's AI: +0.94. The clearest picture of learning there is
2. **Y-cross v zone, only the passer, 5,000 then 20,000:** +0.05 to +1.05; here he beats today's AI (+0.68)
3. **Inside run, lines only, turn up only the back.** Empty he stands and loses 5. 100: +0.14. 1,000: +0.40, level with today's AI (+0.42), and through the middle where the play goes. 5,000 and 20,000 add nothing (+0.34, +0.26)
4. **A drill: Receiver v coverage,** receiver at 100, 1,000, 5,000, 20,000 against a 20,000-rep cover man: open 22, 39, 74, 89% (measured 06:51, before the retrained file of 06:56: say "about")

**What will look wrong, and is:**
- **Everyone learned at once isn't football yet.** Passes: thrown after about 1.5 s, gaining yards on 3 in 10. Runs with the line learned: about 3 yards against today's 8.7. Turn men on one group at a time
- **More isn't always better.** All curls v zone, the passer is +0.44 at 5,000 and -0.56 at 20,000
- **A learned back turns the toss up inside**
- **Learned cover men are worse than today's** (today's let up +0.43 a pass, learned ones +0.82 at 20,000, down from +2.07 at 100), and nobody has learned to guard an area; the screen says so
- **The assignment dial shows little** between EPA only and Full, and for the cover man Full is worse. Off is plain to see: he stands
- The percentages are what a man thinks, not what happens

**His first decision:** the finer choosing (`rt-finer`, or inside round two). With the minds of 07:40 it took 20,000-rep runs from -0.25 to +0.33 and passes from -0.17 to +0.09 (one seed; where the back went was not looked at); not measured with main's files now. One old test must change, which needs his yes
- Not checked: a real phone (speed, sound, touch), the other looks (trips, four wide, two tight ends), "Keeps learning" over many snaps

## The walk of round two (#995, `rt-round_two` a9c7c1e0), 10:04 ET
**Does it hold up? Yes.** Six drills and eight plays, upright and sideways: 272 reps and snaps, all ended, 0 page errors, every button reachable, nothing cut off. Scope: sideways I played only the first 6 to 10 or so reps of each drill (my own time limit), not every setting; plays sideways at 1,000 on their first part, upright at 1,000 and 20,000 on every part. A real phone not tried

**Which one should J's page be built from? Round two, in my view.** It isn't better everywhere (everyone on the same dial, zone, EPA a snap; 360 passes, 240 runs a cell, so 0.1 to 0.2 either way is luck; one trained seed):

| Level | Passes: main, round two | Runs, lines only: main, round two |
|---|---|---|
| 100 | +0.03, **-0.69** | -0.57, -0.50 |
| 1,000 | -0.53, **+0.03** | -0.44, **+0.55** |
| 5,000 | -0.48, **0.00** | -0.15, **-0.70** |
| 20,000 | -0.17, -0.27 | -0.32, **-0.06** |
| Today's AI | +0.42 | +0.46 |

- **For it:** the step from 100 to 1,000 is plain to see on passes and runs; on main the passer at 100 reps looks better than at 20,000. The drills climb more evenly (pass blocker 8, 24, 38, 48, 64%; the rest as before or better). The cover man gains at last (receiver open 96% against an empty one, 82% against a 20,000-rep one; was 93 and 89). The assignment dial no longer points the wrong way for him
- **Against it:** a deep dip on runs at 5,000 (inside run 10% gain yards). **All 22 is worse at 20,000:** passes -0.80 (main -0.36), runs -1.01 (main -0.69). Nobody should show all 22 as learned on either
- **The back's file (RT and RP differ):** with it, points are much better at 1,000 and 20,000, and **the inside run often goes wide**: alone at 1,000 he crosses in the middle on average, but 8 in 10 runs fall anywhere from 11 yards left to 13 right (drill mind: 1 left to 6 right; today's AI 0 to 2). At 20,000 his toss goes wide, 7 to 18 (today's AI 5 to 6). With the drill mind everyone-learned runs are -0.02, -0.67, -0.62. I would keep RT's file and tell J plainly; it is his eye that decides
- **If the page is round two, the brief's first look changes:** Mesh to All curls with **everyone** at 100 then 1,000; Outside toss, lines only, everyone at 100, 1,000, 20,000; then only the passer, whose climb holds here too (-0.63, -0.28, -0.21, +0.19). Skip 5,000 on runs. Warn him that an inside run may bounce outside
- 10:07 ET | `rt-round_two` is now 3823cd73: only documents changed since the walk at a9c7c1e0 (no difference in `src/` or `engine/`), so the walk stands for it

## For J's page (round two with main in it: `rp-round_two_on_main` 0581e784), 10:45 ET
Played upright: 27 snaps, all ended, 0 page errors. Against the branch walked at 10:04 only `full/session.ts` differs (it opens on 3rd and 4), so that walk stands. My earlier "try first" numbers were on 1st and 10; **these are on 3rd and 4, as the page opens** (zone, smallest part of the field, full assignment, one trained seed; EPA a snap)
1. **Y-cross, turn up only the passer: every step is better.** 100: -1.08 (1% gain yards). 1,000: -0.81 (31 of 150 lost to the other side). 5,000: +0.53. 20,000: **+1.84**, 85%, better than today's AI (+1.16). 150 snaps a step
2. Only the passer over all six passes: -0.96, +0.07, +0.06, **+1.02** (today's AI +0.72). Mesh and Four verticals jump at 1,000, **dip at 5,000**, come back at 20,000
3. **Outside toss or Inside run, lines only, everyone: 100, 1,000, 20,000.** Inside run -1.12, +0.17, +0.68 (today's AI +0.67). Toss -0.50, +1.12, +0.46 (+0.70). **Skip 5,000:** the inside run gains yards on 6%. The inside run may bounce outside
4. Everyone on passes: -1.03, -0.67, +0.16, -0.03 (today's AI +0.81): better than nothing, not football yet
