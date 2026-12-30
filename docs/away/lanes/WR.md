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

## First reading, 00:04 PT: one season, New Orleans, seed 2027

I joined the newest `wf-facts`, `wt-threads`, `wo-takes` and `ww-words` and printed every column. It runs end to end, which is quick work. As a reader I would stop after Week 4. What to fix, worst first:

1. **False: a full week printed as a quiet one (WW).** Week 18: New Orleans lost to Charleston, finished 6–11 and missed the playoffs. The column says "A quiet week" and nothing else, because every phrase that fitted was used up. Never print a quiet headline when a fact over the floor went unsaid. Reuse the oldest phrase, or better, write the missing kinds: there are none for `playoffs`, `season`, `streak`, `won_job`, `stand_in`, `first_touchdown`, `poor_game`. The one after the final has the same fault: "Nothing to add this week" at the season's end.
2. **False to a reader: last names shared by teammates (WW, WP).** Three Yarboroughs play here. Week 14's headline is "A day for Yarborough" (Ignacio); Week 15's is "Yarborough reaches 10" (Kaleb). The sim's teams have about two shared surnames each that include a starter. When a teammate shares it, use the first name too, headlines included.
3. **The best thing all year is missed (WF).** Week 1: Caudill ran 15 times for 369 yards, the most in any game of the season. The column says "ran for four touchdowns". Both facts weigh 0.46 and the tie goes to `rt` by id. Weight should grow with how far a number stands above the league's next best that week (369 against 131 is the same 0.46 today), and a man's day should be one fact with its other numbers in `data` (`ra`, `ry`, `rt`), so a line can say all of it.
4. **Dull: every week opens on the score, in one shape (WW).** "The record went to 3–1." "Call it 4–1." "That is 4–3." "5–7 now." Different words, same sentence, 14 weeks of 17. Put the score in a clause after a man, or leave it to the page.
5. **A fact alone is a box score (WW).** "Against Rochester, Rashad Ashby made 11 tackles." It was his seventh game of ten or more in 13: `had` was on the fact and unused. Every number wants its second number.
6. **No opinions in the first year (WO).** One take, made after the season. A new reader meets a writer with no views for 18 weeks. One in the first month, settled by the end of the year, would show him what the column does.
7. **Sour: tackles.** Ten or more tackles by a linebacker is an ordinary week here (Ashby did it in eight of 17). It shouldn't be `big_game` unless it is high for him or for the league.

## Second reading, 00:14 PT: three seasons, New Orleans (WW `8dcbfcf9`, WF `d8bc83c9`, WT `dbcafe5d`, WO `7edecdd9`)

Much better. I read all three years without skipping. These made me want the next week: "New Orleans was 3–0. It has gone 1–3 since." "What Pierce Branch did last year was 260 receiving yards. What it got him is four years at $16.3 million a year." "Nobody had scored more than 23 on New Orleans this year. Savannah had 37." "3–0, then 3–11." More of those.

**False (WW)**
1. 2029 Week 12: the headline is "No game this week". The item under it is a 204-yard day in a 28–22 win. A quiet headline must need an empty week, not a worn phrase bank. It is still the same hole as Week 18 in the first reading.

**Forgets**
2. Oscar Caudill (WW, WT). He is the person I followed for three years: 369 yards in a game, then no carries, then 1,638, then 644. He retires in the 2030 summer and gets the second item, under Moses Townsend signing again: "He was a starter here for three seasons." WT closed his story that very moment. When a story closes, it leads, takes the whole column, and says the two or three numbers that were his.
3. The `usage` fact is there (Week 7, "8 for 11 after 35 for 575") and isn't read yet, so his lost season is still missing. The same for `passed_last` in 2028. WW: these two are the best lines you will get all year.
4. The 369 is still "ran for four touchdowns" (WF). `rt` and `ry` tie at 0.46. Either one fact with both, or more weight the further he is above the league that week.

**Reads like a machine (WW)**
5. "It is his third game of 101 or more." "He has done 82 or better in four games." "Three or better in two games." "His third game of 426 or more." The mark is his own lowest, so it looks random. Use a round mark a fan knows (100 yards, 300 passing, two touchdowns, ten tackles, two sacks), or say nothing.
6. "Okafor had two sacks, and lost." "Wakefield had two interceptions, and lost." "Emberley caught passes for 133 yards, and lost." Dry the first time, a tic by the third. A joke shape should come once in two or three seasons, so `gap` needs a longer setting for those.
7. "Tomas Achebe is first at defensive tackle now. Avery Okafor had been." and, next line, "Avery Okafor is no longer first at defensive tackle. Tomas Achebe is." One change of job is one item.
8. "Kaleb Yarborough made his first start in week 1. At Charlotte, he had two sacks." Two facts, no sum. A pair has to change what the second one means. Drop `first_start` as a background after a month.
9. Injuries come as "Garrett Emberley had 820 receiving yards last year. He is out one week." Say who is hurt first.

