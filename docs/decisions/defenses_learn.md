# Defenses see where the ball goes and draw up answers

- **J, 2026-12-29:** "fix the defense holes you highlighted"; "Are they not able to build plays that assign players to zones that are currently getting hammered? Are they not able to see where on the field the ball is being thrown to?" No, neither. The plan: put where every throw lands on film, let a defense move men toward the spots being hit, practice it, keep it only if it gives up fewer points. Found, not told: nothing here says "cover the sideline".
- **Everything ships off** until one switch-on PR.

## What was wrong (measured before building)

One habit: Pro, throw to the outside receiver (Z) up the sideline at the same moment every snap. All with every ready Next feature on.

- **The defense that already learns closes part of it.** `MS=1400 FEATURES=ready GAMES=24 HABITS=fourVerticals:Z,stick:Z npm run tune -- test/realism/ad_game` (RPO stick at `MS=1000`). Yards a snap, Smarter defense off to on:

  | habit | snaps 1-10 | 11-20 | 21-30 |
  | --- | --- | --- | --- |
  | four verticals | 14.5 to 13.2 | 14.7 to 12.3 | 16.4 to 11.7 |
  | stick | 13.3 to 14.2 | 14.2 to 13.0 | 15.8 to 12.8 |
  | RPO stick | 14.5 to 12.5 | 15.8 to 12.2 | 14.9 to 11.7 |

- **It is not a coverage bug.** On two-deep calls the safety on that side leaves the go route when a second man starts upfield, and is still 2.5 to 4.5 yards away at the catch (50 to 78% complete by call and play; 120 snaps each); three-deep calls hold it to 36 to 44%. Two repairs were tried and dropped: treating a corner who is already beaten as no help changed nothing (0.0 to +0.1 EPA a snap, the wrong way), and standing the safety halfway between his two men took 0.8 EPA a snap off the sideline and gave 1.2 back down the seam. That is a choice, and a choice belongs to film.
- **A man sent there can get to the ball, if he lines up there.** Safety standing over the sideline (19 across, 16 deep) with the corner man to man, 260 snaps a cell: 15.4 to 8.6 yards on stick and 18.4 to 8.7 on four verticals (from Cover 2 and man), 12.7 to 8.9 and 8.7 (from Cover 3 and quarters); EPA +0.6 to +1.2 down to about +0.1. Giving him the same job from his usual spot gets only 11 to 13 yards. So the floor is about 8.5 yards, and the learning defense stops 3 to 4 short of it because no computer defense can think of standing him there.

## Where throws come down

- The engine marks a throw (`landingOf`, `engine/src/sim/next/ad_learn.ts`): yards across from the ball toward the offense's strong side (so a flipped play is the same spot), yards past the line, who it was for, how long after the snap.
- **In a game a person plays** it goes on the screen's film (`AdSnap.landing`). **In league games** it goes on the season's film by defending team and square of the field (`Tape.landings`, 8 by 8 yards, `src/league/adapt/landing.ts`; the game's own tape as it is played), behind `GameSimConfig.landing` (off). A record only; it changes no snap (a test plays the same game both ways). The history drops it, as it does the side record.
