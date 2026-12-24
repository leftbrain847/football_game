# Lane QB2 (ball placement, item 6)

- 20:38 the guide split lane QB between its two chats; this one is QB2 (its test push is `qb-armed_2`).
- 20:47 started item 6 on `qb2-ball_placement`.
- 21:05 measured and tuned: first try made every deliberate drag win (the receiver erased the passer's miss); fixed, numbers in docs/decisions/ball_placement.md.
- 21:09 played it in headless Chrome at 390x844 and 844x390: ring, callout and catch all show.

## Questions
- Q1: a drag held 650 ms leaves as a bullet. Recommendation and default: keep it; one number (`DEFAULT_PLACEMENT_DRAG.bulletMs`) if it feels early on a phone.
- Q2: shares files with #429 (qb slot, `launch`). Default: whichever merges second takes main in and keeps both `body` and `placement`.