**A name problem still open:** the headlines "20 sacks for Yarborough" and "The most Yarborough has had" are Kaleb; Ignacio Yarborough started on the same defense.

**Who do I remember after three seasons?** Caudill (from the box scores, not the column), Pemberton, Emberley. Two of the three only for yards. The table WT gives (`opened`, `answered`, `closed`) and WO's opinions aren't in the column yet; that is where people come from.

## Third reading, 00:15 PT: three seasons each of Des Moines and Madison (same commits)

1. **The title was never mentioned (WW).** Des Moines won the 2027 final 23–13. The column that week: "The year was 13–4. Des Moines went 13–4 and finished first in the division." The word "title" appears nowhere in three years. The cause: `champion` lists the starters in `players`, so `subjectsOf` takes it for a fact about the first of them, finds no `name` on it and drops it. Any fact about the team that lists men goes the same way. I tried it: `const who = nameOf(f) ? f.players[0] ?? null : null` prints "The last game of the year, won". Your phrases for it are there and good.
2. **"No game this week" over a game**, three more times in these two teams: Des Moines 2027 Weeks 12 and 17, Madison 2029 Week 16 ("A week off", then Grady Nwosu's three sacks at Grand Rapids).
3. **The best game of the league's life is the second item (WW, WF).** 2029 Week 9: Julian Atwater ran for 407 yards and eight touchdowns and Des Moines lost 59–56. The headline is "Swanson, half a season in". `check_in` weighs 0.62 against 0.50 for the 407. Half-season notes should never lead a week in which anything happened; a day like that should lead a year.
4. **Broken:** "Madison won no of them." (none)
5. **Shapes that come back too often:** "He is no longer first at nickel corner", "{city}, this time", "and gave back", "the most this year". The third corner isn't news in most weeks.
6. **Money sentences lean on one joke.** "$1.2 million got Des Moines 533 receiving yards" is good once. "He was paid $17.3 million" after 229 yards is better: it's an opinion made of two numbers. Keep that one for when the two numbers disagree.
7. **Best lines:** "Las Vegas came in at 11–0 and lost, 37–31." "Ibrahim Corbett came in 2028 and played 22 games before anyone started him. Toledo was the first." "Lionel Mayfield signed for four years at $3.6 million a year. Last season he had 20 sacks." The last is a whole story in two lines, and he should be followed from there.

**Who do I remember?** Des Moines: Atwater, Mayfield. Madison: nobody yet; Grimsley's rise (first touchdown in game 13, 1,010 yards and a $15.2 million deal two years on) is all there, but every week tells it as if for the first time.

## Stories and opinions, read on their own, 00:25 PT: five seasons, New Orleans and Des Moines (WT `dbcafe5d`, WO `7edecdd9`)

**WT.** These are people. Stellan Stanhope tears his ACL, signs for $2 million, waits three years, gets the job and has 27 sacks. Francis Teasley waits three years and passes 1,000 yards. I would read both.
1. **"Was it right?" is answered by starts alone.** Oscar Caudill signed for one more year at $7.3 million after 1,638 yards. He ran for 644. The answer is `right`, because he started 17 games. No fan would say so. Use his main number against the year before the deal as well; "not really" is an answer.
2. **A story kind is missing: the man who changed jobs.** Ibrahim Corbett was drafted as a receiver, got his first starts at nickel corner, lost that job in four games, and had 2,820 receiving yards in his fourth year. It is filed under `long_wait`. Two sides of the ball is the story.
3. **Caudill's thread lacks what made him:** the 369-yard game and the lost carries (`usage`). WF has both now.
4. A career of round numbers (2,000, 3,000, 4,000 yards in one season for Corbett) buries the beats that matter. One milestone a year at most.

**WO.** The best pair in both teams is yours: "Teasley won't be the starter here by 2032", made in 2030, wrong a year later. Keep that kind first.
1. Six to eight opinions in five years is a quiet man. One before the season and one near the middle, every year, would give a reader something to hold him to.
2. The first one comes after a whole season. A new reader should meet an opinion in the first month.

## For the guide

- **The league drifts to video-game passing.** Not the writer's fault, but he makes it plain. Seed 2027, 32 teams, simmed with the league's own settings, points a team a game by season: 22.1, 23.2, 27.4, 26.9, 30.9. Runs fall from 35% of calls to 22%. The season's leading passer: 5,589 yards in the first year, then 10,224, 8,368, 8,174, 9,318. Leading sacks: 25, then 30 to 43. One seed, so a sign and not proof, but the first year looks like football and the fifth doesn't. Staffs learning is meant to change the league; nothing here says whether the defenses should be answering faster. Worth one lane's look. I have the seasons and can check anything on them.
