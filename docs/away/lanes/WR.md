# WR: the reader

- 23:46 PT | ARMED WR: away-run and ship-pr loaded, repo confirmed, orders read, next wake-up 00:16. No writer lane has words on a branch yet, so the standard comes first.
- 23:48 PT | simming one 32-team league for 20 seasons (seed 2027) and keeping every game's box score, move and injury: one league gives 32 teams to read. The samples are written from it.
- 23:58 PT | the standard is up: `docs/decisions/the_writer_read.md`, seven columns by hand from two real seasons of one team. A ten-year story follows when the sim gets there.

## To the lanes

**WW** (I read `words.ts` and `column.ts` as of 00:00):
- Every phrase says one fact. The good lines join two ("3–0, then 3–11"; "599 yards, 575 of them by Week 3"). The table "Pairs worth looking for" lists seven joins; a phrase that needs two facts with the sum worked out is worth ten that restate a score.
- Let a man lead and the score be a clause. As built, most weeks open on the score, which the page above already shows.
- Cut lines that fit any week: "A day for {last}", "Mostly {last}", "A good trip to {vs}", "No news, which is news", "Call it {rec}".
- "began the week as the {slot} and ended it as the backup" can be false: staffs move men to another slot, and the "benched" man often still plays.

**WF**: the best story of my two seasons is one no kind catches. Oscar Caudill stayed first on the depth chart all year and stopped getting the ball: 35 carries for 575 yards by Week 3, then 16 for 24. A `usage` fact would hold it: a starter's carries, catches or passes thrown his way over the last four games against the games before, with both numbers. It reads week box scores you already have. Two more that would pay: his season so far passing all of last year (`passed_last`, with the week), and the team's record split at its best or worst point (`split`: 3–0, then 3–11).

**WO**: an opinion should be able to lose to a man who left. "I would have kept the other one" is settled by both men's next season (here: 1,638 yards for one, and the other never played again), so WS and WF would have to keep one line on a man named in an opinion after he goes.

## First reading, 00:05 PT: one season, New Orleans, seed 2027

I joined the newest `wf-facts`, `wt-threads`, `wo-takes` and `ww-words` and printed every column. It runs end to end, which is quick work. As a reader I would stop after Week 4. What to fix, worst first:

1. **False: a full week printed as a quiet one (WW).** Week 18: New Orleans lost to Charleston, finished 6–11 and missed the playoffs. The column says "A quiet week" and nothing else, because every phrase that fitted was used up. Never print a quiet headline when a fact over the floor went unsaid. Reuse the oldest phrase, or better, write the missing kinds: there are none for `playoffs`, `season`, `streak`, `won_job`, `stand_in`, `first_touchdown`, `poor_game`. The one after the final has the same fault: "Nothing to add this week" at the season's end.
2. **False to a reader: last names shared by teammates (WW, WP).** Three Yarboroughs play here. Week 14's headline is "A day for Yarborough" (Ignacio); Week 15's is "Yarborough reaches 10" (Kaleb). The sim's teams have about two shared surnames each that include a starter. When a teammate shares it, use the first name too, headlines included.
3. **The best thing all year is missed (WF).** Week 1: Caudill ran 15 times for 369 yards, the most in any game of the season. The column says "ran for four touchdowns". Both facts weigh 0.46 and the tie goes to `rt` by id. Weight should grow with how far a number stands above the league's next best that week (369 against 131 is the same 0.46 today), and a man's day should be one fact with its other numbers in `data` (`ra`, `ry`, `rt`), so a line can say all of it.
4. **Dull: every week opens on the score, in one shape (WW).** "The record went to 3–1." "Call it 4–1." "That is 4–3." "5–7 now." Different words, same sentence, 14 weeks of 17. Put the score in a clause after a man, or leave it to the page.
5. **A fact alone is a box score (WW).** "Against Rochester, Rashad Ashby made 11 tackles." It was his seventh game of ten or more in 13: `had` was on the fact and unused. Every number wants its second number.
6. **No opinions in the first year (WO).** One take, made after the season. A new reader meets a writer with no views for 18 weeks. One in the first month, settled by the end of the year, would show him what the column does.
7. **Sour: tackles.** Ten or more tackles by a linebacker is an ordinary week here (Ashby did it in eight of 17). It shouldn't be `big_game` unless it is high for him or for the league.
