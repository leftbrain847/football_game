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
