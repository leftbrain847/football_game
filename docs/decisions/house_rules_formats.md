# House rules: three formats on trial

- **J, 2026-12-29:** "I can't decide which house rules format I like most, so give me a toggle for all 3 so I can continue UAT with each and decide on 1." Built the night before as three branches (`ha-the_sentence`, `hb-chain`, `hc-start_from_idea`).
- **One switch at the top of the House rules tab:** Sentence (one large sentence, every word a tap), Chain (cards from cause to reward), Idea (start from a kind of play, two or three questions). Default Sentence; the pick is kept on the device.
- **One draft.** The formats change the same rules in place, so a switch loses nothing, unsaved edits included. Saved rules are the engine's own list as before: "that caused" is `moveBeat` in all three.
- **Dropping a format is deleting its folder,** its test and its line in `src/client/sandbox/formats/index.ts`. With one left the switch goes.
- **One practice-snaps setting, one meaning:** 100, 300, 500 or 1,000 (the standard, saved as nothing, today's practice untouched). A smaller size scales every count together: the first season's snaps, half as many in later seasons, what a rule must have paid, and the cap of double for rules that seldom pay. The bar for believing a trait does not move. (Chain's branch practiced exactly the picked size every season; that meaning was dropped.) House rules only: physics practice keeps its own size. Outside a league the number is only for Try it and is not saved.
- **What practice finds** (`PRACTICE_FOUND`, shown by Chain and Idea) is measured under that meaning; Chain branch's own table was not and is gone.

