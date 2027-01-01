# A coaching life after playing

J, 2026-12-30, on "Older players teach the young ones": "Some pass down more than others based on traits? This should also lead to players becoming good coaches. [...] let's get this live and add the above changes".

Behind `LeagueSimConfig.coaching` (`DEFAULT_COACHING_CONFIG`, **on**; it needs teaching on, [passing it down](passing_it_down.md)). The rule is `src/league/mind/coaching.ts`, every number in that config.

- **Where they come from.** A man who taught enough stays as coach of his position. That was there already, and ended after four offseasons. Now the best go on: to run a side of the ball, then a team. A kicker or punter has no side, so he doesn't.
- **On what.** Every season goes on his record: the overall points he taught, how good his group was and how his side of the ball did (points scored, or allowed), the last two against the other teams. That is his mark, 40, 30 and 30 parts. He needs three seasons and a mark of 0.6 to run a side; then three seasons in which his sides stood above 65% of the other teams, on average, to run a team.
- **When a job opens.** When a side, or a team, stood in the bottom quarter on average over three seasons, or when the man in it moved up or stopped (after the season he turns 68). A former player in the job is let go on the same rule once he has had three seasons of his own. The lowest team picks first, and takes the best man there is.
- **Nobody good enough: nothing happens.** The staff goes on as it is. A job without a name here is held by a coach who never played in this league, and no screen says anything of him.
- **What he brings.** Each season he teaches or coaches adds that staff's leanings (`Style`) on his side of the ball to his own average: runs, new plays, their size and fourth down for the offense; the defense it leans to and how far it wanders for the defense; trust in film, copying and habit for both (only a head coach moves those). Taking a job moves the staff part of the way to it: half for a side, about a third (0.35) for a head coach. A former receiver leaves the defense alone. The old staff studies its last season first, so it counts from the next opening day.
- **What he can't move.** A side whose adaptation speed is Off keeps its football whoever coaches it (what both sides share stays too when either is Off), and anything a league's coach dials set stays as set.
- **Your team is left alone.** It neither hires nor loses a coach (`AfterSeasonOptions.team`, handed to the summer by whoever sims your league; never part of the world, so no save, check or snapshot knows of it). Hiring for your own staff is a later step. Your position coaches stay the ones teaching already gave you.
- **Kept, from the league's own record:** every man coaching now with his jobs, and those who ran a side or a team before (`LeagueWorld.coaching`); a position coach who went no further is forgotten when his years are up. The record starts when the switch goes on.
- **His last summer counts.** A position coach whose years are up can still be hired that summer; he goes only if nobody wants him.
- **A man who changed sides** (a safety moved to receiver) knows only the football of the side he played on last.
- **A league from before this:** its position coaches join the record. One the league remembers (the hall, men you followed) keeps who he was; the others are taken to have been 35 when they began, so they stop some day too.
- **Both learning systems** ([new learning](new_learning.md)): what he brings goes into both memories (`coachesArrive`), so a league that switches keeps its coaches; what he changed is told of the one making the calls.
- **What you see.** His page after he retired, one line a job ("Brooklyn's head coach since 2038: 24–10"); on a team's staff (Roster › Teams, and the coach you face this week) the former players there, each a tap from who he was. Nothing new while the switch is off. `coachingNews` hands the writer what happened in a summer, and no more than that.

## A league with it on

`npm run tune -- test/realism/coaching_league.tune.ts` (SEEDS=4 YEARS=30, 2026-12-31): four 32-team leagues, 30 years, the same seeds with and without it, results drawn from the teams' strength (no games played, no new plays). ± is one standard error between leagues; four leagues is few.

| Former players, league-wide | year 10 | year 20 | year 30 |
| --- | --- | --- | --- |
| head coaches | 0.5 ± 0.3 | 4.8 ± 1.3 | 9.3 ± 0.4 |
| running an offense | 3.5 ± 0.8 | 7.8 ± 0.2 | 11.3 ± 0.9 |
| running a defense | 5.8 ± 1.2 | 10.8 ± 1.0 | 10.3 ± 1.7 |

- **About one is hired a year** to run an offense, one a defense, and one every two years to run a team. A coordinator lasts about 5 seasons, a head coach 6 to 7. A hire to run an offense or a team moves the staff's runs by 3 in 100.
- **Staffs grow more alike, slowly:** the spread in how much they run falls from 5.7 in 100 to 5.4 by year 10, 4.6 by year 20 and 3.9 by year 30 (without it, it stays at 5.7). The five styles of defense are all still there. New men bring an average of the staffs they knew. To watch if J finds the league samey.
- **They take over bad teams:** a former player's win share as head coach, when it ends, is 0.40.
- **Teams are about as even** (spread in overall 0.92 against 0.89 ± 0.01), and a save grows by about 61 KB after 30 years.
- **Real football, 2026-12-31** (`test/realism/coaching_played.tune.ts`): the same four leagues' next season after 25 such years, every snap played, 27 to 31 of the 96 jobs held by former players. With it on, points a team a game moved by +0.1 ± 0.3, the share of runs by -2 ± 1.4 in 100 (two leagues ran less, two the same), and how evenly teams won not at all (spread of wins -0.1 ± 0.4 in 100). Nothing here is told from luck with four leagues.
