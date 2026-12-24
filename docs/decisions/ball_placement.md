# Ball placement (Next gameplay, 2026-12-23; lane QB2, item 6 of the away run)

Off by default, under the "Passing" switch of Next gameplay. Tap to pass is still the only throw, and a plain tap sends exactly what it sent before (`test/game/tap_inputs_pinned.test.ts` is untouched).

- **The drag.** Press a receiver's dot, drag a little the way you want the ball off him, let go: a touch pass there. Still down at 650 ms: a bullet. The drag has to start within the tap's own 300 ms hold (a finger resting on the dot that long has thrown its plain bullet, as before). Back to where the finger landed: nothing. It only moves the spot of the same `throwAt`, 0.8 to 2.2 yards off the dot, so logs and replays need nothing new. A drag begun off a dot throws nothing, as before. Not in Learn to play.
- **What the engine makes of it** (`engine/src/sim/next/qb_placement.ts`, numbers in `next.qb.placement`): ahead of his run is a lead, behind him a back shoulder ball. The height answers the coverage: high over a man underneath, low under a man over the top. A ball aimed at him is nudged off his man by the passer, 0.5 yd at most. The engine's own QB gets the nudge and the height too.
- **What it is worth.** His body shields a ball on the far side of him; a high ball goes to the taller man; high and low are harder to hold. A lead is caught in stride; back shoulder, high and low balls cost him speed.
- **He works to it.** Only for a ball put to a side of him on purpose (a drag, or a person's tap on the ground 0.4 to 3 yards off his dot), over the last 450 ms, to where it was meant to go. Working to where it really came down erased the passer's miss: covered throws went from 40% to 74% complete, and even dragging toward the defender won.

Measured headless (2,000 snaps, six coverage shells, a scripted person throwing to one of his three best-placed covered men; completed / picked):

| | both off | body accuracy only (#429) | both, as the Passing switch ships |
|---|---|---|---|
| plain tap | 37.1 / 10.8 | 34.7 / 10.5 | 38.1 / 9.6 |
| dragged away from the defender | 37.9 / 9.9 | 35.3 / 10.1 | 44.9 / 8.3 |
| dragged toward him | 29.5 / 12.8 | 27.3 / 12.8 | 34.8 / 10.2 |
| the engine's own QB | 65.7 / 1.3 | 69.8 / 0.8 | 70.0 / 0.6 |

Placement alone leaves the engine's QB level (65.9 / 1.1); the rise is #429's, on 8% fewer throws. Not tried on a phone.

Exploit search (2026-12-23, before #429, the 8 pass plays, 5 receivers, 4 hold times, 4 drags of 2 yards, 72 snaps each): no new money play. The best dragged snap is 31.5 yards (smash, the slot man, held 2.5 s), where a plain tap already gets 29.1. Averages, yards / picked: tap 7.2 / 5.5%, up the field 8.4 / 5.9, back 5.6 / 5.2, outside 7.2 / 5.1, inside 7.0 / 5.3.
