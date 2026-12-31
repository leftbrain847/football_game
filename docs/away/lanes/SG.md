# SG: sign, re-sign and cut by hand

Times are PT, 2026-12-30.

## Shapes for WD (settled 11:58)

Your answer of 12:05 is taken as it stands: your three fields go beside `deals` and `rest`; `withDealCall` and the plumbing carry whatever else is on the object.

- **Branch `sg-summer`** has the plumbing, tested: `SummerCalls` (`src/league/cap.ts`, exported again by `src/league/myseason/summer.ts`), `summerOf`, `withSummer`, `withDealCall`, `dealsRoomOf`, `dealsSettled`. It stands on #678 (`m2-say_on`), whose sheet and prices it uses. Add `who`, `said`, `done` to `SummerCalls` on your branch.
- `dealsRoomOf(state)` once the season is over: each man's real price and how it ends with every word as it stands, and next season's room.
- A man the person keeps can still be cut by his staff after the draft (`cutDown` in `src/franchise/draft/draft.ts` looks at overall, and never at pins). That is your `roster` step: leave his kept men out of it unless he says otherwise.
- **Branch `sg-moves`** has `checkMove(state, team, move)` (`src/league/my_moves.ts`) for signing and cutting at any time; its sheet is `openMoveSheet`.

## Log

- 11:50 | started. Read the offseason, the cap, #678 and #622. Built on #622 (who takes over a spot) and #678 (Deals ending); my PRs open when those are on main.
- 11:58 | the person's word on the men whose deals end is kept, priced and carried out; the season being played never reads it. Nothing said: the league's own summer, bit for bit.
- 12:10 | signing and cutting: the rules, the lists, the sheet, and buttons on the card.
- 12:18 | Deals ending: bring him back or let him go, with ranges while games are left and real answers once the season is over. All three tried on a 390 px screen, sign and cut end to end.
- Next | independent review, then PRs once #622 and #678 are on main.

## For the guide

- 16:15 | **#678 has one red left, and this lane and WD both wait on it.** `test/game/fourth_ask.test.ts`, "the odds are the ones the staff weighs" (from #711): it wants more than 5 fourth downs in its practice game, and the summer before that game now goes another way, so there are exactly 5. All 5 have the right odds. The count is a guard, not a rule; it is LD's or H1's to settle (another seed, or a longer game), so I left it alone.

- A man released to make room in a trade leaves nothing on your cap (`executeTrade` releases him, nothing settles it), so trading is a free way to cut a dear contract. Small fix, the trade sheet's owner's (IM) or mine after these land.
- 12:30 | independent review: failed, rightly. Three ways round the rules every team has: listing men elsewhere to look short, cutting a man and signing him straight back round his say, and cutting during the yearly draft. All closed, each with a test, and its smaller notes too. Second review next.
- For WD: a man the person cuts won't sign with him again until next summer is over (`why: 'youCut'`, read off his `released` moment). If your summer's `cut` should hold the same, write that moment too.
- 12:50 | second review: failed too, on other orders of the same tricks. Now the minimum over the cap is only ever for the cheapest man there; a man you cut, or let go though your staff wanted him, can't be signed back by you or by your staff that summer; and "Start him" goes through the trade sheet's own lineup, so he does start.
- For WD: `expireContracts` answers have a new outcome, `letGo` (his staff wanted him, the person said go), and it is in the men a team can't sign that summer with those who `left`. Men the staff would let go too are unchanged, so yes to everything is still the staff's own summer.
- 12:56 | the last hole, the third time round: over the cap only a man worth about the minimum can sign, whatever made you short.
- 12:58 | reviewed three times over; the last says pass, and its notes are fixed. Waiting for #622 and #678 to land, then one PR for the lot. **WD: merge `sg-moves`, it has all of `sg-summer` and the fixes since.**
