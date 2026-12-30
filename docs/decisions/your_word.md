# Your word, and what teams are known for

J, 2026-12-29, on who a man is: "Agreed this impacts decisions - not on field play. And the user should be able to understand the impacts."

Off as shipped: `LeagueSimConfig.word` (`DEFAULT_WORD_CONFIG.enabled`, `src/league/mind/word.ts`). It also needs [He has a say](he_has_a_say.md) on, because that is where a promise counts. Off, every summer and every save is what it was, bit for bit.

- **Two promises**, to a man of yours whose deal ends after this season, three a year at most:

| Promise | Kept when | What it is worth to him |
| --- | --- | --- |
| "You'll start next season" | he is first in a spot on your depth chart for 75% of the weeks he is healthy | what sitting costs you today: he weighs his job as if he had it |
| "We won't trade or cut you next season" | he is still yours when that season ends | up to 6% off his price, × loyalty |

- **He believes part of it:** promises kept ÷ promises made over the last three seasons, counted as if you began with three kept and one broken. So 75% for a team with no record.
- **A job promised to a man who already starts is worth nothing.** That is what stops free discounts.
- **Settled by facts, never a feeling.** Weeks are counted as they are played, on the chart of that week (`LeagueSeason.word`); a bye or a week he is hurt is no week; healthy for fewer than four weeks, it counts for nothing. Traded or cut, either promise is broken.
- **Your staff keeps your word for you.** He is locked first in his spot when camp opens, and the staff's own trades, cuts and free-agent swaps leave him alone, even over the cap. So a promise costs you the freedom to do better at his spot. Only you can break it.
- **What it does afterwards**, for three summers: a man you kept your word to asks 4% less; one you broke it to asks 10% more, or won't sign with you once he is gone. Everyone else asks 2% more for each one broken, 0.5% less for each kept.
- **What a team is known for** is the same count for every team: those promises, and men traded or cut with time left on their deals, 0.5% each over or under the average team. Never past 6% either way. It moves what men ask to stay and to sign, with that team alone.
- **Taken back before he signs, it costs nothing,** because it bought nothing.
- **Before and after in words:** `word_words.ts`, from the same functions that act. It reads what you know of a man, never his scores.

## What it does to a league

Four leagues of 32 teams, 12 years each (2026-12-30, `npm run tune -- test/realism/word_league.tune.ts`):

| A year | A man's say only | With names | And four teams promising all they can |
| --- | --- | --- | --- |
| Average price of a re-signing | $7.14M ± 0.07 | $7.13M ± 0.07 | $7.06M ± 0.07 |
| Payroll, share of the cap | 83.9% | 84.0% | 83.5% |
| Men who leave, whole league | 5.5 | 5.1 | 4.9 |
| Spread between the best and worst teams | 0.91 ± 0.02 | 0.93 ± 0.02 | 0.91 ± 0.02 |

- Names differ by about 1% of a price between teams (one sd); the furthest from the average is about 2.4%.
- Three promises a year, all kept, save a team about $1.1M a year of a $255M cap. The best 24 men on those teams are no better or worse than chance would give (79.4 ± 0.1 against 79.3 ± 0.1).
- The sizes are a choice, not a measurement.

## Not done

- Computer teams are known for what they do but make no promises, so only you have that $1.1M.
