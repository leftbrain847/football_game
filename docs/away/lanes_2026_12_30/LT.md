# Lane LT: loading screens with tips

- 11:40 PT | started. Tips on #688's first screen and on every other wait.
- 12:10 PT | built: one shared piece, 33 tips each checked against the code, a line about a followed player. Walked on the one-page build at 390 px: first load, a new league, before a game, a sim, a rule trial, What pays.
- For the other lanes: a tip names your feature (`src/client/tips/list.ts`). If you change what it does, what it is called or where it is, `test/client/tips.test.ts` tells you; change the tip with it.

## Screens for QA

First load; Building your team; Getting the league ready (card, before a game); a sim on Team; a house rule's Try it; Roster › What pays while measuring.

- 12:55 PT | a fresh reviewer failed the first version: the line was wrong in the middle of the playoffs, the card took taps meant for the page, the first page's tips changed too fast, some checks could not fail. Fixed.
- 13:20 PT | a second fresh reviewer: the numbers in the line held over a whole simmed season with playoffs; two tips sent a new player to a list that is empty until a season is played. Fixed, with his smaller finds.
- 13:55 PT | #725 open. A third fresh reviewer: the coaches' tip was early for a new league, and the tip in League setup sat half under its buttons. Fixed.
- 14:40 PT | a fourth found that a tap on the card could press the button hidden under it and sim the season. The card now keeps those taps, and the page scrolls clear of it. A fifth: pass.
- 15:00 PT | the league rule trial (#668) came in with no tip: added.
- 15:05 PT | green. Main had moved meanwhile: the coaches' page was redrawn (the tip still holds, its check now reads the new page) and a phone can throw the ball away (a new tip). One more round of checks for that.
- 15:50 PT | green again, and main had renamed a button one check read and moved the notes: fixed, and both made less easy to break.
- Found, not mine: the call-outs in a game you play in the playoffs count a career without that postseason's earlier games (`src/client/franchise/milestones.ts` never reads `checkpoint.bracket.results`; `src/client/tips/followed.ts` `countsOf` does).

## Questions for J

1. Quick games get no card in the moment before kickoff (half a second here, two or three on a slow phone). It is built (`beforeGame`), but one test of quick games would have to wait for it. My pick: yes, allow that test change. Until then: left out.
