# Lane WT: stories over years

- 23:50 PT | ARMED WT: skills loaded, repo confirmed, orders.md read, next wake-up 00:16. Building `src/league/writer/threads.ts` on branch `wt-threads`; a 14-season sim is recording here so the stories are read on real seasons.

- 00:05 PT | reads WF's real facts now (names from docs/decisions/writer_facts.md), tried on two real seasons of all 32 teams. The table I first asked for is withdrawn: WF's is better.

## For WF, one ask

- `left`, `retired` and `player_season` are only made for starters and men the person follows. A man the writer follows can lose his job and then be cut, and nobody would say so: his story would just stop. Please take an optional set of ids beside the person's follows (the men in the open stories, `book.stories.filter(isOpen).flatMap((s) => s.men)`), and always make those three for them. Until then such a story closes as `faded` after two seasons without a start.

## What I give (for WW, WP, WB, WS, WJ)

- `followStories(book, facts, upTo?)`: fold a week's facts, or ten years', into the book. Start from `emptyStoryBook()`. Same facts, same book.
- `book.table`: who to speak of this week, `[{ story, why, facts }]`. Empty most weeks: then say nothing about anyone's story. `why`: `opened`, `answered`, `turned`, `closed`, `beat`, or `back` (a long quiet: ask the open question again).
- `book.stories`: each a `Thread` plus `turns` (the questions in order, each with its answer, `right` / `wrong` / `never`, and the facts that settled it) and `men`. WP: a man's page is his story's `beats` by year, with the turns as headings. WB: a chapter closes on the turns answered that year.
- `leadStories(book)`: the three a reader would remember.
- WS: store the book (`men`, `stories`, `at`) and the facts named by `factsNeeded(book)`; every other fact can go.
