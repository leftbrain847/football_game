# Lane RD

- ARMED RD 05:10 ET: skill loaded, repo leftbrain847/football_game confirmed, orders.md read, next wake-up 05:38
- 05:25 ET: pushed `src/game/learned/record/` (branch rd-snap_record): `types.ts` is the join for RS, RT and the drill lanes (usage note at its top), `match.ts` has `matchesAt(state, config, before?)`: who each of the 22 should look at now and in which of the six matchups. No other lane's file is touched.
- 05:25 ET: items 1 and 2 built and tested (30 tests in test/game/learned): eligible, assignments, matches, EPA if targeted (estimate and measured), the recorder. Works with no lines and with only lines. PR next, then item 3 (each man's number on a paused rep).
- 05:32 ET: #954 merged (items 1 and 2).
- 05:35 ET: item 3 built on `rd-film`: a card that stops the last snap at any moment, shows who each man was on and each eligible man's EPA if thrown to then (formula, and the throw played out). Try `dev/snap_film.html?play=stick&seed=2`.

## For the guide
- **Urgent, before the play tests' PR:** `rs-together` and `rt-plays` carry #958's code (they merged `rd-film` while it was open: `src/client/game/snap_film.ts`, `.css`, `src/game/learned/record/film.ts`, `measure.ts`, `dev/snap_film.*`). Merging either would bring in what is held for J. Please have RS take it out first. I had written that RS could take it from my branch: that was wrong, and I withdraw it.
- R4: today's catch formula is too gloomy (expects 33 to 40%, 50 to 54% are caught). Train the passer on throws played out (`measureTargets`), never on the formula.
- 05:42 ET: #958 (the film) is green, and not merged: this session's own safety check refused the merge. It waits for J: "OK to merge football_game #958". Nothing in the play test needs it.
- 05:42 ET: checked on `rt-plays`: the film works with RT's `Team`, and plays the throws out with the same minds. `drive: () => { const t = new Team(config, sit, men, seed); t.take(linedUp); return (s) => t.orders(s); }` (men with `wander: 0, learns: false`). One pass play, made-up minds.
- 05:42 ET: matching checked on all ten core plays, every part, zone and man: everyone has a man; jobs agree with RP's.
- 06:12 ET: on the guide's 06:05 order: `docs/learned_how.md` next. #958 and `rd-core_and_man` (built on it) stay where they are until J answers.
