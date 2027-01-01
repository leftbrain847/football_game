# Lessons read at a glance

**In since 2026-12-31 (J, 19:44 ET: OK to merge #817).** J, on "What changed today": the stick and d-pad card works because "the game is paused, it teaches one idea, and the picture shows where your thumbs go. Every new skill gets a card like it. During a play: four words at most, beside the player or control they are about. After a miss: the same picture with the right answer lit up." First the four Learn to play lessons, then the other drills, then hints in games.

- **A card for each lesson and drill** (`src/game/glance.ts` `GLANCES`, drawn by `src/client/game/glance.ts`): a short line and a picture of the field with the stick and d-pad under it, a thumb and a number on each touch in order. It holds the game until tapped. The running lesson keeps the two-thumbs card J liked.
- **After a miss** the same card comes back, the touch that decides it glowing and the rest quiet; the running lesson's says "Wait for him. Flick as he closes."
- **In play** at most four words (`CUE_WORDS`, held by a test), in a small gold box pointing at the man, the dot or the control (`Hud.cue`, `placeCue`). They change as the play does: "Push right", then "Now throw left".
- **Gone on touch:** the two-line paragraph over the field, the retry sentence in the banner, and the three demo throws (the card shows the tap; the ghost thumb still taps along on the first try).
- **As before:** keys and a mouse keep the one-line hints, since the pictures are of thumbs. So do the flick and the slingshot.
- **Not done:** hints in real games (J's third step). They are on every snap of every game, so they wait for his word on these.
