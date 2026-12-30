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
| His job | sits here, but is as good as the starter on more than half the teams; or the reverse. A part-time spot (second back, second tight end, nickel) counts neither way | 14% more; 6% less | × ambition |
| Money | nothing but who he is | 12% more, 15% less | ambition over or under the usual man's 55 |
| A star | above 80% of his position | 6% more | everyone |

- **The rule for leaving:** no team pays more than 12% over the market (`leaveAt`). A man who would need more goes to free agency, and won't sign with that team again the same summer. The most a man takes off is 25%.
- **The same for every team.** Your staff's side is unchanged: it wants men above 40% of their position, 33 or younger, in order of worth, while there is room under the cap. His price now has to fit that room.
- **Counted, never invented.** Every fact is read from the league: moves, depth charts, records, career. Where its memory ends (three seasons, for a man who has played elsewhere), he counts as a man with the usual ties and nothing is said about his years.
- **The page plays the summer out** (`summers.ts`, 2026-12-30). Quoting today's price was wrong: the market is steep, and a summer of growth, ageing and film moves a man and everyone he is measured against, so the price he then asked fell inside the range shown about 1 time in 10. Now the coming summer is run 25 times, up to the re-signing, by the summer's own code, each time with other luck; the page gives the middle 8 of 10 prices he asked and how often he stays, leaves or is let go. While games are left, results go on at the team's pace and film moves men as it has at their position so far this season. The luck comes from its own seeds, his scores from what you know of him, and everyone else grows as an average worker, so nothing about the real summer shows.

  How often the price he then asked was inside the range (six 8-team leagues that play their games, 3 years each, about 1,080 men a row; `test/realism/stay_preview.tune.ts`):

  | The page opened | Before | Now |
  | --- | --- | --- |
  | after one game | 5% | 78% |
  | midseason | 6% | 78% |
  | the season over | 10% | 81% |

  Men said to stay in about 7 of 10 summers stayed 7 to 8 times in 10. Before a game is played no price is shown: there is no film to go by, and a range then held only 66%. A man who retires is said to retire, not to be let go.
- **Before** (`stay_before.ts`): for each man whose deal ends after this season, what he is weighing today, what your staff would do, and what you can still change. It reads what you know of him, as a range, never his scores (a test swaps the scores and gets the same page). **After** (`answersOf`, `afterWords`): what he asked and each reason's share, kept for the newest summer (`extra.stay`).
- **What he signs for does tell you something about him.** The reasons after the summer show roughly how loyal and ambitious he was. That is meant: you learned it by dealing with him.

## What it does to a league

Twelve leagues of 32 teams, 15 years each, the same leagues with it off and on (2026-12-30; seeds 500 to 505 and 700 to 705):

| A year, whole league | Off | On (12%, as built) | On, with 15% |
| --- | --- | --- | --- |
| Men who left a team that wanted them | none | 7.1 of 249 asked | 2.8 |
| Average price of a re-signing | $7.21M ± 0.03 | $6.95M ± 0.03 | $7.04M ± 0.04 |
| Payroll, share of the cap | 83.8% | 82.7% | 83.0% |
| Players signed from free agency | 398 | 398 | 399 |
| Spread between the best and worst teams (24 best men, one sd) | 0.88 ± 0.01 | 0.95 ± 0.01 | 0.91 ± 0.01 |
| How much of a team's record carries to the next year | 0.12 ± 0.01 | 0.15 ± 0.02 | 0.15 ± 0.01 |

- About one man every four or five years for your own team; 5% of the men a losing team wants leave, 1% of a winner's. Asks average 3% under the market, one sd 7%.
- **It has a cost: teams end up further apart**, because winners pay less and lose fewer: 8% further at 12%, 4% at 15%. Whether a good record then lasts longer is within the noise here. A re-signing costs 4% less. `leaveAt` is the dial, and J's call.
- The sizes are a choice, not a measurement. Tried and dropped: half of these (too small to notice); counting any years here as a discount (every price fell 6%); calling a man new when it was the league's records that were new (it doubled the men who left); and "would start on most teams" for anyone good enough to start on one.

- `npm run tune -- test/realism/stay_league.tune.ts` makes the table. Results are drawn from each team's strength, because only the records reach the summer.
