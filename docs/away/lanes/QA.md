# QA: the whole thing on a phone-sized screen

Branch `nx-all_held` at `d015fd862` (main with #886, #902, #907 and #914 in), 390 by 844, 5-minute quarters, 32 teams. Times are ET, January 1.

- 09:00 | ARMED QA: away-run and ship-pr loaded, push access confirmed, orders read.
- 09:03 | **A new league's first week says what it is waiting for.** It starts on New. Pressing Play at once: "Getting the league ready: 24 practice games (9 of 24 played)", then "Teams are trying the game out before the season: 3%" up to 96%, then the game. 27 seconds on this machine, two workers.
- 09:11 | **A game played by hand on New, start to finish** (49 plays, both sides of the ball, a script's hands): no error, the result counted, and both teams' own film of it is whole (46 snaps, 13 and 33). A second one left in the second quarter was simmed to its end and counted the same way.
- 09:14 | **Both sliders moved in the middle of a season**, twice (coaches 1.6 and players 0.3 from week 2, 0 and 2.0 from week 3): no wait, no error, the sentence under each slider is right, and the season's page lists all four changes with their weeks.
- 09:20 | **Bug, on main too: a league that goes back to Classic loses the names of its New plays.** The seasons are all there, but their plays were shown as "A play since forgotten" or by code. Fixed in the same pull request as this note.
- 09:42 | #935 merged: a league back on Classic keeps the names of its New plays.
- 09:42 | **New, Classic and New again in the app, each switched in the middle of a season** (from week 4 of 2028 and of 2030), 32 teams, four seasons: no error in the browser's log, and every season's page says what it was learned by and from which week. At the first switch no playbook changed on either side (480 plays in Classic's, 483 in New's). Through two summers on Classic New's 483 waited untouched, and through the next one on New Classic's 580 did.
- 09:42 | **The wait after a rule change said the wrong thing** in the middle of a season: three downs from week 4 gave "Teams are trying the game out before the season". It now says "before they play for real". 94 seconds here, with a second league playing on the same two cores.
- 09:50 | **Going back to a week of a season that changed part-way** (the switch, a rule, a trade, a game of yours) starts a file whose weeks differ from the ones you had: in 2028 after week 5 Harrisburg was 2-3, and 3-2 in the new file, since its weeks are simmed again as the season began. That is so for every kind of change and isn't new, but nothing said it. The page says so now.
- 09:50 | The Coach's suggestion said "1 snaps". Fixed.
- 10:07 | #937 merged: the three wordings above. **The test branch has neither #935 nor #937:** take main in again before J's build is cut.
- 10:05 | **A second game by hand, in 2031, back on New after two summers on Classic** (49 plays): no error, the result counted, the film whole (47 snaps), and the coach offers a play his staff drew up since the switch.
- 10:06 | **A league that never switched is unchanged.** The same new 32-team league (seed 21, standard rules, Classic) played by the code from before the new learning (`before_new_learning`) and by the test branch: every score, the season's film, and after the summer every playbook, every coach's memory and every roster are the same, to the last number.

## Questions for J

1. In a franchise game the Coach's suggestion goes by what he knew on opening day and the games you played yourself. The season's simmed games, and on New the teams' trial of the game, aren't in it, so in week 1 on New it says "No film yet" though his team has just played its trial, and in a first season of simmed weeks it still does in week 10 (read in the code, not played). In sims he does use them. Same on Classic. Recommendation: let the suggestion read the same film his own calls do. Default taken: left alone, since it changes what you see while you play.
