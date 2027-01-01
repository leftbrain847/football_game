# Lane PD: Learn to play

- 18:05 ARMED PD: skills loaded, push access confirmed, next wake-up 18:35.
- 18:48 #816 opened, held for J: moves in the lessons land on touch, a spin goes round the tackler, a move wins only in the last half second.
- 18:48 #817 opened, held for J: a card with a picture for every lesson and drill, four words at most in play, the right touch lit after a miss.
- 19:00 An independent review failed both. #816: a quick second move cancelled the first one's hit, and Two in a row needed the stick held. #817: one red check (a style value with no default). All fixed and pushed; no check or expected result changed.
- 19:10 Second reviews: both pass, small notes only.
- 20:17 and 20:20 #817 and #816 merged, each green, on J's OK of 19:44. Tested together before the second went in: 88 lesson, drill and move tests pass. The queue for PD is done; the questions below are still open.

## For the guide

- `Hud.coveredTop()` reads the see-through HIKE layer, not the top row, so it always answers "the whole screen". Only the lessons' camera reads it, capped at half. Left alone: fixing it moves the lessons' framing.

## Questions for J

1. **Real timing in the running lesson?** With each move's own best moment (truck and stiff-arm the last 0.3 s), a flick at 0.45 s would fail for all but the juke. Existing tests say it must win. Recommendation: play #816 first. Default taken: the last half second wins for every move.
2. **The real game's moves.** A won truck or stiff-arm there also lands at the end of the tackler's reach, all in one step, and a won spin has no way round him. They need the same setting (`moves.touch`) turned on in games. That moves league results, so it needs several leagues measured first (points, yards a carry, broken tackles) and pinned results re-made. Recommendation: its own step, after the new learning is settled. Default taken: not touched.
3. **Hints in real games** the same way (four words, beside what they are about)? Recommendation: yes, once you like #817. Default taken: not built.
