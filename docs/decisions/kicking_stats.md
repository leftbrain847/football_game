# Kicking stats

J, 2026-12-30, asked whether field goals and extra points should be saved to a kicker's stats, his own and the simmed ones: "Perfect and yes on kickers. Technically, all fields (kicking included) are available to all players regardless of position yes?"

- **Every kick goes on the line of the man who kicked it**, whatever his position (`tallyKick`, `src/franchise/career/stats.ts`): field goals tried, made, longest and by distance (under 30, 30–39, 40–49, 50+), extra points tried and made, punts, yards and longest. A blocked field goal is a miss; a blocked punt is a punt of no yards. The keys are the end of `STAT_KEYS`, so old saves read as they did. `LONGEST_KEYS` take the bigger of two lines, never the sum.
- **Where:** every game a franchise or a league plays, simmed or played by a person, runs the league's loop (`boxKick` in `match.ts`). Quick games run the screen's own (`kickDown`, `kickTry` in `src/game/session.ts`, `finishReturn` in `next/ki_return_game.ts` for a punt run back). So seasons, careers, the season's leaders and the hall of fame. A man who only kicked has played the game. 120 games puts a kicker in the hall as it does a lineman.
- **It only writes down.** No score, play, injury, film or roster moves (`test/league/kicking_stats.test.ts`: a game, and two seasons with their summers, counted and not). Two things would have, because kickers had no games on record: a man's say when his deal ends reads how many seasons he has been here (`yearsHere` now reads `CareerTotals.field`, the career without the seasons he only kicked in), and a trade price waits for 12 games to prove him (`dealTerms` leaves out `kicked`, the games he only kicked in). So a kicker is still never proven in a trade; letting his kicks prove him would be fairer, and is J's to say.
- **The switch** is `GameSimConfig.kickStats` (`DEFAULT_KICK_STATS`). It exists for the pins: the pinned results hold the whole box, so turning it on is its own PR. On since 2026-12-31, held for J by number: the pins that hold the box moved (`games` ecf3a75c… to 4eb9547e…, `long` fa18b583… to 96d584f2…, and the 24 of the stepper), by the kicking entries and the log's engine stamp alone. The play log needs no switch, it always had the kicks (`KICK_COLUMNS` names the log column for each key, and a test holds the two equal). Season snapshots don't state it: a season made again gives the same plays either way, and a file started from an old season counts its kicks from that season's first game.
- **Leagues from before:** a season whose kicks weren't all counted (`LeagueSeason.kicks`, set as it begins) has no kicking boards at all, not empty or short ones. `kicksSince` finds the first that has them, and a kicker's page, his card and a retired kicker's page say when counting began.
- **On Roster** (held for J, 2026-12-31): picking kickers or punters shows their kicks and nothing of the grader's; the kickers' board lists whoever kicked. Both are counted from the play log, which always had the kicks, so they work with the switch off and for seasons already played.
- **The boards are kept small** (`SLIM_BUDGET`, unchanged): four boards of full rows made the season its test measures 8,282 bytes against 7,500; packed it is 7,454. That test measures one small league: over six of them, 30 seasons, 7 were over 7,500 before kicks were counted (the largest 8,057) and 19 are now (8,385). Whether the limit is right is J's to say. He raised it on 2027-01-01, to 10,000 for 4 teams. The history keeps them as one list of men with their four numbers (`packKicks`); read a season's boards with `leadersIn`, never `h.leaders` itself.
- **Kickoffs belong to nobody:** the engine kicks off with no man named and no rating read, so nobody gets one.

## Stats nobody gets yet, whatever his position

Found while looking for stats that only some positions can earn. The box itself asks nobody's position. What it leaves out, it leaves out for everyone:

- Kick and punt returns: yards, touchdowns, fumbles, and tackles made on them (`playReturn` keeps team counts only).
- Yards and touchdowns after an interception, and fumbles forced, lost and picked up (the play log knows the lost ones, the box has none).
- Two-point tries: a throw, catch or run counts as a play in games you play, the points are nobody's; in simmed games the try isn't in the box at all.
- Yards after a lateral all go to the man who had the ball first; the man who scores gets the touchdown.
- Sacks taken, targets, drops.

Shown by listed position, though anyone earns them: Roster's grades (linemen and kickers have none) and the season boards by position.
