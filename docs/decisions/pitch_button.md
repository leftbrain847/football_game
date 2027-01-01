# Pitch, in the middle of the d-pad

J (2026-12-31, "What changed today"): laterals on the center of the d-pad only, shown only when a teammate can take it; two taps still pick the next man; a double tap on HIKE never pitches. It replaces RedZone's "a tap anywhere off the dial laterals".

- **Where:** the circle HIKE sits in before the snap (`hike.padR`, 22 px). A tap on the pad's arms, the field or anywhere else while you carry does nothing. A swipe that starts in the middle is still a move.
- **When it shows** (`pitchMen` in `src/game/pitch_pad.ts`): you have a runner with the ball and an eligible teammate is level with him or behind (asked of the engine itself, so what it would refuse, like a quarterback sliding or still on an option, is never offered) and within `maxYds`, 12 yards: as far as the computer's carriers toss it (`yac.lateral.aiMaxYds`). Before, a tap could throw it to a man 30 yards across the field. Nobody there: no PITCH, and a tap there does nothing.
- **Two taps** within `multiTapMs` go to the next nearest man, as before. The men are read again as that window closes, so a tap is lost if the last man has just run ahead.
- **A mouse click** on PITCH pitches; held anywhere else, he runs there as before.
- **After the snap** the middle ignores a finger that lands within `quietMs` (0.7 s), and PITCH isn't drawn, so the second tap of a double tap on HIKE is nothing.
- **Keyboard** unchanged: a receiver's letter pitches to him, any distance the engine allows.
- Tests: `test/game/pitch_pad.test.ts`, on the real screen's own touch handling.
