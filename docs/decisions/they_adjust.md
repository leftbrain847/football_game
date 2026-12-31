# They adjust: defenses learn from the games you play

J, 2026-12-30, on a new play surprising at every difficulty (#737): "innovative plays targeting real gaps very well should have huge outcomes Until a defense sees what's being targeted and adjusts, so there shouldn't be a limit there, yeah?" So the surprise keeps its size, and the defense sees it. On: J, 2026-12-31, "OK to merge #737."

- **Before:** a season game a person played or watched put nothing on any defense's film, so a play kept for those games stayed new for good.
- **Those games are film now.** Each keeps its play lines (`PlayedGame.film`) and goes on the season's tape as any league game does (`resultOf`).
- **Who saw it knows it better.** A snap adds a team's share of the league's film to everyone; the defense that faced it gets 2 snaps' worth more, your next opponent 1 (`DEFAULT_WATCHED`, `readyFor`). It lasts past the season and fades with the rest of their film (`TeamStaff.watched`).
- **Within the game too:** each time you run a play yourself, that defense knows it better for the rest of the game (`PlayGameOptions.live`). Snaps the staffs call are the league's own: a game only watched is, snap for snap, the simmed one.
- **Their snaps count the same way** (2026-12-31): with no call of yours on defense, a play they repeated was lined up as if your men had never seen it, then recorded as if they had. On All-Pro the snap you saw could end differently from the one in the box score; on the other levels the lesson was lost. `lineUp` now says a person plays the snap before it is lined up (`SnapOverride.person`).
- **Playoffs:** other playoff games leave no film, as before; yours is watched by the games of later rounds that come after it and studied after the season.
- **Exhibitions** teach the defense during the game and nobody afterwards.
- **Adaptation speed** scales all of it: nothing at Off, half at Slow, double at Fast ([adaptation_speed.md](adaptation_speed.md)).
- **Your own coach** already had your snaps from `livefilm.ts`; the part that is on the tape too is marked, so he counts it once.
- A league nobody plays in is unchanged (the pinned results, long ones included, didn't move).

## Measured on Pro

`npm run tune -- test/realism/they_adjust.tune.ts`: yards a play, first and ten, 2,400 snaps a cell (give or take 0.05 to 0.3), 32 teams with no film yet, ten calls of the play a game. The plays come from a pool of 60 new passes, half learned by your team.

| | Real gap | Biggest the first time | Poor |
| --- | --- | --- | --- |
| 1st time | 9.1 | 8.9 | 2.5 |
| 5th | 9.0 | 8.4 | 2.5 |
| 10th | 8.6 | 7.8 | 1.6 |
| 20th | 8.3 | 7.7 | 1.5 |
| Next game, 1st time (had they never seen it) | 8.5 (8.5) | 6.2 (6.5) | 2.7 (2.9) |
| The one after | 7.8 (8.5) | 6.0 (7.5) | 1.3 (2.2) |
| The third | 7.6 (8.3) | 4.8 (7.5) | 1.1 (2.0) |
| The first defense again, after all that | 7.8 | 5.1 | 1.7 |

- **How much is being new, how much is the gap:** a play at even (familiarity 0.5) is the play alone; standard passes average 5.1 there. The real gap's first-time 9.1 is 5.1 + 3.1 from the gap + 0.9 from being new. The biggest first-timer's 8.9 is 5.1 + 2.4 + 1.4. The poor one's 2.5 is 3.6 under a standard pass, and being new gives back 1.0.
- **So a real gap stays good:** once they know it well (0.9) the first play still makes 7.4 and the second 5.7, against 4.4 for a standard pass known as well. Film takes the surprise away, not the gap.
- **For any one pass** being new is worth about 2 yards (the eight standard passes: 5.1 at even, 7.1 never seen; from 0.4 to 3.4 by play). An earlier note said 8.2 to 16.0: true of the one play and spot it measured, not typical.
- **Not in it:** a person throwing (these are the engine's passer), the screen's own Smarter defense, a league with seasons of film, runs.
- Defenses answer by reacting sooner and by the calls their film says held up. They don't draw a new defense against your play: that is lane DE's work ([defenses_learn.md](defenses_learn.md)).
