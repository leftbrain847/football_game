# Defenses see where the ball goes and draw up answers

- **J, 2026-12-29:** "fix the defense holes you highlighted"; "Are they not able to build plays that assign players to zones that are currently getting hammered? Are they not able to see where on the field the ball is being thrown to?" No, neither. The plan: put where every throw lands on film, let a defense move men toward the spots being hit, practice it, keep it only if it gives up fewer points. Found, not told: nothing here says "cover the sideline".
- **What is on:** the between-drives half, against a person (the switch-on PR). **What stays off:** the league staffs' half, because it finds nothing to fix (below).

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
- **It stays off, because simmed football has no such hole.** Three 8-team leagues, 20 seasons in all (`ON=1 npm run tune -- test/realism/defense_ideas_league`): 336 ideas tried, none kept, so every score, completion, interception and sack was the same to the digit (seed 11, full games, points / complete / intercepted / sacks a game over four seasons: 47.6 / 63.0% / 2.6% / 4.8 with it and without). Then every offense in the league cut to one play (`test/realism/defense_ideas_habit.tune.ts`): the offense already loses by it (four verticals -0.47 EPA a snap, the boot -0.18, power -0.18, mesh -0.13, slants -0.11), 80 ideas, none kept. The computer's passer won't force the same throw at the same moment; a person will. On, it would add 7 to 32 s of computing (two leagues simming side by side) to an 8-team offseason for nothing. (With practice at 48 snaps, before it was sized, one idea was kept in a two-season league; at 96 none has been.) If a rule change ever gives the league a hole, the switch is there.

## The same, between drives, against a person

- **On the game screen** (`src/game/next/ad_ideas.ts`, through Smarter defense's own memory): when your drive ends, however it ends, their defense runs your last 16 snaps back the way you ran them (your play, what you did at the line and in the pocket, and your throw, on new luck; a run or a sack is played out by the scout team), newest most often, and practices eight ideas on them with the league's own code. What clearly helps goes on the card (two at most for each package) and is practiced again every break on your newest snaps, with half of what it showed before, so an answer to something you've stopped doing falls off (one for a package you no longer see waits until you see it again). The one chooser decides how often it is played. The line says "They've moved help to where you've been throwing", so the answer is there to find.
- **It runs back what you did, not what you called** (2026-12-30): routes you changed at the line, men in motion, line calls, your feet, a pump fake and a placed ball are all in it, at the moments you did them. Before, it was the bare play and a throw to the man, one tick (50 ms) early, so against a hot route they practiced for a throw nobody made.
- **Never told your next play:** only the film, how you line up and the seed, as the rest of Smarter defense. It sits out the spots everyone knows (goal line, late clock). Off wherever Smarter defense is off, so shared scores are untouched.
- **What it costs:** about 400 practice snaps a break: 1.5 to 2.7 s of computing here, 5.6 to 7.4 s with a browser held to a quarter of this machine's speed (a stand-in for a phone, not a phone). In idle slices of 12 ms or one snap, whichever is longer (a snap is 13 to 21 ms at that speed, the longest 125 ms), never while a ball is live or a kick is on its meter. Not done by your next snap, it goes on between them and is played once it is; one still going at the next break is finished, not started over (the first version started over, and on a slow page never got to the end of one). Played in the built page headless, drawing in software (much slower than a phone's graphics): a break took 22 to 70 s to finish, the first answer was up in the third drive, and the line said so.
- **Measured** (`GAMES=30 SEED=9119 npm run tune -- test/realism/ad_ideas`; Pro, every ready feature on, 40 snaps a game, a break every 6; yards a snap with no learning, with Smarter defense as shipped, and with this; EPA a snap is this against as shipped on the same snaps):

  | every snap | first quarter | second | third | fourth | EPA, fourth |
  | --- | --- | --- | --- | --- | --- |
  | four verticals, sideline | 13.5, 14.3, 14.4 | 16.7, 13.6, 12.8 | 15.9, 13.7, 11.8 | 15.8, 12.8, 11.7 | -0.14 ±0.10 |
  | stick, sideline | 12.8, 13.1, 12.8 | 15.0, 13.3, 12.8 | 14.5, 13.0, 11.7 | 14.4, 13.3, 11.2 | -0.18 ±0.11 |
  | RPO stick, sideline (1.0 s) | 13.0, 12.8, 13.1 | 16.5, 12.3, 10.7 | 14.7, 12.6, 11.1 | 15.7, 11.1, 9.0 | -0.35 ±0.09 |
  | four verticals, tight end's seam (nobody aimed at it) | 11.7, 9.3, 9.3 | 12.7, 9.3, 8.1 | 12.8, 9.5, 7.8 | 12.8, 10.4, 8.4 | -0.35 ±0.08 |
  | five plays mixed, reading the field | 8.4, 9.1, 9.1 | 7.6, 9.1, 9.1 | 9.1, 8.9, 9.1 | 8.6, 9.2, 9.2 | 0.00 ±0.03 |

  The scripted person calls no hot routes, so this doesn't show what running those back is worth. A quarter is 300 snaps a row, so one cell can sit inside luck (the first two rows' last quarter are 1.4 and 1.6 standard errors; their third quarters are 3.1 and 2.3).
- **What opens:** in that same fourth quarter, once the defense has moved for the sideline, a stick to the tight end makes 1.0 to 1.3 yards more, an inside run 0.6 to 1.5 more, and reading the field on four verticals 0.7 to 1.6 more (+0.06 to +0.25 EPA a snap). For the seam habit less opens: the stick 0.5 yards, the run nothing.
- **What's left:** the sideline habit still makes 9 to 12 yards a snap late in a game, against a floor of about 8.5 for a man stood there every time. The card is played on about 60% of snaps, by the chooser's own exploring and because an idea has to be clear of luck first. A ball thrown 28 yards on time to the sideline is caught about a third of the time even with two men on him, and that is the contest at the catch, not the coverage. No number was turned up to close it.
- **An independent review (2026-12-29) found, and this fixed before it went on:** no practice after a drive that ended in a punt or a field goal; hot routes, motion and throws to a spot not run back (a test now holds the run-back to the same landing exactly); slices during a kick's meter; a break on one package dropping what was kept for another; and an answer practiced on top of the man sent with your favourite when in the game it stands in his place. It found no way for the defense to learn the play you've called.
