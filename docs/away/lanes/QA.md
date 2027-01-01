# QA: the whole thing on a phone-sized screen

Branch `nx-all_held` at `d015fd862` (main with #886, #902, #907 and #914 in), 390 by 844, 5-minute quarters, 32 teams. Times are ET, January 1.

- 09:00 | ARMED QA: away-run and ship-pr loaded, push access confirmed, orders read.
- 09:03 | **A new league's first week says what it is waiting for.** It starts on New. Pressing Play at once: "Getting the league ready: 24 practice games (9 of 24 played)", then "Teams are trying the game out before the season: 3%" up to 96%, then the game. 27 seconds on this machine, two workers.
- 09:11 | **A game played by hand on New, start to finish** (49 plays, both sides of the ball, a script's hands): no error, the result counted, and both teams' own film of it is whole (46 snaps, 13 and 33). A second one left in the second quarter was simmed to its end and counted the same way.
- 09:14 | **Both sliders moved in the middle of a season**, twice (coaches 1.6 and players 0.3 from week 2, 0 and 2.0 from week 3): no wait, no error, the sentence under each slider is right, and the season's page lists all four changes with their weeks.
- 09:20 | **Bug, on main too: a league that goes back to Classic loses the names of its New plays.** The seasons are all there, but their plays were shown as "A play since forgotten" or by code. Fixed in the same pull request as this note.
