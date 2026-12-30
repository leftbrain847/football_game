# A direct snap to a man lined up wide

J, 2026-12-29 (away run, lane B2): break the game on the ground. Trick plays are accepted; this one was impossible, not tricky.

- **What a person could do:** in the Play Designer, pick the direct-snap run and name a wide receiver as its carrier (the game itself suggests a direct-snap run for a man who can't take a handoff). He had the ball at the snap, 23 yards away, with the defense still working out whether it was a run. All-Pro, every ready feature, 200 snaps a row:

  | direct snap to | carried by | before | with `next.pb.farSnap` |
  | --- | --- | --- | --- |
  | outside receiver (X) | an ordinary thumb | 19.4 yards, 79% first downs, +1.60 | 3.7, 10%, -0.14 |
  | outside receiver (Z) | an ordinary thumb | 18.8, 84%, +1.55 | 3.2, 10%, -0.21 |
  | outside receiver (Z) | the computer | 15.8, 60%, +1.12 | 4.8, 12%, -0.05 |
  | slot (H) | an ordinary thumb | 10.1, 69%, +0.74 | 5.0, 23%, +0.01 |
  | the back | any | 5.6 to 7.5 | the same, snap for snap |

  Points are expected points a snap, each ± 0.05 to 0.13.
- **Cause, two parts.** A direct snap put the ball in its man's hands on the first tick however far off he stood. And the secondary waits before it believes a run (up to 1.3 seconds), which is right for a handoff behind the line and wrong for a ball everyone just watched fly to a man out wide.
- **The fix** (`next.pb.farSnap`, **off** until its switch-on): the snap is in the air for the distance past where a passer usually stands (5 yards, wherever this formation puts its own), at the speed a toss already has (`yac.lateral.speedYdsPerS`): about 0.8 seconds to an outside receiver, 0.3 to the slot, nothing to a back. When it gets there nobody is still reading run or pass. No new number. He is still credited with a run.
- It is under New plays, so it is logged with each snap and an old play still replays as it was played.
