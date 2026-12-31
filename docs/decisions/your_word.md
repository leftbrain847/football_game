# Your word, and what teams are known for

J, 2026-12-29, on who a man is: "Agreed this impacts decisions - not on field play. And the user should be able to understand the impacts."

On: `LeagueSimConfig.word` (`DEFAULT_WORD_CONFIG.enabled`, `src/league/mind/word.ts`). It also needs [He has a say](he_has_a_say.md) on, because that is where a promise counts. Off, every summer and every save is what it was, bit for bit.

- **Two promises**, to a man of yours whose deal ends after this season, three a year at most:

| Promise | Kept when | What it is worth to him |
| --- | --- | --- |
| "You'll start next season" | he is first in a spot on your depth chart for 75% of the weeks he is healthy | what sitting costs you today: he weighs his job as if he had it |
| "We won't trade or cut you next season" | he is still yours when that season ends | up to 6% off his price, × loyalty |

- **He believes part of it:** promises kept ÷ promises made over the last three seasons, counted as if you began with three kept and one broken. So 75% for a team with no record.
- **A job promised to a man who already starts is worth nothing.** That is what stops free discounts.
- **Settled by facts, never a feeling.** Weeks are counted as they are played, on the chart of that week (`LeagueSeason.word`); a bye or a week he is hurt is no week; healthy for fewer than four weeks, it counts for nothing. Traded or cut before the champion is crowned, either promise is broken. A man who is traded, retires or doesn't sign before the promise begins was promised nothing.
- **Your staff keeps your word for you.** He is locked first in a spot when camp opens (never one where you locked another man), and the staff's own trades, cuts and free-agent swaps leave him alone, even over the cap. So a promise costs you the freedom to do better at his spot. Only you can break it. You can't promise more jobs than a position has spots left.
- **What it does afterwards**, for three summers, and for the man himself at least until his next deal: a man you kept your word to asks 4% less; one you broke it to asks 10% more, or won't sign with you once he is gone. Everyone else asks 2% more for each one broken, 0.5% less for each kept.
- **What a team is known for** is the same count for every team: those promises, and men traded, or cut with money still owed, 0.5% each over or under the average team. Never past 6% either way. It moves what men ask to stay and to sign, with that team alone.
- **Taken back before he signs, it costs nothing,** because it bought nothing. (Any promise marks the season as changed by you, even one taken back, so Make again won't replay that season.)
- **Before and after in words:** `word_words.ts`, from the same functions that act. It reads what you know of a man, never his scores.

- **When you run the roster yourself** (2026-12-31, with [you run the roster](you_run_the_roster.md) and [who decides](who_decides.md)): a free agent you sign by hand asks what the summer's own free agency would have him ask of your team, name and all, and won't sign if you broke a promise to him. The Cut sheet and the summer's cut page say what a cut would break before you make it. Your staff's ideas never include a man you promised. If you set your own depth chart, no spot is locked for him: starting him is yours to do.
- **Once the season is over** the sheet shows real answers, so a promise shows what he would say with it, before you give it.
- **Where you see it:** Roster, Deals ending. Each man your staff wants, or you want back, shows both promises and what they would do; "Your word" shows the ones running, the ones settled, and what your team is known for. A trade that would break one says so first.

## What it does to a league

Four leagues of 32 teams, 12 years each (2026-12-30, `npm run tune -- test/realism/word_league.tune.ts`):

| A year | A man's say only | With names | And four teams promising all they can |
| --- | --- | --- | --- |
| Average price of a re-signing | $6.96M ± 0.06 | $6.99M ± 0.06 | $6.96M ± 0.07 |
| Payroll, share of the cap | 83.5% | 83.5% | 83.1% |
| Men who leave, whole league | 7.8 ± 0.5 | 7.4 ± 0.5 | 6.7 ± 0.5 |
| Spread between the best and worst teams | 0.96 ± 0.02 | 0.95 ± 0.02 | 0.95 ± 0.02 |

- Names differ by about 1% of a price between teams (one sd); the furthest from the average is about 2.4%.
- Three promises a year, all kept, save a team about $1.1M a year of a $255M cap. The best 24 men on those teams are not clearly better (79.4 ± 0.1 against 79.3 ± 0.1).
- The sizes are a choice, not a measurement.

## Not done

- The page's look ahead leaves out promises the season hasn't settled yet: up to 10% for the man himself (his row says so), 2% for each other man (it doesn't).
- "Takes 3% off his price" forgets the league's minimum: a man already at it can't ask less.
- An old save's next summer differs a little even if you promise nothing: names from the last three years' trades and cuts move prices by about 1%.
- If you save a new depth chart in the middle of your own game, that week counts on the chart you saved.
- A man you release to make room in your own trade isn't counted in your team's name (a promise to him is). The file doesn't keep what he was owed.
- Computer teams are known for what they do but make no promises, so only you have that $1.1M.
