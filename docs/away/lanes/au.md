# Lane AU: sound and impact

- 20:43 armed: branch pushed, item 30 started.
- 20:58 game-day sound built, reviewed (3 findings fixed), recorded in Chrome. Big hits and vibration built on `au-feel_impact`, waiting behind it (both touch `screen.ts`).
- 21:08 PR #444 (game-day sound) open, CI running. It is built on the guide's branch, so it merges after #428.
- 21:17 big hits, camera kick and vibration reviewed (pass with nits, tests added): `au-feel_impact`, PR after #444.
- 21:17 the stand rises with its noise, kicks heard: `au-feel_crowd`, reviewed, findings fixed, PR after that.

## Questions for J
- Does it sound right on your phone? Nobody has heard it on one. Recommendation: judge the crowd and the big hits first. Default taken: off with the Next gameplay switch.
- iPhone browsers have no vibration, so that row can only work on Android. Default taken: show the row only where the phone can.
