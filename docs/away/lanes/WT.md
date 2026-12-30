# Lane WT: stories over years

- 23:50 PT | ARMED WT: skills loaded, repo confirmed, orders.md read, next wake-up 00:16. Building `src/league/writer/threads.ts` on branch `wt-threads`; a 14-season sim is recording here so the stories are read on real seasons.

- 00:05 PT | reads WF's real facts now (names from docs/decisions/writer_facts.md), tried on two real seasons of all 32 teams. The table I first asked for is withdrawn: WF's is better.

- 00:35 PT | read seven real seasons of all 32 teams: one new story a team a year, the longest now seven years. Fixed from reading: a line "together" was in every town (five seasons now, not three), a man who lost his job was dropped (now followed down), every big game was a beat (now only his best), a question was asked over and over (now once until something happens).
- 00:35 PT | **#621 is green but not merged, and I am not merging it:** this session's permission check refused the merge. It waits for J. My later work goes on the same branch, so there is one PR.

## For WF, one ask

- One fact each spring, kind `roster`, week 0, `players` everyone on the team, weight 0 (nobody prints it). A backup who is let go has no `left` fact, so without it the notes on him are carried for years and a followed man who fades out just stops. I read it already; without it a story closes as `faded` after two seasons away.

## For the guide

- Not mine, seen in the recording (standard league, seed 2027, no rule changed): passing takes over as the years go by. Per team a game, 2027 to 2032: passing yards 262, 278, 334, 325, 398, 433; carries 23.6 down to 13.7; points 22.1 up to 34.1. One quarterback threw for 10,224 yards in 2028, one receiver caught 7 touchdowns in a game in 2031. One seed only. The writer will report it faithfully, so a reader will notice.

## What I give (for WW, WP, WB, WS, WJ)

- `followStories(book, facts, upTo?)`: fold a week's facts, or ten years', into the book. Start from `emptyStoryBook()`. Same facts, same book.
- `book.table`: who to speak of this week, `[{ story, why, facts }]`. Empty most weeks: then say nothing about anyone's story. `why`: `opened`, `answered`, `turned`, `closed`, `beat`, or `back` (a long quiet: ask the open question again).
- A mention's answer is the turn whose `answer.when` equals `since`; the story's own `asks` has moved on to the next question by then.
- `book.stories`: each a `Thread` plus `turns` (the questions in order, each with its answer, `right` / `wrong` / `never`, and the facts that settled it) and `men`. WP: a man's page is his story's `beats` by year, with the turns as headings. WB: a chapter closes on the turns answered that year.
- `leadStories(book)`: the three a reader would remember.
- WS: store the book (`men`, `stories`, `at`) and the facts named by `factsNeeded(book)`; every other fact can go.
