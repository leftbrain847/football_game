# Who decides

J, 2026-12-30: "The user should have settings controls for what they allow the system to do (sign/ cut players/ staff, draft etc) so a user who wants to make all decisions can", then "Agreed on default to ask me".

A page from Team with a row each for players whose deals end, free agents, cuts, trades, the draft and the depth chart, each on **Me** (nothing happens without you), **Ask me** (your staff suggests, you approve) or **Staff** (as before). Settings in the file: `extra.decides` (`src/league/decide/settings.ts`).

- **New franchises** start on Ask me for deals, cuts and trades, Staff for the rest. **A file from before** has no settings and stays on Staff until changed.
- **Only your team.** Every other team's turn is as it was. Yes to everything is the summer your staff would have had, bit for bit (`test/league/decide/summer.test.ts`), so no pinned result moves.
- **The summer stops for you** when the season is over, as it already did for the draft: whose deals to renew, the draft, then who is cut, who is signed, trades, and getting under the cap. A step with nothing to say is passed over. Each is worked out from your answers before it (`summerNext`, `src/league/myseason/waits.ts`; pages in `src/client/franchise/desk.ts`). Your answers live with the year in progress (`extra.seasonSummer`), never in the world the season is played from.
- **How a step takes your word** (`src/league/decide/hand.ts`): the step runs once to see what your staff wants, then again with what you said. A move your staff thought of keeps the turn it had, and no other team may take a man you said yes to before it. A signing you pick yourself takes your team's next free turn, so another team may get him first: the same rule for everyone.
- **A signing that cuts a man** is both a signing and a cut: the stricter of the two settings decides.
- **An answer is good only for what it was given on.** Your roster changed since: the deals are asked again, with your ticks. Anything else changed since (a trade, a setting, a deal): the steps after the draft are asked again (`wordOf`). So an old list of cuts is never filled up by your staff.
- **A new franchise's first draft** asks who goes too, once its last pick is in (`firstCuts`).
- **Limits still hold.** Every team has 53 players at most and is under the cap when the season starts; the page won't go on until you are. Short at a position is a warning, not a wall: a team without a kicker can still play.
- **Several seasons in one go:** Stop each summer (the run waits for your answers, then plays the seasons it had left), or Staff answers (your staff answers everything about the summer, the draft included). The choice is by the sim buttons and on the page, and shows only when something would wait. It starts on Stop, because Me means nothing happens without you. "Let my staff do the rest of this summer" does the same for one summer.
- **The depth chart never holds a season up.** On Me and Ask me your staff changes nothing in season; on Ask me its idea for the week waits on Team, and goes when it no longer stands. In the summer your order is kept: men who left come out, the next man up starts, new men follow. This holds in long runs too, whatever the choice above.
- **What counts as a change to the season:** only the depth chart row, because games read it (`gameCheckOf`). The other rows are about the summer.
- Not here: hiring and firing coaches (J: a later step).
