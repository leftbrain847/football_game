# He has a say when his deal ends

J, 2026-12-29: "you should get an idea of who the player is as his career progresses [...]. Agreed this impacts decisions - not on field play. And the user should be able to understand the impacts."

On as shipped since 2026-12-30 (J approved #678 with #696): `LeagueSimConfig.stay` (`DEFAULT_STAY_CONFIG.enabled`, `src/league/mind/stay.ts`). A season played before it is played again without it. Off, every summer and every save is what it was, bit for bit.

- **Before this,** a man the staff wanted always signed at his market price. Now he asks for less, asks for more, or leaves.
- **What he weighs**, each a share of his market price, added up:

| Reason | The fact | How much, at most | Who he is |
| --- | --- | --- | --- |
| His years here | seasons in a row, against the usual 4 (a rookie deal) | 20% less at 8 seasons, 15% more after 1 | × loyalty |
| Winning | this season's record | 16% either way | × ambition |
| Late in his career | 31 or older: the record counts more | 8% either way | × ambition |
| His job | sits here, but is as good as the starter on more than half the teams; or the reverse. A part-time spot (second back, second tight end, nickel) counts neither way | 14% more; 6% less | × ambition |
| Money | nothing but who he is | 12% more, 15% less | ambition over or under the usual man's 55 |
| A star | above 80% of his position | 6% more | everyone |

- **The rule for leaving:** no team pays more than 12% over the market (`leaveAt`). A man who would need more goes to free agency, and won't sign with that team again the same summer. The most a man takes off is 25%.
- **The same for every team.** Your staff's side is unchanged: it wants men above 40% of their position, 33 or younger, in order of worth, while there is room under the cap. His price now has to fit that room.
- **Counted, never invented.** Every fact is read from the league: moves, depth charts, records, career. Where its memory ends (three seasons, for a man who has played elsewhere), he counts as a man with the usual ties and nothing is said about his years.
- **Before** (`stay_before.ts`): for each man whose deal ends after this season, his reasons as they stand today and what you can still change; and how it will likely go. That part runs the summer itself 48 times under other dice: ageing, retiring, the games left, the season's film still to come, and his scores drawn from what you know of him, never read (a test swaps the scores and gets the same page). A price range is where four in five land.
- **Measured** (`test/realism/stay_ahead.tune.ts`, looks taken at mid-season): 82% of 1,203 real asks fell inside the range in four leagues with drawn results, 82% of 664 in three small leagues that played every game with staffs that learn. Told 80 to 95% likely to be wanted, 88% were; told 15 to 50% likely to leave, 23 to 31% did. The first version showed only what his character left open, at today's price: the guide found one man shown at $35.6M to $36.4M who signed for $29.7M. Before the season's first game it was 77% of 661 in those small leagues, a new league's first season included: staffs with no film at all may change their minds by more than anything here can say, and the sheet says so then.
- **After** (`answersOf`, `afterWords`): what he asked and each reason's share, kept for the newest summer (`extra.stay`).
- **What he signs for does tell you something about him.** The reasons after the summer show roughly how loyal and ambitious he was. That is meant: you learned it by dealing with him.

## What it does to a league

Twelve leagues of 32 teams, 15 years each, the same leagues with it off and on (2026-12-30; seeds 500 to 505 and 700 to 705):

| A year, whole league | Off | On (12%, as built) | On, with 15% |
| --- | --- | --- | --- |
| Men who left a team that wanted them | none | 7.6 of 249 asked | 2.7 |
| Average price of a re-signing | $7.21M ± 0.03 | $6.97M ± 0.03 | $7.04M ± 0.03 |
| Payroll, share of the cap | 83.8% | 82.9% | 83.1% |
| Players signed from free agency | 398 | 402 | 401 |
| Active men a team | 51.9 | 51.8 | 51.8 |
| Spread between the best and worst teams (24 best men, one sd) | 0.88 ± 0.01 | 0.94 ± 0.01 | 0.90 ± 0.01 |
| How much of a team's record carries to the next year | 0.12 ± 0.01 | 0.17 ± 0.01 | 0.13 ± 0.01 |

- About one man every four years for your own team; 5% of the men a losing team wants leave, 1% of a winner's. Asks average 3% under the market, one sd 7%.
- **It has a cost: good teams stay good a little longer**, because winners pay less and lose fewer: teams end up 7% further apart at 12%, 3% at 15%. A re-signing costs 3% less. `leaveAt` is the dial, and J's call.
- **A place he leaves gets filled.** Free agency gives a team three turns a summer; with men leaving too, rosters fell about a man short by the third summer. A team now has one more turn for each man who left it (`freeAgency`, `leftTeam`).
- The sizes are a choice, not a measurement. Tried and dropped: half of these (too small to notice); counting any years here as a discount (every price fell 6%); calling a man new when it was the league's records that were new (it doubled the men who left); and "would start on most teams" for anyone good enough to start on one.

- `npm run tune -- test/realism/stay_league.tune.ts` makes the table. Results are drawn from each team's strength, because only the records reach the summer.
