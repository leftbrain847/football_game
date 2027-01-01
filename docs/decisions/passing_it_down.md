# Passing it down

(What the coaches it leaves behind go on to do: [a coaching life](a_coaching_life.md).)

J, 2026-12-29, on who a man is: "impacts decisions - not on field play. And the user should be able to understand the impacts." Leadership and the Mentor label ("Young players at his position develop faster") did nothing. Now, behind `LeagueSimConfig.mentor` (`DEFAULT_MENTOR_CONFIG`, **on**), they do what they say. The rule is `src/league/mind/mentor.ts`.

- **Who teaches whom.** In the offseason every man still growing and short of his ceiling is taught by one man: on his team, at his position, older, better than he is today, with five finished seasons. Of those, the one who adds most. A practice squad man learns but doesn't teach.
- **What it adds.** A share of the pupil's own yearly growth: up to 0.24 for a leadership of 100, nothing at 50 or below, and 0.12 more for the label (the usual man's growth share is 0.85). It never takes him past his ceiling and never helps a man who is done growing. A poor leader takes nothing away.
- **Counted, not claimed.** What a lesson gave is the pupil's year worked out twice, with and without it, on the same luck. Ratings are whole numbers, so the points are right on average, not in any one year. A year whose luck or ceiling swallowed the lesson counts nothing. `LeagueWorld.taught` holds it by teacher.
- **The label is earned.** Drafted men never came with it, so it died out of a league in about ten years. A man who has given 4 points to at least 3 men gets it.
- **After he retires.** A man who gave 3 points or more and retires off a team's roster (not its practice squad) stays with it as coach of his position and teaches at three quarters of his pace for four more offseasons, unless the team already has a better one there. If you follow him, or he makes the hall, who he taught stays in `LeagueWorld.taught`, his pupils as a coach included, and `HallEntry.coach` says who kept him.
- **The same for every team.** No team seeks teachers out: they don't change what a man is worth in a trade, the draft or free agency.
- **On the field, nothing.** No snap reads any of it; young men simply arrive sooner.

- **What you see.** Before: who would teach whom if the summer came today, what it is worth, and who would step in if he left (`src/league/mind/passing.ts`), by what you know of his leadership, never the true score. After: who he taught, as the half point it has reached ("at least half an overall point"; exact numbers would give the score away, and rounding up made two pupils add to more than the whole). The words go by a finer count, rounded down each summer (`sureGiven`): the rounded tenths of five summers could claim a whole point for 0.88. `IMPACTS` says it on the player card once the switch is on.

## The league with it on

`npm run tune -- test/realism/mentor_league.tune.ts` (SEEDS=6 YEARS=20 FROM=700): six 32-team leagues, 20 years, the first five not counted, results drawn from the teams' strength (no games played).

| | off | on |
| --- | --- | --- |
| best 24 men of a team, overall | 79.09 ± 0.05 | 79.28 ± 0.05 |
| all active men | 72.93 ± 0.04 | 73.12 ± 0.04 |
| men 24 and under | 69.70 ± 0.04 | 69.83 ± 0.04 |
| spread between teams | 0.838 ± 0.009 | 0.813 ± 0.009 |
| men at 85 or better, league-wide | 97.9 ± 2.0 | 101.1 ± 1.9 |

- A team gives about 11 lessons a summer; 8 or 9 of them show, worth 0.3 of a point on average and 1.1 at the very most.
- About 17 coaches in the league at a time, giving one lesson in twelve. The book of who taught whom adds about 39 KB to a save.
- So the league gets about 0.2 of a point better and no less even. Nobody turns a season with it; a room led by the right man has its young men ready a little sooner, every year.

## Why one man passes down more than another

J, 2026-12-30: "Some pass down more than others based on traits?" They do: by leadership and the Mentor label.

- **The card and the page say so** (`whyWords`, held for J 2026-12-31): one line over who he would teach, "How much he passes down comes from his leadership: he looks to be a leader." Only what the rule reads, as your impression of him, never the score.
- **Hard work and years can count too** (`MentorConfig.also`, both 0 as shipped: bit for bit as before). They make a leader's teaching worth more or less; a man who is no leader has nothing to make more of.
- **Measured at a quarter each** (`mentor_league.tune.ts`, TRY, SEEDS=4 YEARS=20 FROM=700): a lesson adds 13% more, teachers differ a little more (spread 0.078 against 0.068), and 1.5% of lessons go to another man. The league is no better or less even than can be told from luck (best 24 men 79.32 against 79.29, ± 0.06). Turning it on moves the `long` pin, so it is J's call.
