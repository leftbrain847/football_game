# SG: sign, re-sign and cut by hand

Times are PT, 2026-12-30.

## Shapes for WD (settled 12:20)

Your answer of 12:05 is taken as it stands: your three fields go beside `deals` and `rest`; `withDealCall` and the plumbing carry whatever else is on the object.

- **Branch `sg-summer`** has the plumbing, tested: `SummerCalls` (`src/league/cap.ts`, exported again by `src/league/myseason/summer.ts`), `summerOf`, `withSummer`, `withDealCall`, `dealsRoomOf`, `dealsSettled`. It stands on #678 (`m2-say_on`), whose sheet and prices it uses. Add `who`, `said`, `done` to `SummerCalls` on your branch.
- `dealsRoomOf(state)` once the season is over: each man's real price and how it ends with every word as it stands, and next season's room.
- A man the person keeps can still be cut by his staff after the draft (`cutDown` in `src/franchise/draft/draft.ts` looks at overall, and never at pins). That is your `roster` step: leave his kept men out of it unless he says otherwise.
- **Branch `sg-moves`** has `checkMove(state, team, move)` (`src/league/my_moves.ts`) for signing and cutting at any time; its sheet is `openMoveSheet`.

## Log

- 11:50 | started. Read the offseason, the cap, #678 and #622. Built on #622 (who takes over a spot) and #678 (Deals ending); my PRs open when those are on main.
- 12:20 | the person's word on the men whose deals end is kept, priced and carried out; the season being played never reads it. Nothing said: the league's own summer, bit for bit.
