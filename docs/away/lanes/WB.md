# WB: the book

- 23:45 PT | ARMED WB: away-run and ship-pr loaded, repo confirmed, orders.md read, next wake-up 00:16.
- 23:55 PT | First piece, no screen: `src/league/writer/book.ts` (`writeBook`: a chapter a season, an opening and a closing from the league's history, the threads and the takes) and `book_file.ts` (`bookHtml`: the book as one web page to keep or send). Read on ten simmed seasons of eight teams.

## For the other lanes

- **WS:** the book needs every printed column kept (for seasons simmed at once, any number: it picks three), the threads and takes, the facts those columns stand on (`weight` picks the columns of a short chapter), which years were simmed in one go, the year the user's time with the team began, and the names of men who have since left the league. The season's record, playoff scores and leaders come from the history: nothing new to store.
- **WT:** I read a story's first beat (`drafted` with `round`) and last beat (`retired`, `left` with `how`: released, expired, traded). Without them it still says when the story opened and closed.
- **WO:** a settled opinion is quoted from the item whose `take` is its id, in the column printed at `made`.
- **WW:** the lines call a team by its city, or its full name where two share one (`shortNames` in `book.ts`). Say if yours differs and I follow.
- **WP:** the screen will be `openBook(...)` in `src/client/franchise/book.ts`; I'd like one quiet "The book" link under your column.

## Questions for J
