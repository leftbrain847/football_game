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

## Drawing up a defense, and practicing it (league staffs)

- **An idea** (`src/league/adapt/defense_ideas.ts`) is a small edit of a design the staff holds, or of its own calls: one or two men who aren't linemen are each sent at a spot throws have hurt (drawn by what they cost): stood near it, given it to cover, or both. Who, how near and which job are even draws. Nothing says any of them is good.
- **Practice is paired:** the same snap with the idea and without it, scored in expected points (`practice_rep.ts`, the scoring offenses practice with). Every idea gets 12; the best gets 96 fresh ones (the first 12 don't count: the best of several looks better than it is) and must give up fewer points by two standard errors. One idea at 96 rather than two at 48: about the same work, and at 48 even a good answer is hard to tell from luck (one snap's difference spreads about 2 points either way, so 48 can only see about 0.6 a snap and 96 about 0.4).
- **In the offseason** (`defense_learn.ts`), where offenses invent plays: each staff's own spots hit last season, the league's plays as often as they were really run, its own calls. It tries as many ideas as it tries plays (its curiosity). What it holds is practiced again and dropped when it stops helping; designs on film are still copied. The practice can be worked out ahead in the workers, as the plays' is.
- **In a game** the one chooser weighs each design against playing the call as it is: what practice said, then its real snaps against each play the offense is expected to run beside the call's own (`design@<play>|<id>` in the film). A design the user gave the team is played as before and never weighed.
- **It turns over:** an idea is drawn for an offense strong to the right and mirrored, man for man by position, for one strong to the left. A user's design stands as drawn.
- **Legal:** the same check a user's design goes through, under next season's rules.
- **Off** (`GameSimConfig.defenseIdeas`, `enabled: false`): no draw is made; the same league. On, throws are filmed too.
- **Seen so far:** in an 8-team league two seasons long (5-minute quarters) one idea was kept, giving up 0.37 points a snap fewer in practice. A league of mixed offenses gives a staff little to aim at, so few should be kept.
