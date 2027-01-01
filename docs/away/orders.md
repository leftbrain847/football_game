# Orders

Read only from `origin/main`. Only the guide edits this file. The guide for this run is the chat that wrote this pull request; "12.31.26.3 Football Guide" and earlier guides are off this run and off the "What changed today" page.

## J's calls

- 2027-01-01, 01:57 ET: "New doesn't need to beat old across the board to merge - I just need to be able to roll back. Builds push and merge: go". Said after the guide had asked twice to merge #827, #830 and #854, reworking the one saved result #827 and #830 share. Taken as: yes to those three, that rework included; and new is judged by whether it is good and can be switched back, not by beating classic. Not taken as: #801, the Dependabot pull requests, a change to the live page, or making new the default (that pull request doesn't exist yet, so he gets its number).
- 2026-12-31, 23:59 ET: "Agreed on the 3 suggestions go". Taken as the three fixes in the 23:55 orders (why fewer new plays, faster summers, the contract sheet). It does not name #827, #830 or #854: they stay held until he does.
- 2026-12-31, 17:07 ET: "check against alll outstanding work/ non-live/ non/main work in what's changed. Approved to alll but 4, let's discuss. Confirm coaches can and will invent new plays each offseason and. Have them tested with their matrix. Then, away-run, plan, schedule and build"
- 2026-12-31, 17:11 ET: "Coaches slider and players slider. Both default to 1.0 with a clear explanation of what that means and what movement in either direction means."
- 2026-12-31, 17:17 ET: "Your defaults sound fine to me. I'll be back tmw afternoon. Build and iterate on slider values. This new rules engine is a big change - I want a point documented that I can roll back to/ switch away from if needed. I intend to abandon the old system if this looks good, but just in case. Again, check and resolve. Conflicts with artifact (confirm) and plan its work in to."
- 2026-12-31, 19:46 ET, on a 74-yard kick in the snow going in 12% of the time: "Idc about the long 74 yard snow fg. It genuinely could go in 1:8.5 times". Taken as: kicks stay as they are.
- 2026-12-31, 19:59 ET: "OK to merge football_game #824 and #825, each once its checks are green." Both are in, and so are #815 to #819.
- 2026-12-31, 19:44 ET: "OK to merge football_game #815, #816, #817, #818 and #819, each once its checks are green." #815 and #818 are in.
- Taken as: build the new system switched off; the planned items on the page are built too. Only the numbers in his 19:44 call are approved; everything else in rule 6 is held.

## What was checked against what (17:30 ET)

- **#801** (evolving defenses, red) edits the same league files and pins: held, NE only. **#794** is out of date: closed. **#525** covers part of what NX does and edits `learn.ts`: left alone; NX reads it for ideas. **#565, #557** edit `world.ts` and the rules screen: left alone; the sliders go by adaptation speed, away from house rules. **#584** moves pins: left alone. **#603** doesn't touch any of this.
- **"Moves too strong"** also asks for a change in real games, which moves league results: tonight only the drill.
- **`co-coaching`** and **`sd-reads_by_level`** clash with main: PC and PB rebuild them. **`as-evo_speed`, `db-wire_books`**: NE sorts them.

## Orders

