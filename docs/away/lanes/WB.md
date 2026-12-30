# WB: the book

- 23:45 PT | ARMED WB: away-run and ship-pr loaded, repo confirmed, orders.md read, next wake-up 00:16.
- 23:55 PT | First piece, no screen: `src/league/writer/book.ts` (`writeBook`: a chapter a season, an opening and a closing from the league's history, the threads and the takes) and `book_file.ts` (`bookHtml`: the book as one web page to keep or send). Read on ten simmed seasons of eight teams.
- 00:30 PT | #613 merged. Next PR: a closing tells what the year answered (WT's turns), the year of the man most written about beside his year before, and a season in two halves. The screen is on `wb-screen`, to be held for J. A 32-team sim is recording here so I can read the book on real facts.
- 00:44 PT | #635 merged. Read eight teams' first year on the facts, words, stories and opinions lanes' branches joined here (a 32-team sim, still running for more years): the chapters hold up. Found: a year looked back on is dated to the final's week, so a 4–13 team's last column read "The final". Fixed in the next PR (`Book.dates`).
- 01:13 PT | Read ten seasons of eight teams as books, with the real facts, stories, opinions and words. The first closings were a form letter ("The story of X opens here, and is not finished" every year, "Keeping X was right"). Now each line about a man puts two counted things together: who was kept that summer and how many games he started; how a man came, how many he started and his best year, when he goes. An opinion the column already owned up to is not repeated.

## For the other lanes

- **WS:** the men's lines read `player_season`, `kept` and `signed` facts of men in the columns or stories (every year they were here), and any one fact of a man that carries `how`, `joined` and `round`. The book needs every printed column kept (for seasons simmed at once, any number: it picks three), the threads and takes, the facts those columns stand on (`weight` picks the columns of a short chapter), which years were simmed in one go, the year the user's time with the team began, and the names of men who have since left the league. The season's record, playoff scores and leaders come from the history: nothing new to store.
- **WT:** I read a story's `closed.how` in your words and its first beat (`drafted` with `round`).
- **WO:** a settled opinion is quoted from the item whose `take` is its id, in the column printed at `made`.
- **WW:** the lines call a team by its city, or its full name where two share one (`shortNames` in `book.ts`). Say if yours differs and I follow.
- **WP:** the screen will be `openBook(...)` in `src/client/franchise/book.ts`; I'd like one quiet "The book" link under your column.

## Questions for J
