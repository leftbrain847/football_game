# He has a say when his deal ends

J, 2026-12-29: "you should get an idea of who the player is as his career progresses [...]. Agreed this impacts decisions - not on field play. And the user should be able to understand the impacts."

On as shipped once J merges the switch-on: `LeagueSimConfig.stay` (`DEFAULT_STAY_CONFIG.enabled`, `src/league/mind/stay.ts`). A season played before it is played again without it. Off, every summer and every save is what it was, bit for bit.

- **Before this,** a man the staff wanted always signed at his market price. Now he asks for less, asks for more, or leaves.
- **What he weighs**, each a share of his market price, added up:

| Reason | The fact | How much, at most | Who he is |
| --- | --- | --- | --- |
| His years here | seasons in a row, against the usual 4 (a rookie deal) | 20% less at 8 seasons, 15% more after 1 | × loyalty |
| Winning | this season's record | 16% either way | × ambition |
| Late in his career | 31 or older: the record counts more | 8% either way | × ambition |
| His job | sits here, but is better than the starter on more than half the teams; or the reverse. A part-time spot (second back, second tight end, nickel) counts neither way | 14% more; 6% less | × ambition |
| Money | nothing but who he is | 12% more, 15% less | ambition over or under the usual man's 55 |
| A star | above 80% of his position | 6% more | everyone |

- **The rule for leaving:** no team pays more than 12% over the market (`leaveAt`). A man who would need more goes to free agency, and won't sign with that team again the same summer. The most a man takes off is 25%.
- **The same for every team.** Your staff's side is unchanged: it wants men above 40% of their position, 33 or younger, in order of worth, while there is room under the cap. His price now has to fit that room.
- **Counted, never invented.** Every fact is read from the league: moves, depth charts, records, career. Where its memory ends (three seasons, for a man who has played elsewhere), he counts as a man with the usual ties and nothing is said about his years.
- **Before** (`stay_before.ts`): for each man whose deal ends after this season, what he is weighing today, what your staff would do, and what you can still change. It reads what you know of him, as a range, never his scores (a test swaps the scores and gets the same page). **After** (`answersOf`, `afterWords`): what he asked and each reason's share, kept for the newest summer (`extra.stay`).
- **What he signs for does tell you something about him.** The reasons after the summer show roughly how loyal and ambitious he was. That is meant: you learned it by dealing with him.

## What it does to a league

Six leagues of 32 teams, 15 years each, the same leagues with it off and on (2026-12-30):

| A year, whole league | Off | On (12%, as built) | On, with 15% |
| --- | --- | --- | --- |
| Men who left a team that wanted them | none | 6.2 of 249 asked | 2.2 |
| Average price of a re-signing | $7.2M | $6.9M | $7.0M |
| Payroll, share of the cap | 83.8% | 82.6% | 82.9% |
| Players signed from free agency | 398 | 398 | 400 |
| Spread between the best and worst teams (24 best men, one sd) | 0.88 ± 0.01 | 0.95 ± 0.01 | 0.90 ± 0.01 |
| How much of a team's record carries to the next year | 0.11 ± 0.02 | 0.16 ± 0.02 | 0.10 ± 0.02 |

- About one man every five years for your own team; 4% of the men a losing team wants leave, 1% of a winner's. Asks average 3% under the market, one sd 7%.
- **It has a cost: good teams stay good a little longer**, because winners pay less and lose fewer. Money and turnover hardly move. At 15% that goes away, and so, nearly, does leaving. `leaveAt` is the dial, and J's call.
- The sizes are a choice, not a measurement. Tried and dropped: half of these (too small to notice); counting any years here as a discount (every price fell 6%); calling a man new when it was the league's records that were new (it doubled the men who left); and "would start on most teams" for anyone good enough to start on one.

- `npm run tune -- test/realism/stay_league.tune.ts` makes the table. Results are drawn from each team's strength, because only the records reach the summer.
