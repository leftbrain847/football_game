# Orders

Read only from `origin/main`. Only the guide edits this file. The guide for this run is the chat that wrote this pull request; "12.31.26.3 Football Guide" and earlier guides are off this run and off the "What changed today" page.

## J's calls

- 2026-12-31, 17:07 ET: "check against alll outstanding work/ non-live/ non/main work in what's changed. Approved to alll but 4, let's discuss. Confirm coaches can and will invent new plays each offseason and. Have them tested with their matrix. Then, away-run, plan, schedule and build"
- 2026-12-31, 17:11 ET: "Coaches slider and players slider. Both default to 1.0 with a clear explanation of what that means and what movement in either direction means."
- 2026-12-31, 17:17 ET: "Your defaults sound fine to me. I'll be back tmw afternoon. Build and iterate on slider values. This new rules engine is a big change - I want a point documented that I can roll back to/ switch away from if needed. I intend to abandon the old system if this looks good, but just in case. Again, check and resolve. Conflicts with artifact (confirm) and plan its work in to."
- 2026-12-31, 19:44 ET: "OK to merge football_game #815, #816, #817, #818 and #819, each once its checks are green." #815 and #818 are in.
- Taken as: build the new system switched off; the planned items on the page are built too. Only the numbers in his 19:44 call are approved; everything else in rule 6 is held.

## What was checked against what (17:30 ET)

- **#801** (evolving defenses, red) edits the same league files and pins: held, NE only. **#794** is out of date: closed. **#525** covers part of what NX does and edits `learn.ts`: left alone; NX reads it for ideas. **#565, #557** edit `world.ts` and the rules screen: left alone; the sliders go by adaptation speed, away from house rules. **#584** moves pins: left alone. **#603** doesn't touch any of this.
- **"Moves too strong"** also asks for a change in real games, which moves league results: tonight only the drill.
- **`co-coaching`** and **`sd-reads_by_level`** clash with main: PC and PB rebuild them. **`as-evo_speed`, `db-wire_books`**: NE sorts them.

## Orders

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
