# A direct snap to a man lined up wide

J, 2026-12-29 (away run, lane B2): break the game on the ground. Trick plays are accepted; this one was impossible, not tricky.

- **What a person could do:** in the Play Designer, pick the direct-snap run and name a man lined up wide as its carrier (the game itself suggests a direct-snap run for a man who can't take a handoff). He had the ball at the snap, up to 23 yards away. All-Pro, every ready feature, 200 snaps a row, points are expected points a snap, each ± 0.03 to 0.13:

  | direct snap to | carried by | before | with `next.pb.farSnap` |
  | --- | --- | --- | --- |
  | outside receiver (X) | an ordinary thumb | 19.4 yards, 79% first downs, +1.60 | 1.5, 6%, -0.42 |
  | outside receiver (Z) | an ordinary thumb | 18.8, 84%, +1.55 | 1.3, 5%, -0.43 |
  | outside receiver (Z) | the computer | 15.8, 60%, +1.12 | 1.7, 9%, -0.46 |
  | slot (H) | an ordinary thumb | 10.1, 69%, +0.74 | 2.5, 10%, -0.30 |
  | a back designed 14 yards out, three receivers that side | an ordinary thumb | 17.1, +1.44 | 7.2, +0.45 |
  | the back where backs stand | any | 5.6 to 7.5 | the same, snap for snap |

- **It was the hole in the designer's runs.** Random legal designs (any formation, scheme, carrier and path, four ways to carry each; `test/realism/next/money_design.tune.ts`): before the last part of the fix the leaders were nearly all direct snaps to a man out wide, up to 31 yards and +2.7. After it, 400 designs had none over +0.9; 300 more had one, +1.23 ± 0.11: a direct snap to the back at his usual spot, run 17 yards wide with every receiver lined up on the other side. The leaders are now ordinary runs away from a stacked side.
- **Cause, two parts.** A direct snap put the ball in its man's hands on the first tick however far off he stood. And from there he was played as a back running between his blockers: the defense waited to be sure it was a run (up to 1.3 seconds), filled gaps nobody was running at, and he kept all of his speed (a back in traffic does; a man with the ball in the open runs at 87%, `yac.carrier.speedFactor`).
- **The fix** (`next.pb.farSnap`, **on** in the feature's layer, `src/game/next/pb.ts`): the snap is in the air for the distance past where a passer usually stands (5 yards, wherever this formation puts its own), at the speed a toss already has (`yac.lateral.speedYdsPerS`): about 0.8 seconds to an outside receiver, 0.3 to the slot, nothing to a back. Once there it is played as a ball caught out there is. No new number. He is still credited with a run.
- It is under New plays, so it is logged with each snap and an old play still replays as it was played.
