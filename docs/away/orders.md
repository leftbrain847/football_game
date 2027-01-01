# Orders

Read only from `origin/main`. Only the guide edits this file. The guide for this run is the chat that wrote this pull request; "12.31.26.3 Football Guide" and earlier guides are off this run and off the "What changed today" page.

## J's calls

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
