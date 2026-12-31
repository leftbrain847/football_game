# Trades both ways

J, 2026-12-30, from the hidden parts list (`one-way-trades`, `truth-edge`): shop one of your own men, ask for a pick or two players, teams call you now and then with a real offer, and "They rate him 71. You know he's 76." A scripted person trying hard must not be able to farm value. Computer teams' own trades and pinned results don't change.

- **Shop him** (`src/franchise/trade/shop.ts`): every team is asked, and each offer is one its own verdict (`evaluateTrade`) accepts. A team offers from its side of the table: pieces that add up to what he's worth to it. It doesn't volunteer a man it has buried and you'd start (`volunteer`), or a seventh-rounder to round up (`minPiece`). Finding those is yours: tap the offer and ask.
- **Calls** (`calls.ts`): worked out from the seed, year and week, so looking again or loading the file never rolls a new one. It is an offer shopping him would have got you, for a man they'd start, that your own staff would take too. Pinned men are never asked for. The answer is kept in `extra.phone`, which no game reads.
- **Their rating** (`theirRead`): his overall plus that team's misread (and its film's points), the number its price is built on. Often within a point or two, since teams see their own men daily and hear what the league thinks; it says so when it is the same.

## Why there is a memory

Teams price a man by their own depth chart, so one buried on one team is worth many times more to another. Of 318 men on six teams, 198 could have been bought and sold on the same day at a profit (seed 11). Picks have the same gap between contenders and rebuilders. So your deals carry `DealTerms` (`terms.ts`):

- **What you paid** is remembered (`rememberPaid`), for men and picks. No team counts him for more until he has played 12 games for you. Keeping and playing him is the reward for spotting him; the flip isn't.
- A free agent signed this year counts for little until he has played: they could have signed him.
- A man you drafted goes for about his pick until he has played. Asking for picks opened that door: an independent review sold a dozen men for middle-round picks each summer and drafted whoever resold highest, for 21 to 34% more on paper than a control.
- A hurt man, and one whose deal ends this season, are worth less to a buyer.
- Picks are priced by the records once games are played, not only by ratings; this year's can't be traded once its draft has started.
- A team can't go over the cap for your man or below its roster minimum.
- Asking for a starter and his backup prices the backup as the starter he'd become (`evaluateTrade`; only trades with two men going out, which computer teams never make).

Measured on one league (seed 11) by a script that knows every price. Buying and selling on: 70 trades and +49% without the memory, no profitable flip with it. Hoarding whatever is cheapest for 60 trades: +81% on paper under the old one-way sheet, +38% now. What is left of the paper gain is men it can't sell on for more than it gave.

What is not stopped, on purpose: buying men who would start for you. In the review a script went from 8th to 1st by strength in 5 trades (78.1 to 82.6 in 15), as it could on the old sheet. It pays for them, and its own cap bill comes in the summer. That is the trading edge.
