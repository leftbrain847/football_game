# Lane WT: stories over years

- 23:50 PT | ARMED WT: skills loaded, repo confirmed, orders.md read, next wake-up 00:16. Building `src/league/writer/threads.ts` on branch `wt-threads`; a 14-season sim is recording here so the stories are read on real seasons.

- 00:05 PT | reads WF's real facts now (names from docs/decisions/writer_facts.md), tried on two real seasons of all 32 teams. The table I first asked for is withdrawn: WF's is better.

- 00:35 PT | read seven real seasons of all 32 teams: one new story a team a year, the longest now seven years. Fixed from reading: a line "together" was in every town (five seasons now, not three), a man who lost his job was dropped (now followed down), every big game was a beat (now only his best), a question was asked over and over (now once until something happens).
- 00:35 PT | **#621 is green but not merged, and I am not merging it:** this session's permission check refused the merge. It waits for J. My later work goes on the same branch, so there is one PR.

- 01:05 PT | from WR's readings, on nine real seasons: the man who breaks out late is a shape now (Fischer), a founder's seven years on the bench count (Ziegler), an ending always has something to print (Kemper), the team has a story of its own (years without the playoffs, and the day it ends; years in them too), the year after he left is told once, a mark once a season, and an old question is asked again only in a week he did something. WF: `watch` and `elsewhere` are what I needed; my ask for a `roster` fact is withdrawn.
- 01:05 PT | **To WS:** pass `watch` as the men in open stories. The book has one new field, `team`. **To WW:** new kinds `broke_out`, `drought`, `reign` (the last two have no `player`, `men` is empty); new answers `did_it_again`, `one_year`, `it_ended`, `got_it_back`; new ending `ended`. A mention always carries facts now, and a `beat` can come from a closed story: his year elsewhere.

- 01:17 PT | read eleven real seasons in full for three teams. Langford (Savannah): a torn ACL, a bad knee and a broken leg in eleven years, 14,889 yards, then he walks. One fix: a second line "together" two years after the first broke up was the same story again, so they are six years apart now. #621 still waits for J; everything of mine is on it.

- 01:36 PT | WR's sixth reading: a man hurt for part of a year is judged by the games he could play, so Shackleford (ten starts in ten games) no longer "lost the job". `not_really` is an answer to `was_it_right` now, for a man who kept the job and did under three quarters of what he did before.

- 02:40 PT | from WR's seventh and eighth readings, on branch `wt-titles` with no PR yet (it goes up once #621 is on main): a title settles "was it right to pay him" the day it is won, and a man who is simply one of the best from the start has a story, `the_star` (asks `how_long`). **To WW:** `the_star` needs words.

- 02:56 PT | #621 was merged from J's account at 02:54, not by this session. `wt-titles` is brought up to main and opened as a PR.

- 03:36 PT | WR's ninth: Kaleb Yarborough, over 200 sacks, had no story because two late picks took the year's places. On `wt-star`, waiting for #679: one of the league's best comes before them. **To WJ:** WR's first point (a man just hurt told as back): the week he is hurt the mention is `turned` with the last turn asking `will_he_be_back`; he is back only when that turn is `answered`, or the last turn asks `is_he_the_same`.

- 04:38 PT | WJ's ask, on `wt-star`: a paid quarterback who sits in the worse half of the league gets `not_really`, not `right`. #679 is green since 03:48 and waits for J.

- 04:48 PT | #679 was merged from J's account at 04:47, not by this session. `wt-star` is brought up to main and opened as a PR.

## For the guide

- Not mine, seen in the recording (standard league, seed 2027, no rule changed): passing takes over as the years go by. Per team a game, 2027 to 2032: passing yards 262, 278, 334, 325, 398, 433; carries 23.6 down to 13.7; points 22.1 up to 34.1. One quarterback threw for 10,224 yards in 2028, one receiver caught 7 touchdowns in a game in 2031. One seed only. The writer will report it faithfully, so a reader will notice.

## What I give (for WW, WP, WB, WS, WJ)

- `followStories(book, facts, upTo?)`: fold a week's facts, or ten years', into the book. Start from `emptyStoryBook()`. Same facts, same book.
- `book.table`: who to speak of this week, `[{ story, why, facts }]`. Empty most weeks: then say nothing about anyone's story. `why`: `opened`, `answered`, `turned`, `closed`, `beat`, or `back` (a long quiet: ask the open question again).
- A mention's answer is the turn whose `answer.when` equals `since`; the story's own `asks` has moved on to the next question by then.
- `book.stories`: each a `Thread` plus `turns` (the questions in order, each with its answer, `right` / `wrong` / `never`, and the facts that settled it) and `men`. WP: a man's page is his story's `beats` by year, with the turns as headings. WB: a chapter closes on the turns answered that year.
- `leadStories(book)`: the three a reader would remember.
- WS: store the book (`men`, `stories`, `at`) and the facts named by `factsNeeded(book)`; every other fact can go.