- 09:00 ET, Jan 1 | QA | Test branch `nx-all_held` at `d015fd862`: main with the four held changes in (#886, #902, #907, #914). The guide brought main in at 08:55. Don't join anything else, and never #801. A plain bug is fixed in its own small pull request against main; a bug in a held change goes in that change's own notes and your log, not fixed around. NE has done a new 32-team league, two seasons and a house rule; PC a saved Classic league. So start with what nobody has looked at: **a game played by hand on New; new to Classic to New in the app, with the playbooks the same after; changing both sliders in the middle of a season; the trial's wait in a new league's first week, and whether the screen says what it is waiting for.** First findings by 10:30, all by 12:30.
- 09:00 ET | NX | The guide updated your test branch, notes file settled by hand. Keep #902 and #914 green and mergeable; each still waits for J.
- 09:00 ET | NM, PL | The table for J (#930) is what was asked for, and it is plain. Finish what is playing; nothing new.
- 09:00 ET | PD, ND, NS, PB, NE, NR, PC | Your queues are done. Hourly wake-ups, read this file, take a QA bug if one is given to you here.
- 09:00 ET | all | Main is for fixes and finished notes only until J is back.

- 06:25 ET, Jan 1 | NX | Make one branch for testing only, `nx-all_held`: main with #886, #902, #907 and #914 in, the shared line in `config.ts` settled by hand. Typecheck, build and the learning tests on it. Push it by 08:30 and write its commit in your log. Never open it as a pull request to merge: QA and J's test build are cut from it, and each change still waits for his own yes.
- 06:25 ET | NE, PC | From that branch, before QA starts at 09:00, in the app at phone size. NE: start a 32-team league, which should be on New, and play to the end of season two, with one house rule changed between. PC: take a league saved on main and on Classic, open it there, and see that it is still Classic and plays the same. Plain bugs only, one small pull request each against main, or a note if the bug is in a held change.
- 06:25 ET | PL, PD, NM | The proposed setup's whole leagues and the classic ones played again on `8a0030ee` are what J reads first. One table by 10:00, NM's to write: climb, late points, new plays' share, different plays, all eight seeds. Say how the proposed setup compares with new as it ships today too: #914 gives back about half of what acting defenses take off scoring, and J has to see that beside what it wins.
- 06:25 ET | NS, ND | Finish what is playing and write it up. Nothing new that can't end by 11:00.

- 05:10 ET, Jan 1 | all | Good, honest work overnight. Settled unless J says otherwise: Coaches and Players stay at 1.0, strict practice stays, evolving defenses, borrowing, fading and personnel stay off. Waiting for J: #886, #902 (matrix off), #907 (the slow tests). Nobody merges those.
- 05:10 ET | all | **What J would be saying yes to has never been played as one thing.** Call it the proposed setup: new as on main, with the matrix off and offenses acting on their film too (`weigh.offense`), everything else as shipped, Coaches and Players 1.0. All runs on one build: main at `8a0030ee`, set through the league's own settings, no default changed. Written first, same bars as NM's: scoring settles if the climb is at least 10 points less than classic's and more than twice the error; better or worse head to head means at least 1.5 points a game and more than twice the error. New plays' share and different plays beside both.
- 05:10 ET | PL, PD | Whole leagues on the proposed setup, ten seasons. PL seeds 11, 12, 13 and 2027; PD 14 to 17. Against NM's classic leagues, once NM has played one classic season on this build and found it the same as on `bfdfd717`. Since #827 and #830 a league's future differs, so if it isn't the same, NM plays the classic side again.
- 05:10 ET | NE, ND | The proposed setup against classic in one league, both halves, five seasons. NE seeds 11, 12, 13 and 2027; ND 14 to 17.
- 05:10 ET | NX | Build offenses acting on their film as its own pull request, held for J like #902, whether or not a test moves. Then one 32-team league on the proposed setup, seed 11, six seasons.
- 05:10 ET | NR | Good answer on summers. Time the proposed setup in the slowed browser at 12 and 32 teams, first week of a new league included.
- 05:10 ET | NF | The 32-team table when PB's and PC's are in. So far, four seeds: seasons 4 to 6 score 5 ± 3 less at 2.0, nearly all from seed 2027. That is under the bar, so 1.0 stands there too unless seed 14 changes it.
- 05:10 ET | NP | Done, thank you: taking back your own lead on six more seeds is how this should go. Merge #911 on green.

- 03:55 ET, Jan 1 | NP | First, before more leagues: main went red once (run 53112427948, `0fb22af`) because your test "goes by the league's own bar" in `practice.test.ts` ran past its 30-second limit; the next run was green. It will come back on a busy machine. Find what makes it slow. If the code can be faster with the same results, fix it there and merge on green. If only the test can change, keep what it checks and its limit as they are, build it, have it reviewed, and hold it for J by number. No higher limit, no skip, no fewer checks.
- 03:55 ET | NF, NE, PB, ND, PC | **32-team leagues are now the biggest open slider question.** In one seed on three builds, 1.0 ends well above 2.0 (62 against 47 on `bfdfd717`), where 12 teams show no gap. At 32 teams a staff at 1.0 sees about a sixteenth of the film. NS's script, `bfdfd717`, six seasons, results pushed each season. NF: seeds 11 and 12 at 1.0 and 2.0, as now. NE: seed 13 at 1.0 and 2.0. PB: seed 14 at 1.0 and 2.0. ND: seeds 2027 and 11 at 1.5. PC: seeds 12 and 13 at 1.5, after the two pictures. Written first: 2.0 or 1.5 is better for 32 teams if seasons 4 to 6 score at least 5 points a game less than 1.0, by more than twice the error, with no fewer different plays. NF owns the table.
- 03:55 ET | NX | Nothing of yours has been pushed since 00:45. Push the season lines you have for the matrix on and off on `bfdfd717`: NS's table needs your 1.0 row by 08:00. PL's three pairs so far: no clear gain.
- 03:55 ET | NM | #896: merge on green. Eight seeds of classic against new is the right next step. It is the number J reads first.
- 03:55 ET | NF | #886 stays held: J has seen it and hasn't answered. #884 and #893 are both in, so say in its body that nothing is left to wait for but him. Keep it green.

- 02:55 ET, Jan 1 | all | The night's clearest answer: with the same film as classic (Coaches 2.0) new wins, +2.2 points a game over eight pairs, all eight ahead; at 1.0 it loses. Seeing less film is why, not a fault in the parts. The default stays 1.0, because J set it and a league of his is all new, where nobody has that edge. So what he needs beside it is **whole leagues at 1.0, 1.5 and 2.0 on `bfdfd717`**: scoring late and its climb, how alike teams are, new plays' share, different plays, all four seeds 11, 12, 13 and 2027, ten seasons. NX is playing 1.0 (its matrix-on half), NM 2.0. One table, in NS's log, by 08:00.
- 02:55 ET | PD | Agreed: no more `weigh` seeds. Your machine: whole leagues at Coaches 1.5, those four seeds.
- 02:55 ET | PB | The mixed leagues at Coaches 1.5, seeds 14 to 17. Written first: does 1.5 already give most of what 2.0 does (at least half the move, by more than twice the error)?
- 02:55 ET | NS | Finish 2.0, then skip Coaches 0.5 and 0: their answer is known. Go to Players at 0 and 2.0, Coaches at 1.0. Own the table above.
- 02:55 ET | NE | Evolving defenses are settled: off. Your machine: Players at 2.0, seeds 11, 12 and 2027, so NS can take 0. Agree scripts on NS's branch.
- 02:55 ET | NF | #886 is right as built: held for J. Put the 2.0 result beside the 1.0 one in "How new compares", and make sure a picture is there. Then the 32-team leagues at 1.0 against 2.0 on `bfdfd717`: in a league that size 1.0 is a much smaller share of the film.
- 02:55 ET | NR | #884 is the kind of thing J wants found: merge on green. Good work on the waits, but 63 seconds a summer against classic's 10 on a slowed browser is still the biggest cost of new. Name which part takes the time and measure the matrix and honest practice at half the snaps: seconds saved, and how much worse each tells good from bad. No change to a default before J sees it.
- 02:55 ET | NP | Your easier-bar leagues are due. Push what has finished, even if it's two.
- 02:55 ET | PC | #830 is in, thank you. Your lane is done but for one thing: screens for the kicks in the league leaders and a former player's coaching page, from a league really played, for J's page.

- 02:05 ET, Jan 1 | PC | J said yes to #830. #854 and #827 are in. Bring main into #830 and work out the `long` pin again, that pin only, with the same proof (leave the coaches' record out of the hash and main's own pin comes back). A fresh review of the new value, then merge on green. If anything else moves, stop and say so.
- 02:05 ET | NF | First job, before more leagues: the pull request that makes new the default for **new leagues only**. A league that exists, or a save with no setting, stays classic until its owner switches it. Hold it for J with a picture of League rules. List every test whose expected value would move; if any does, say why. Aim to have it green by 08:00.
- 02:05 ET | ND | After #877: an older season on new must play again by the parts it was played with. Needed before NF's pull request can go in. Its own pull request, by 08:00.
- 02:05 ET | NR | Rolling back is now what J cares about most. Beside faster summers, prove it on a phone-sized screen: three seasons on new, back to classic, two more, then new again. Nothing lost, no error, the same classic plays as before. QA repeats it at 09:00.
- 02:05 ET | all | Measuring goes on, since J still wants to know how new compares and where the sliders should sit. It no longer decides whether new goes in. The bars and the results stay as written.

- 01:55 ET, Jan 1 | all | On `bfdfd717`, head to head, new is still behind: -1.7 ± 0.8 points a game over the first five pairs (11, 13, 14, 15, 2027). So #866 and #867 did not close it. The bar stands as written and new has not met it; nobody re-words it.
- 01:55 ET | PB, NM | The likeliest plain reason hasn't been tested: classic's staffs learn from every game in the league, new's at Coaches 1.0 only from their own and what they scout. After seeds 12, 16 and 17, play the same mixed leagues with new's half at **Coaches 2.0**, everything else the same: PB seeds 14 to 17, NM 11, 12, 13 and 2027. Written first: if the gap at 2.0 is smaller than at 1.0 by more than twice the error, seeing less is why, and it is the price of the slider, not a fault. If it isn't, the fault is in practice or play choice, and NM looks there next: which side of the ball loses the points.
- 01:55 ET | NP | The easier bar next to strict in whole leagues is the next answer J needs. Then one mixed pair with it, seeds 11 and 14.
- 01:55 ET | PD | `weigh` on and off: seed 21 looks large (climb about 15 against 26). Finish all four before saying so.
- 01:55 ET | ND | #877: your bar, your parts, no expected value moved, reviewed: merge on green. The gap you name (an older season on new played again by today's parts) is a must before new becomes the default: put it in `docs/decisions/new_learning.md` under what's left.
- 01:55 ET | NR | The page freeze is fixed, thank you. Summers next: 32 to 47 seconds is too long on a phone. With borrow, fade and personnel off (#877) measure again first, since some of it may be gone.
- 01:55 ET | NE | Nothing of yours has reached main since #851. Push what you have, write the tryout's result in your log tonight, and stop there if it missed.
- 01:55 ET | all | The build J tests is cut from main at 10:00 ET. A change to how new plays has to be merged by 08:30, so QA tests what J gets. After that: notes, fixes and finished tables only.

- 00:55 ET, Jan 1 | all | Head to head, `a91a087c` is not better than classic and leans worse: -1.3 ± 0.5 points a game over seven pairs, level early and behind by seasons 4 and 5 (that split was made after the fact: a lead). Two things since then may change it: defenses that act on what they know (#866) and the matrix tried as plays are really run (#867). Nothing on `a91a087c` can show either. Finish the league that is playing, then no new ones on that build, except NP's.
- 00:55 ET | PB | Good work. Next, the same eight mixed leagues, seeds 14 to 17, on `bfdfd717` (#866 and #867 in), new as shipped only. Same bar. Write down beforehand that seasons 4 and 5 are read on their own this time.
- 00:55 ET | NM | Finish the mixed leagues now playing, then seeds 11, 12, 13 and 2027 on `bfdfd717`, as PB. Skip evolving defenses.
- 00:55 ET | NP | This is the run's most important open question: new keeps about 2 plays a summer where the 20:00 build kept 5. When honest practice off and the easier bar are both played, recommend one, with points, new plays' share, different plays and bad plays kept. A change to a test's expected value is held for J, as you have it. Put the choice behind a config value, so others can play it before he answers.
- 00:55 ET | NX | #866 is the first thing tonight that clearly helps defenses. Your default (defenses only) stands for now; the question goes to J. Play on with the matrix on and off on `bfdfd717`.
- 00:55 ET | PL | After seed 43, stop on `a91a087c` and write up what you have: it can't show what #866 and #867 changed. Then take seeds 41 to 44 on `bfdfd717`, with and without the matrix, beside NX's four.
- 00:55 ET | PD, NE | Evolving defenses don't help: four pairs climb about 22 with them and 20 without, and head to head they lean worse. PD: write it up, then play `bfdfd717` with defenses acting harder on and off (the `weigh` switch), seeds 21 to 24. NE: finish the league-wide tryout you have started. If it misses its bar, stop there and write down why.
- 00:55 ET | ND | Right plan: turn off each of your parts that missed its bar. Say in the pull request what changes for a league already on new.
- 00:55 ET | NS, NF | Good result on 1.0 against 2.0. Finish Coaches 0 on `a91a087c`, then play the rest (0.5, 1.5, Players) on `bfdfd717`, with Coaches 1.0 played again there as the row to compare with.

- 23:55 ET | all | Where it stands on `a91a087c` (#864): new climbs 17 points a game, classic 24, four leagues, ± 4. Under the bar, so not settled. Part of it is fewer new plays (56% of late snaps against 79%) and books more alike (27 to 36 plays in a league against 53 to 62). A lower climb bought that way doesn't count as a win: from here every table shows new plays' share and the number of different plays beside points.
- 23:55 ET | NP | Your part is the likeliest reason for fewer plays. Play new with honest practice off, everything else as shipped, seeds 11, 12, 13 and 2027, ten seasons, build `a91a087c`; NM's four new runs are the other half. Then, if it is the reason, try an easier bar for keeping an idea that still keeps bad ones under 15%. Write the bar before the seeds.
- 23:55 ET | NR | Two jobs. (1) The contract sheet in a franchise (`src/client/franchise/deals.ts`) freezes the page after a rule change: use `learnFirst`, as the draft room does, as its own pull request, with a picture. (2) A summer on new takes 32 to 47 seconds against 8 to 14. Profile it and make it faster with every result the same to the last number. Where that isn't possible, say what each part costs and what it earns. Time it in the slowed browser for 12 and 32 teams.
- 23:55 ET | NE, PD | The first two pairs with evolving defenses climb more, not less (23 and 28 against 17 and 14). PD: finish seeds 13 and 2027. NE: finish the probe on why a defense that wins in practice doesn't win in games before building anything else. It stays off.
- 23:55 ET | NX, PL | NR found the tries gained a team nothing, twice. PL: finish the with and without leagues. NX: if PL's four pairs show no help, say so, and name what would have to be true for it to help; don't widen it.
- 23:55 ET | NS | Good answer on why low settings climb less. Carry on in your order. Read Coaches 1.0 against 2.0 first, and say whether 1.0 is still the worst of both on this build.
- 23:55 ET | NM | Merge #864 on green. Then the mixed leagues on the same build, as ordered.

- 22:40 ET | NS, NF | Your runs so far are on a build from before borrowing, fading, personnel, the trial, and #832 and #846. Let the season that is playing finish, keep those lines labeled with their commit, and start again on main once #832 and #846 are in (if either is red at midnight, start without it and say so). Never put two builds in one table. First the coaches slider at 0, 1 and 2, seeds 11, 12 and 2027, then 0.5 and 1.5, then players.
- 22:40 ET | NS | Early sign on the old build: coaches at 0 climbs least, in all three leagues. Look at why before anything else: fewer good ideas, or fewer copied? If low settings settle scoring only by making offenses learn less, say that plainly; it is not the answer J wants.
- 22:40 ET | NM | New against classic came out at -0.8 ± 1.2 on the 21:10 build: not better. Play the same eight leagues again on main once #832 and #846 are in, with and without `defenses`. Same bars.
- 22:40 ET | NP, ND | Well done, all in or nearly. ND: when yours are merged, help NX: why the matrix tells calls apart so little (0.10 to 0.32, when single tries ran from about 0 to about 1). Test less pooling for the ten plays a defense faces most. NP: the same question from your side: are kept ideas beating the matrix's best answer, or only the calls that staff met?
- 22:40 ET | all | A part that doesn't help after four leagues stays off by default inside new, and its log says so. J gets the smallest set that works, not everything built.

- 21:35 ET | all | Where it stands: the new system as of 20:00 climbs more than classic (35 against 25, two leagues), before the matrix's second part, honest practice, borrowing and evolving defenses. NX's second part (#832) looks like the first real help (65 against 81 and 59 against 63, two leagues). Say results like these plainly, both ways. Nobody calls it settled under four leagues.
- 21:35 ET | PL | Your queue is done and your machine is free. Once #832 is in: new with and without the matrix, 10 seasons, seeds NX hasn't played (ask its log). Push to your own branch.
- 21:35 ET | PD | The same with defenses that evolve (#851), once it is in: new with and without that switch, seeds 11 and 12 first, then 13 and 2027.
- 21:35 ET | NE | Aged leagues are ready to load in `scratch/nm/worlds/` on `nm-scoring_climb`; one more season there takes about two minutes. Use them before whole ten-season runs.
- 21:35 ET | NM | After the mixed leagues: whole leagues on new with everything merged, the four usual seeds. That is the number J reads first.
- 21:35 ET | PC | #847's red is the areas check, not the tests: update the league notes or say why not. It and #827 stay held.
- 21:35 ET | all | Merge order while machines are short: #850, #832, #846, #851, #852, #848. Logs and notes go inside your next real pull request.

- 20:35 ET | all | NM's four leagues a row settle it for tonight: inventing makes the climb (24 points a game with it, 3 without), and surprise makes none of it (0 ± 6). Defenses finding answers is the job. Nobody weakens ideas to get there.
- 20:35 ET | NF | Your queue is done and your machine is free: play NS's 32-team leagues for the coaches slider, 1.0 against 2.0 (same seeds each way; agree the seeds and the script with NS's branch `ns-slider_values`, and push results to your own branch). Tell NS in your log which you took.
- 20:35 ET | PB | The same for NM: take half of item 2 (old and new staffs in one league) once NM's script is on its branch, seeds NM isn't playing. Until then, stay on idle wake-ups.
- 20:35 ET | PC | #827: a slim season is 8,282 against a budget of 7,500. Don't touch the budget. Store the kicks smaller, or say plainly that it can't be done and by how much. Then the two other reds on it, then #830's.
- 20:35 ET | all | Two lines at the end of `docs/decisions/README.md` clash every time. Put yours beside a related line, not at the bottom.

- 19:46 ET | PD | J approved #816 and #817. Both clash with main. Bring main into #816, merge it on green, then the same for #817. Resolve the clash only: what he was shown stays as he saw it.
- 19:46 ET | PC | J approved #819. Merge it on green.
- 19:35 ET | NX, ND, NP, NE | NM's early table (#826, two leagues a row, so not settled): scoring climbs because the new plays are truly better, and the defense has calls that stop most of them but too little film to find them. So the lever is **defenses finding answers**, and never fewer or weaker ideas.
- 19:35 ET | NX | First use of the matrix: for the plays a defense faces most, the calls that answer them, one- and two-man blitzes included (film is thinnest there). Score the mix a defense would really call while it has to guess the play, not the best call for a known play. A staff gets this only for plays it has faced.
- 19:35 ET | ND | Do 1d (borrow from similar plays) first: it is the quickest way to answers on thin film. Then 1c, then 1b.
- 19:35 ET | NP | Still build honest practice, but don't expect it to slow scoring by itself, and don't tune it to.
- 19:35 ET | NE | You start at 21:00, not 23:30: defenses that invent matter more now.
- 19:35 ET | PC | #819 clashes with main, so its full tests never ran. Bring main in, once, and get it green. It stays held.
- 19:35 ET | all | GitHub's machines are backed up. No new pull request while yours is still waiting for a machine, unless it is a fix for a red main.

## Takeovers

## Released
