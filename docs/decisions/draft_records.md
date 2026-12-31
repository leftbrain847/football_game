# Where a man was drafted

From J's page of 2026-12-30/31 (year, round, pick, team and position on the player card), built 2026-12-31.

- **A league's first men have made-up picks**, and each was made up alone: in a 32-team league about 400 of 1,470 shared a pick with someone, and a rookie could have been drafted by a team he never played for. A new franchise now makes one draft a year of them (`src/franchise/past_drafts.ts`): every pick once, by the team that held it, his round kept. About 6 in 10 men in their first four seasons are on the team that drafted them. A year with more men than picks leaves the last of them undrafted (30 to 60 men; 125 to 165 when this summer's draft is still to come, since first-year men then share the year before with the men ahead of them).
- **Their year is the league's own way of saying it:** a draft carries the year of the season before a man's first.
- **What else moves:** only what is worked out from a pick. Rookie deals follow the new number (a league's payroll moved by 1% in 32-team leagues, up to 3% in 8-team ones). Rosters, ratings, names and charts are the same men.
- **Only for new leagues** made on the New franchise screen. Saved leagues keep what they have. The Monthly Challenge does too: everyone's league that month must stay the same one. Leagues made by tests, the gauntlet and the long runs don't ask for it, so no pinned result moves.
- **A full draft's pick** is kept on the man (`Player.startup`: year, round, pick, team; `null` when nobody took him). It is no rookie draft: his deal and his price go on reading `Player.draft`.
- **The position he was drafted at** needs no record: it is where he learned the game (`homePosition`), which a move on his card never changes.
