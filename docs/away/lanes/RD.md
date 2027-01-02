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
- 06:20 ET: `docs/learned_how.md` written from the code (at the ball and Oklahoma on main; `r1-run_block`, `r2-pass_block`, `r3-coverage`, `r4-throw`, `rs-together`, `rt-trained_minds`). Read, not run.

## For the guide: where a lane does it its own way (details behind the table in `docs/learned_how.md`)
- **R2, small fix, no retraining:** `holdJob(s, side)` asks only whether anybody has the passer. In a play that pays every rusher, and costs every blocker, for any one man's sack. It needs `men`: did *this* rusher get him.
- **R2, needs retraining:** the blocker's `front` option works out the side by itself; `slide_out` and `slide_in` already cover it.
- **R5, needs retraining:** the rep plays on after the catch with three run and three tackle options of its own. In a play the matchup changes to carrier v tackler at the catch, so they are never used there. Ending at the catch also matches R3 and R4.
- **R4:** on main the rusher's job became "stop the completion" (it was "get to him first" in queue.md). He is paid for misses he had no part in. J should be told, whichever way it stays.
- **R3:** paid the chance of a catch, not the catch. It can go, at the price of slower learning. J's to decide once he has seen it.
- **R1 and R2:** one rule for what a blocker knows behind him. R1's doesn't see the runner; R2's is told where the passer is.
- **Oklahoma (RF):** sends a person's buttons, so `in_play.ts` has to translate them. It can send orders like the rest; then it trains again.
- **RT:** three practice plans (long, phone, together) differ in who the opponent is. One plan later, not tonight.
- **RD, mine:** who is matched with whom is hand-written, and for zones it leans on today's zone rules. A zone defender has no mind of his own for guarding an area.
- 06:42 ET: the page checked against the six drills on main. R1's conflict and the two old dives are fixed there, so both are off the list. **Still open: `rs-together` (835a22f38) and `rt-plays` carry the held film.**
- 07:15 ET: page updated for round two and checked against the play test on main. The film is not on main (checked). `rp-plays_watched` still carries it, besides `rs-together` and `rt-plays`.
- 07:11 ET: #969 merged (`docs/learned_how.md`).
- 07:42 ET: who is matched with whom, checked with the trained minds driving everyone (drill files on main, 20,000 reps, full assignment): the eight core plays, small and all 22, zone and man, 15 snaps each, one set of seeds. **Men don't flicker between opponents.** At 7 on 7 a man changes opponent about once in 8 to 16 s (in all 22 passes once in 6 to 8 s, on runs once in 3 s), less than under today's AI on passes (about the same with all 22 in man). He changes matchup less often still: once in 4 s on full runs, rarer elsewhere. So changing opponents is not why learning shows so little in a whole play. Not checked: whether the man he is given is the *right* one, above all in a zone.
- 09:12 ET: queue done, idle, no new PRs (order 09:08).
- **For the guide or RT, one text fix in `docs/learned_how.md`, best put in the held PR itself:** it says round two "goes in only if it makes the men better overall, decided by 09:30". Replace that paragraph with: **"Round two"** below means a change built and trained this morning. It waits for your yes, in one PR. Until then `main` works as the line describes. And in step 3, if the finer choosing is in that PR: "nearly equal" is about 0.03 when he is paid in EPA and 0.01 when his job alone pays him. "When a rep ends" and "Run block: what he can't see" stay as they are on main if R5's and R1's files stay out.
- **Brief line:** every learned man works one way, on one page (`docs/learned_how.md`), with the places that differ. Two calls are J's: what the rusher on the passer is paid for, and whether coverage is paid for the catch or the chance of one. Waiting for him: "OK to merge football_game #958", a card that stops the last snap at any moment and shows who each man was on and what each throw was worth. It is not in the test page.
