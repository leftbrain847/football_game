# Questions for J (overnight run, 2026-12-17)

One line per question: id · question · options · what the run would pick. The run never stops to ask in chat; it
writes here and moves on. J answers on the line (`Answer: ...`) and the next wake-up acts on it.

- A1 · J decided a beaten tackler counts as a broken tackle in league stats (2026-12-17). The change also moves
  injuries (`src/league/injury.ts` maps `brokenTackle` to a "missed" contact, so games resolve differently) and the
  play event stream (plays fingerprint, stepper logs). · Options: (a) accept both and re-baseline the games and plays
  fingerprints and stepper logs in a high-risk PR with independent review; (b) keep injuries unchanged by skipping
  move-sourced broken tackles in the injury code, re-baseline only the play-log goldens. · Run would pick (a), for
  consistency with open-field missed tackles in `yac.ts`, which already get the same injury roll.
  Answer (J, 2026-12-17 03:47 in chat): accept the play log, accept injuries, fix the animation (done in #341).
  Remaining: ANIM-2 (contactsOf keeps the move contact, any beat, per the same answer), then the engine PR with
  re-baselined goldens, high risk, independent review before merge.
- A3 · see PR #343: the new `incomplete.defenderId` changes the league fingerprint hashes. The fingerprint hashes the
  event JSON, so a new field alone moves it (not yet checked whether any result changes). · Options: (a) accept the new
  hashes; (b) keep the field out of the fingerprint. · Run would pick (a) if game results are unchanged.
  Answer (J, 2026-12-17 11:36 in chat): accept the new hashes caused by the incomplete event's new defenderId.
- A3-stamp · PR #343: the A3 hashes are re-pinned (plays, inputs, long; games unchanged), but `test/league/fingerprint.test.ts` "the play log engine version follows the fingerprint" fails: `PLAY_LOG.engineVersion` in `src/league/playlog.ts` is still `4bd72db0-be8a0ffe` (its test says it must move with the hashes). · Options: (a) re-pin the stamp to `992ce2fe-be8a0ffe` in #343 (same pin as the hashes); (b) leave #343 as a draft until you say. · Resolved: J's 15:29 auto re-pin rule (merged in #351).
- A3-review · PR #351 (head b178c54c) is green: app.yml test job passed on b178c54c, and the ablation in the PR body shows the play-log re-pin is caused by the engine stamp (the field alone leaves logs unchanged). MERGED as 6bf2df80.

## Decisions for J (wind-down 17:07)

- a · #353 packaging waiver: the engine change and the re-pins are in one PR, but rule (e) says re-pins are their own PR. · Hold #353 until you say yes or no (rule (e) of the queue says re-pins are their own PR). Answer: (pending)
- b · #353 custom-rule path: brokenTackle also feeds `src/league/gauntlet` BREAK_ONE (the first-down result) and `rules/custom.ts`. Is a change to that first-down result intended? · Please confirm yes or no. Answer: (pending)
- c · Long pin: which is correct, `b433563e` (computed by main before #353's engine change) or `0caf340d`? See `docs/overnight/findings/long_drift.md`. Note: origin/main 6bf2df80 now pins `ef9563c3` (test line 80), which is neither value; the finding was not re-measured at 6bf2df80. · Options to decide: re-pin long to `b433563e` in its own high-risk PR, or fix the audible change first. The 6bf2df80 value needs measuring before either. Answer (J, 2026-12-18 01:00): ACCEPTED. The drift came from approved changes #284 and #241. Recorded in findings/long_drift.md. CLOSED.
- d · app.yml / app_builder template caveat: the long-fingerprint CI job (PR #355) is lost at the next app_builder sync unless it is added to the template. · Needs to go into the app_builder template before the next sync. Answer: (pending)
- e · A3-stamp (playlog engineVersion, stepper pins): answered by your 15:29 auto re-pin decision. RESOLVED. The stepper and playlog re-pins merged under your 15:29 auto re-pin rule only; your 11:36 approval covered the fingerprint hashes, not these. Answer: resolved.
- A1 (engine, brokenTackle on a beaten defender): `test/game/your_staff_watch.test.ts` pins the no-staff Sim drive (`SIM_DRIVE_BEFORE` 2762:5f989ef89daf5). The brokenTackle event moves it to 2762:441b737e85a36; with the push disabled it passes, so the brokenTackle event is the cause. move_anim and tackle_gap pass. Per your 2026-12-17 stop rule this is not re-pinned and the PR is blocked. Question: re-pin `SIM_DRIVE_BEFORE` to 2762:441b737e85a36 (same as the fingerprint and stepper re-pins), or something else?
  Answer: re-pin (J, 2026-12-17: accept the brokenTackle changes and re-baseline the goldens they move). Done in this PR.

## B3 (draft ratings, 2026-12-17)

- B3-a · Shown draft ratings are the middle of the 80% band, not the estimate's mean. The two differ only where the band is clamped to 0–99 (mean 95, sd 8: shown 92). The table, card, radar and fit code read the middle by design (`src/franchise/explore/source.ts`). · Options: (a) keep the middle, as documented; (b) carry the mean through `Known` so sorts, fits and the radar use it. · Run would pick (a) until you say otherwise. Findings: `docs/overnight/findings/b3.md`. Answer (J, 2026-12-18 01:00): no change, keep the middle. CLOSED.
- B3-b · HIGH, TRUTH LEAK: a prospect's card footer shows his true development curve and traits before the draft (`src/client/explore/card.ts:194`, filled unguarded at `src/franchise/explore/table.ts:217-218`). The scouting design lists both as hidden truth (`docs/scouting-design.md:7`). · Options: (a) blank them for pool prospects until scouted, the same gate as personality; (b) show a hidden marker until scouted. · Run would pick (a) as its own medium-risk PR. Not changed tonight because it changes what a player sees. Answer (J, 2026-12-18 01:00): option (a), blank development curve and traits for pool prospects until scouted, the same gate as personality. Being fixed in its own PR.

## B1 (side-to-side glitch, 2026-12-17)

- B1-a · Post-whistle sideways jump: a beaten or tackled man is drawn 0.77 m sideways in one frame at the start of his get-up. The lying root (`placed`) and the get-up root (`m.rest`) differ (`src/client/game/contact.ts`, `case 'down'` / `case 'getup'`). A partial fix (draw from the drawn root, ease into the get-up over 0.3 s) cut the jumps over 0.3 yd per frame from 19 to 13, and 13 are still unexplained, so nothing ships. · Options: (a) I keep tracing the remaining jumps in a follow-up task (per-frame stage trace; `docs/overnight/findings/b1.md`); (b) you decide the intended pose at the lie (the lying root or the get-up root). · Run would pick (a). Answer (J, 2026-12-18 01:00): the presnap/post-whistle jitter is gone (J's UAT). What remains: after a play ends, the ball carrier and tackler shift about a yard. Fix it (overnight 2026-12-18 task 4).
- B1-b · After the whistle, does the carrier lie at his sim position or on the dead-ball spot (median 0.6 m apart)? The "about a yard" J sees is the pile sliding to put the ball on the spot (J, 2026-12-06 rule). Lying at the sim position removes the shift but moves the carrier off the spot, so the drawn ball sits about 0.6 m from his hips, and breaks `run_precision` (pile rests on the spot, x2) and `tackle_gap` tests, which are checks and need your OK to change. Run would pick: sim position. Not shipped. Reference code: branch `overnight/b1a_attempt2_wip`; `docs/overnight/findings/b1.md`. Answer: (pending)

## B2 (first plays lag, 2026-12-17)

- B2-a · Where the first-play lag comes from, and whether to change it. Headless on SwiftShader: the real players' swap runs a 249–263 ms prewarm once per game; every new line-up after that runs a 101–148 ms level prewarm (`src/client/game/world.ts` `setPlay`, `prewarmLevels`), all presnap. The frame-time comparison of plays 1–3 and 6–8 is inconclusive (the live-snap bucket was not captured). The area notes say later snaps reuse cached geometry, which the per-play prewarm does not match. · Options: (a) you profile one first snap and one later snap on a phone (the `__game.detail().prewarmMs` hook plus a frame log) and tell me what you saw; (b) I keep each body's level geometry across line-ups so the prewarm skips them (changes how figures are built, visible behaviour). · Run would pick (a) first; no code changed. Findings: `docs/overnight/findings/b2.md`. Answer (J, 2026-12-18 01:00): the first few plays of a game are very laggy before the snap and after the whistle, never mid-play. Fix it (overnight 2026-12-18 task 5).

## Run 2026-12-18

- T3 · Dependabot can't patch protobufjs 7.6.5 in /reddit (advisory fixed in 7.6.6) because devvit 0.15.7 / @devvit/web 0.15.7 pin it. Findings: run 50205140294, job 154835670168, log lines `security_update_not_possible` and `The earliest fixed version is 7.6.6.` · Options: (a) bump devvit and @devvit/web in /reddit to a release that allows protobufjs >= 7.6.6 (check open Dependabot PRs #230, #231, #236 first); (b) an npm `overrides` pin of protobufjs >= 7.6.6 in /reddit/package.json; (c) leave it. · Run would pick (a) if a devvit release allows it, else (b); medium-high risk, its own PR. Answer: (pending)
- B2-b · PR #369 fixes the first-play lag but puts a loading card at game open: ~39 s on SwiftShader for a league-team game, a guess of 15-25 s on your phone (Learn to play 4.3 s). Most of it is building gear for the first play (~14 s) and the next unit's starters (~16 s, needed before the first change of possession). · Options: (a) merge as is and judge on your phone; (b) trim first: rosterMaxMs to 0 (-6 s), skip the next-unit warm in Daily Drive/Gauntlet; (c) also move gear sewing to a Web Worker in 3D_engine (the real fix, another repo). · Run would pick (b) now, then (c). Answer: (pending)
