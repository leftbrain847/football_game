# Ball placement (Next gameplay, 2026-12-23; lane QB2, item 6 of the away run)

Off by default, under the "Passing" switch of Next gameplay. Tap to pass is still the only throw, and a plain tap sends exactly what it sent before (`test/game/tap_inputs_pinned.test.ts` is untouched).

- **The drag.** Press a receiver's dot, drag a little the way you want the ball off him, let go: a touch pass there. Still down at 650 ms: a bullet. Back to where the finger landed: nothing. It only moves the spot of the same `throwAt`, 0.8 to 2.2 yards off the dot, so logs and replays need nothing new. A drag begun off a dot throws nothing, as before. Not in Learn to play.
- **What the engine makes of it** (`engine/src/sim/next/qb_placement.ts`, numbers in `next.qb.placement`): ahead of his run is a lead, behind him a back shoulder ball. The height answers the coverage: high over a man underneath, low under a man over the top. A ball aimed at him is nudged off his man by the passer, 0.5 yd at most. The engine's own QB gets the nudge and the height too.
- **What it is worth.** His body shields a ball on the far side of him; a high ball goes to the taller man; high and low are harder to hold. A lead is caught in stride; back shoulder, high and low balls cost him speed.
- **He works to it.** Only for a ball put to a side of him on purpose, over the last 450 ms, to where it was meant to go. Working to where it really came down erased the passer's miss: covered throws went from 40% to 74% complete, and even dragging toward the defender won.

Measured headless (2,000 snaps, six coverage shells, a scripted person throwing to one of his three best-placed covered men; completed / picked): feature off 37.1 / 10.8; on, a plain tap 40.0 / 9.4, dragged away from the defender 48.0 / 8.0, dragged toward him 36.6 / 10.5. The engine's own QB: 65.7 / 1.3 off, 65.9 / 1.1 on. Not tried on a phone.
