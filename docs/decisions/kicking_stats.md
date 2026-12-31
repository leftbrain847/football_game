# Kicking stats

J, 2026-12-30, asked whether field goals and extra points should be saved to a kicker's stats, his own and the simmed ones: "Perfect and yes on kickers. Technically, all fields (kicking included) are available to all players regardless of position yes?"

- **Every kick goes on the line of the man who kicked it**, whatever his position (`tallyKick`, `src/franchise/career/stats.ts`): field goals tried, made, longest and by distance (under 30, 30–39, 40–49, 50+), extra points tried and made, punts, yards and longest. A blocked field goal is a miss; a blocked punt is a punt of no yards. The keys are the end of `STAT_KEYS`, so old saves read as they did. `LONGEST_KEYS` take the bigger of two lines, never the sum.
- **Where:** games a person plays (`kickDown`, `kickTry` in `src/game/session.ts`), league games simmed or played (`boxKick` in `match.ts`), so seasons, careers, the season's leaders and the hall of fame. A man who only kicked has played the game. 120 games puts a kicker in the hall as it does a lineman.
- **It only writes down.** No score, play, injury, film or roster moves (`test/league/kicking_stats.test.ts`: a game, and two seasons with their summers, counted and not). One thing would have: a man's say when his deal ends reads how many seasons he has been here from his career, and kickers had none. `CareerTotals.field` keeps the career without the seasons he only kicked in, and `yearsHere` reads that.
- **The switch** is `GameSimConfig.kickStats` (`DEFAULT_KICK_STATS`). It exists for the pins: the pinned results hold the whole box, so turning it on is its own PR. The play log needs no switch, it always had the kicks (`KICK_COLUMNS` names the log column for each key, and a test holds the two equal).
- **Leagues from before:** a season with no kicks counted has no kicking boards at all, not empty ones. `kicksSince` finds the first that has them, and a kicker's page, his card and a retired kicker's page say when counting began.
- **Kickoffs belong to nobody:** the engine kicks off with no man named and no rating read, and the first kickoff of each half isn't played.

## Stats nobody gets yet, whatever his position

Found while looking for stats that only some positions can earn. The box itself asks nobody's position. What it leaves out, it leaves out for everyone:

- Kick and punt returns: yards, touchdowns, fumbles, and tackles made on them (`playReturn` keeps team counts only).
- Yards and touchdowns after an interception, and fumbles forced, lost and picked up (the play log knows the lost ones, the box has none).
- Two-point tries: a throw, catch or run counts as a play in games you play, the points are nobody's; in simmed games the try isn't in the box at all.
- Yards after a lateral all go to the man who had the ball first; the man who scores gets the touchdown.
- Sacks taken, targets, drops.

Shown by listed position, though anyone earns them: Roster's grades (linemen and kickers have none) and the season boards by position.
