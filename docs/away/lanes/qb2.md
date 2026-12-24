# Lane QB2 (ball placement, item 6)

- 20:38 the guide split lane QB between its two chats; this one is QB2 (its test push is `qb-armed_2`).
- 20:47 started item 6 on `qb2-ball_placement`.
- 21:05 measured and tuned: first try made every deliberate drag win (the receiver erased the passer's miss); fixed, numbers in docs/decisions/ball_placement.md.
- 21:09 played it in headless Chrome at 390x844 and 844x390: ring, callout and catch all show.
- 21:12 PR #446 opened. 21:15 independent review: pass with nits; the drag now reads the snap's own config, tests tightened, notes say what a tap beside a dot does.
- 21:17 off is `main` to the bit: 55,354 ticks hashed the same (engine and a person's throws).
- 21:17 with #429 taken in (scratch merge, every conflict is "keep both"; branch `qb2-with_body`), all tests of both pass. For lane QB and TQ: on this harness #429 alone moves the engine's QB from 65.7% on 1,798 throws to 69.8% on 1,658 (he throws it away more). Its own 160-game check read level, so look before turning it on.
- 21:20 false conflict from #428's squash cleared (same tree checked first); CI queued on 8aabdc79.
- 21:22 exploit search: no new money play (docs/decisions/ball_placement.md).
- 21:25 follow-up on `qb2-placement_help`: a hint and a help row while the feature is on. PR once #446 is in.
- 21:30 for IN: `qb2-for_all_features` sits on top of `in-all_features` (at 5b5750f7) with ball placement and #429's newest version in, conflicts settled, 359 tests pass. `gather.sh` would have dropped `qb2-ball_placement` as a conflict. A first push of that branch at 21:29 did not compile (my merge clean-up); replaced at 21:31.
- 21:32 for TQ: with every ready feature on, 48 snaps a cell, no money play from the drag. Averages, yards / picked: placement off, tap 6.8 / 6.6%; on, tap 7.0 / 5.9, up the field 8.2 / 5.7, outside 7.2 / 5.3, back 5.9 / 5.1. Best snap 25.2 yd (smash, slot man, 2.0 s, up); best tap without it 20.6.
- For MO and CT: `ball.place.height` (high / chest / low) says which catch clip fits.
- 21:34 to 22:05 no workspace (account at its running-chat limit).
- 22:12 `qb2-for_all_features` moved onto `in-all_features` 7e0270b9: 573 tests pass, `fuzz.mjs --n 200` clean, played upright in a browser with everything on.
- 22:13 PL's worst thing 3 (the throw is for the wrong man), 1,560 throws at a random receiver's dot with every feature on: placement off 468 name the wrong man; on, 0 for a tap and 20 for a 2 yard drag (two dots close together, slants and mesh).
- 23:20 in the last all-features build. 00:10 #446 was green twice but `main` moved first both times; took in #429 and #441, and folded `qb2-placement_help` in to save a CI run.

## Questions
- Q1: a drag held 650 ms leaves as a bullet. Recommendation and default: keep it; one number (`DEFAULT_PLACEMENT_DRAG.bulletMs`) if it feels early on a phone.
- Q2: shares files with #429 (qb slot, `launch`). Default: whichever merges second takes main in and keeps both `body` and `placement`.
