# You run the roster

J, 2026-12-30: "The user should have settings controls for what they allow the system to do (sign/ cut players/ staff, draft etc) so a user who wants to make all decisions can." Before this no screen signed, re-signed or cut anyone. Who decides, and the summer's steps that wait for you, are in WD's file; this one is the three things you do by hand.

- **Same rules as every team.** Nothing here has numbers of its own but one (`aboutMinimum`, below): the price and length are free agency's (`veteranContract` on the league's market), the cap, 53 players, the fewest at each position, and what a cut leaves on the cap (`settle`) are the ones the computer teams live by. No summer changes unless you say something.
- **Sign or cut** (Roster, and on a player's card): `src/league/my_moves.ts` makes the move on a copy, so the sheet shows what will happen and then keeps that same franchise. Allowed any time but two: while a draft is on, and signings between the last game and the draft (no team signs then).
  - Full roster, or he doesn't fit: the sheet picks the weakest man whose leaving makes it work, and you can change who.
  - Over the cap, a team short at a position may sign a man there for the minimum only if the market has him at about that already (`MY_MOVES.aboutMinimum`, 1.25 times). A staff may take anyone there, but it never makes itself short; a person can (a trade, Move to…, cuts), and three reviews found ways to a star for nothing. For a better man you make room as ever.
  - A cut counts in the season being played; once it is over, in the next one, so nothing can be charged to a finished year.
  - A man who chose to leave you this summer won't sign back until the next one.
  - Nor will a man you cut yourself, until next summer is over, and your staff can't bring him back then either. Nor one you let go when his deal ended though your staff wanted him, until the next summer. Without these, letting a man go and signing him back skipped his say, or swapped a dear deal for the market's (found in review).
  - He starts if he is better than the man there; a checkbox says otherwise.
- **Bring him back or let him go** (Deals ending): your word is kept in `extra.seasonSummer` (`src/league/myseason/summer.ts`), beside the draft room's picks and outside the season's world, so it changes no game. The summer carries it out (`expireContracts`, `calls`). You can change it until the first pick of the draft.
  - It skips only the staff's own test (good enough, not too old). He still has his say and his price, and what every team must leave free (6% of the cap) still holds. The men you ask for are signed before the staff's.
  - While games are left, prices are the look ahead's ranges, now for the men your staff doesn't want too. Once the season is over they are the real answers: the summer is run as far as its deals.
  - Practice squad deals always end.
- **What it does to your team** is read by the depth chart's own functions (`teamImpact`, `ifHeGoes`): who takes over where, his fit against the last man's, and every unit rating that moves.
- **Known:** a man you brought back can still be cut by your staff after the draft unless you decide cuts too (WD). A man released to make room in a trade still leaves nothing on your cap; that is the trade sheet's, and is to be fixed there.
- Tests: `test/league/my_moves.test.ts`, `test/client/season_summer.test.ts`, `test/client/moves.test.ts`.
