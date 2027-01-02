# The full-play test

J, 2027-01-02: "a full play test available for UAT where I can switch learning & assignments from off to full and various spots in between for any player." Off in the live game (`learned.lab`); in the test page it sits with the drills.

**What it does:** one of the core plays ([core_plays.md](core_plays.md)) against zone or man, with the small part first (passes without the lines, runs with only the lines and the carrier) or all 22, from any of the four looks (one tight end, three to the right, four wide, two tight ends). It opens on 3rd and 4: on 1st and 10 a man paid for his job almost never makes the line, so more practice hardly shows (learned passing offense v today's AI, full assignment, 20,000 reps: +0.68 EPA a snap on 3rd and 4, -0.08 on 1st and 10; today's AI +0.83 and +0.40; one training seed). Each man has two dials:

- **Learned:** today's AI, empty, 100, 1,000, 5,000 or 20,000 reps. "Keeps learning" makes him go over his own snaps here, on his own copy: nobody else changes, and Forget puts everyone back.
- **Assignment:** off, EPA only, 25, 50, 75%, full. Today's AI has no such dial, so it is greyed out for him.

Tap a man on the map, or a group or side, and a tap on a dial sets them all. A man a part leaves out keeps his setting for when all 22 are on.

A run with only the lines ends at the line to gain: nobody is left past it.

**While it runs,** a card shows what the picked man is thinking: his matchup, whom he is on, and what each option is worth to him. The camera stands still behind the offense with everyone in the picture, clear of the card, and only moves back for a man about to leave it (`src/game/still_camera.ts`); the camera button goes on to Tight, Medium and Wide and round again. Freeze stops the snap; ‹ › go to the next man, frozen or not. "Same snap" plays the same one again: same seed, same dials, same result.

**Try 100** plays the setting a hundred times with no screen and says what it came to: yards, EPA and how often the snap gained EPA. Every try uses the same hundred seeds, so two settings meet the same luck, and the last three stay up to compare. One try is one sample: on luck alone an average of 100 snaps swings by about 0.1 EPA on runs and mesh and 0.2 on four verticals, so a gap under about 0.3 may be nothing. A man who keeps learning plays it with what he has learned here so far, and learns nothing from it.

**Practice 100** shows once somebody keeps learning: a hundred new snaps with no screen, and he learns from each as from one you watch. Practice, try, practice, try shows him getting better. Measured on the inside run with only the lines, the back alone learned, from empty: paid in EPA he goes from -1.11 EPA a snap to about 0 after the first 100; paid only for the job (a first down on 1st and 10) nothing shows before 400 to 500, because he almost never makes it and so has nothing to learn from. One run each. What he learns is gone when you leave.

**Never in secret:** a man nobody has trained for what he is doing stands still, his card turns red and he is ringed on the map. With a zone called, the panel says that nobody has learned to guard an area yet (`ZONE_TAUGHT`). The handoff and a loose ball are the engine's, and the card says so. White rings on the field mark the picked man and the place his job is about.

## How it is built

- `src/game/learned/full/team.ts` decides and pays (the same class the long training runs), `in_play.ts` fits each drill to a play.
- `full/dials.ts` is the two dials and the map, `full/session.ts` the snap, `full/minds.ts` which trained mind a man has and his own copy. No screen code in any of them.
- `full/trial.ts` is the hundred snaps.
- `src/client/game/full_run.ts` is the panel and the card. The game screen runs it as a learned drill you watch (`LearnedRun`).
- The men are average for their positions. Dials are kept by place (LT, X, NB), since a man's id changes with who is on the field.

**Cost:** all 22 on minds, in a browser slowed to a sixth of a desktop core (a stand-in for a phone; no real phone was measured): 0.6 to 3 ms a tick for the minds, 1 to 3.7 ms for the engine's own step, the worst single tick 35 ms. A tick is 50 ms. Six snaps a play, minds of the real size with made-up numbers.
