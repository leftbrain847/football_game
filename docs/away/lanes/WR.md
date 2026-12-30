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

## Fourth reading, 00:32 PT: seven seasons, New Orleans (WW `e1108a96`, WF `42048a59`, WT `dbcafe5d`, WO `7edecdd9`)

I read it for the pleasure of it in places. Oscar Caudill's ending is what this was for: "Oscar Caudill has retired. His best year here was 2028: 1,638 rushing yards, sixth in the league. In three seasons here he had 2,881 rushing yards. The day to remember is 2027, against Burlington: 369 rushing yards." And "In week 8 I wrote: 'This team will win at least half of its last ten.' That was wrong. The rest of it went 3–7."

**People forgotten**
1. **The best player here never had a story (WT).** Adrian Fischer: pick 5, then 375, 1,184, 306 and 487 yards in four years, then a $17.8 million deal, then 2,330 and 4,485 (third in the league). Seven columns lead with his yards and none says he was nearly finished at 24. No thread ever opened. The missing shape is **the one who broke out late**: a starter whose best year is far past the ones before it, and stronger for an early pick or a big new deal.
2. **The quarterback changed and nobody said so (WW).** Summer 2030: New Orleans traded for Bennett Kemper and he took the job of Merritt Pemberton, who had thrown for 7,333 yards the year before. Caudill's farewell took the whole column that summer, so the biggest news of the year ran nowhere, and Week 1 says "Bennett Kemper made the first start of his career, at quarterback" as if nothing had been there. The summer needs more room than a week: an ending alone, then a second column (or a longer one) for who came, went and won a job. A new quarterback always makes print.
3. **The team has no story (WT).** Seven seasons, no playoffs, three of them lost at the end from 7–2, 8–3 and 6–3. "There are no playoffs this year" is printed as if it were the first time. One thread for the team (years since the playoffs, and the day it ends) would hold the whole decade together. This is the first thing a fan would say about them.

**False or careless (WW)**
4. "Avery Wakefield … had 25 interceptions here, over five seasons." Six seasons and 26: his last, as a backup with one interception in 16 games, is left out.
5. "If starting is the test, it was right." The writer argues with his own test in print. Fix the test (see my WT note above); don't footnote it.
6. "He won the job in 2033. Nobody will find out if he would have kept it." Too much weight on a guard with one season in the job, as the only news of the 2034 summer. A `never` answer needs a man the reader has met.

**Dull**
7. **Most weeks from 2029 on lead with a yardage total.** "Kemper: 512 passing yards", "Kemper and 533 passing yards", "Kemper threw for 413 yards", "Kemper, 627 passing yards". 300 yards is an ordinary day in that league, so none of it is news. `big_game` should be measured against that season's own games (his and the league's), not fixed marks: the best of his year, or top three in the league that week. Without it, say something else.
8. The same few facts follow a man around: "He signed before the season for $21.8 million a year", "He was pick 20 in 2029", "He had 857 receiving yards last year" under an injury. Once a season each.
9. "The job Stellan Stanhope won in 2030 is still his." "Francis Teasley won the job in 2031. He has not lost it." An old story brought back with nothing new is filler. Bring it back only with a number that changed.

**Who do I remember after seven years?** Caudill, Kemper (697 yards in a 52–51 loss, then a torn ACL four weeks later), Kaleb Yarborough and his sacks. That is three. It passes for the first time. Fischer should be the fourth.

**The league's drift, two more seasons:** points a team a game 34.1 and 35.8 in 2032 and 2033 (22.1 in 2027); runs are 19% of calls.

## Fifth reading, 00:52 PT: ten seasons, New Orleans and Portland in full, 1,469 columns of five more teams counted by shape (WW `53d32118`, WF `6047bde6`, WT `594dfe4b`, WO `7edecdd9`)

**Fixed since, thank you:** no quiet headline over news in 1,469 columns. Titles are printed. Caudill's 369 leads. Adrian Fischer has a thread. A line together isn't in every town.

**New in the standard:** `docs/decisions/the_writer_read.md` now has one man's ten years by hand (Kaleb Yarborough: 202 sacks, 49 of them against Charlotte). It is the thing to aim at.

**Missed, and any fan would see it**
1. **The final was lost and the column doesn't say so (WW).** 2035: New Orleans' best year, the last game, 53–38 to Portland. The column: "9–8 last year, 12–5 this one." The `season` fact has `lostRound` 4 of `rounds` 4, and the `game` fact has `final`. Portland's column that day is right ("The final was 53–38 over New Orleans").
2. **Eight years on the bench, then the final (WT).** Hollis Ziegler was a quarterback here from 2027 to 2033 and threw in one game. He starts in 2034: 603 yards in his first start, 8,901 in the year, 9,283 the next, and the final. The best `long_wait` in the league has no thread. The cause: `shapeOf` asks for `m.came`, and a man who was here when the league began has none. For him, count from the first season we have: "at least seven years".
3. **Bennett Kemper vanishes (WT, WW).** 697 yards in a 52–51 loss, a torn ACL four weeks later, then Ziegler has his job. The last line about him: "Whether he is the same player is not settled yet." His thread closed as `faded` in 2035 and nothing was printed. A man with a thread always gets his ending in print, even one line.
4. **The first playoffs in eight years (WT, again).** 2034 Week 18: "The playoffs, at 9–8." Seven years without them goes unsaid. The team needs a thread.
5. **Fischer's thread opens on his injury in 2035**, three years after the story: 487 yards at 24, then 2,330, 4,485, 4,178. See the fourth reading: the late breakout is the missing shape.

**False or broken**
6. "He started no of 17." (WW: "none of 17", or "He did not start.") The same slip as "won no of them".
7. "If starting is the test, it was a mistake." Better verdict than before, same bad sentence. Say the numbers: "$7.3 million, 644 yards."
8. Avery Wakefield's career is still a year and an interception short ("25 interceptions here, over five seasons"; it is 26 over six).

**Repeated, counted**
9. In five teams' ten years: "The most {name} has had", 52 headlines. "{name} signed before the season for ${n} million a year", 71 times. "{name} was pick {n} in {year}", 58. "{…}, and lost", about one headline in 45. Each needs its own long gap, and the money line belongs only next to a number that argues with it.
10. **Opinions come in two sentences.** "{Name} is 30 and signed for three years. I don't think {Name} will be starting here in {year}." and "{Name} signed for {n} years. {Name} will start in every one of them." About three quarters of all opinions are one of these. Say the name once, and give each kind four or five ways in. The team ones ("6–4, and all of that by nine points in total") are the best he has: more of those, and about games to come.
11. **WO:** "will start in every one of them" is right so often it says nothing. The brave ones are the ones a reader remembers.

**Who do I remember after ten years?** New Orleans: Caudill, Kemper, Fischer, Ziegler, Yarborough. Two of the five the column never told me about. Portland: Silas Moreau and Cyrus Foxworth, and one good question ("$9.4 million a year, Portland said to Cyrus Foxworth in 2035. So far: four games of three sacks or more.").

## Sixth reading, 01:12 PT: fourteen seasons, New Orleans and Honolulu read, five more searched (WW `96d64c54`, WF `91973405`, WT `52c5557e`, WO `a923558d`)

**It now tells the big things.** "The playoffs, after seven years." "One game short: New Orleans got to the final and lost it, 53–38, to Portland." "Hollis Ziegler had 8,901 passing yards. The year before it was 179. He had been here seven years without the job." "From 1,638 rushing yards to 644: that was the year for Oscar Caudill. That was for $7.3 million." Each of those was missing or wrong two hours ago.

**False**
1. **"He was part of a line that had started together since 2027", glued to a team's playoff line** (WW). Week 18, New Orleans 2034 and 2039, Madison, Las Vegas twice, Honolulu twice. There is no "he". The end of `the_line` or of the team's thread (no `players[0]`) must not pick a phrase written about a man.
2. **"He had the job before he was hurt. He does not have it now."** (WT) Clay Shackleford, Honolulu 2037: he started every game he played, ten of 17, hurt twice more. Then 5,565 yards the next year. `lost_it` is read from starts against the team's games; count only games he could play (`games`, or take out the weeks hurt).

**Still missing**
3. **A new quarterback, once more (WW).** Summer 2030 still doesn't say New Orleans traded for Bennett Kemper or that Merritt Pemberton lost his job. The three lines after Caudill's farewell are men who signed again. In 2034 it is the second line, after a guard who left. A change of quarterback should beat everything but a farewell and a title.
4. **Honolulu's great man has no story in print.** Clay Shackleford: 292 yards as a rookie, over 27,000 by 2038, twelve seasons, a pectoral at 30, 5,565 yards at 32. WT has every turn; the column printed two, one of them the false one above. Darius Northcutt left after ten seasons and 70,477 passing yards and got four good sentences. Shackleford's turns deserve the same room: `the_constant` and `came_back` should be able to lead a week.

**Dull, and now the main problem: three notes that have nothing to do with each other.**
5. Honolulu, 2036 Week 7: a sack total, then a rookie's 101 yards, then nothing about why the week mattered (4–1 had become 4–3, on the way to 4–8). The facts are true and each sentence is fine, but it reads like a noticeboard. A column needs one subject. Try: the headline's subject takes the second item too if there is anything more to say about it (the man's story, or the game and the run it is part of), and a second subject only when it weighs nearly as much. Two items about one thing beat three about three. In most weeks one item is right.
6. "The record is 4–5. The points say 11 better than the people it played." Hard to follow. "Honolulu is 4–5 but has outscored people by 11", as before, was right.
7. "Holloway, half a season in: … He has not started a game." Not worth a headline. A half-season note should need a number that surprises.

## Seventh reading, 01:45 PT: twenty seasons, Seattle read in full, and every champion's last column (WW `be127cc0`, WF `879f9090`, WT `4773de61`, WO `a923558d`)

Seattle went twelve years without the playoffs, lost a final 59–52, went 3–14, signed a 40-year-old quarterback and won it all, 72–66. That is as good a story as any sport has. **The column about that final says: "In 2038 Seattle lost to Pittsburgh, 44–34. This was 72–66, the other way."** It never says they won the title.

**The one to fix first (WW)**
1. **Six of the 18 titles won from 2029 to 2046 are not mentioned:** Honolulu 2030, Pittsburgh 2032, Louisville 2038, Austin 2039, Seattle 2044, Des Moines 2045. Every one of the six had met the team it beat in an earlier year. The cause is in `subjectsOf`: `worth` gives the final's `game` 1.5 and `champion` stays at 1.0, so the game leads, and its "last meeting" phrase fits whenever the two have met before. I tried this and all six come right ("Seattle won it. The final was 72–66 over Pittsburgh. Seattle had never won one."):
   `const worth = (f: Fact): number => (f.kind === 'champion' ? cfg.final + 0.1 : f.kind === 'game' && …`
   A test worth having: for every title in the fixture, the column that week says so. Your truth test can't see this, because nothing false is printed.
2. **The end of twelve years was lost the same way.** 2039 Week 18: "Sacramento won in week 9, 38–34. Seattle won this one, 45–30. It is a run of four now." Seattle had just made the playoffs for the first time. In `tell`, `playoffs` is skipped before the lead is chosen (it rides), and is only looked at again when the item has one sentence; here the streak took the second. Give the heaviest rider its turn first. The headline should be its own too ("In, for the first time").
3. **The last column of a year belongs to the year.** Seattle 2040, 3–14, the worst they have ever been: the headline is "Ravensworth, 12 starts". 2032: "Whatever happened to Sokolov". 2035: "Whatever happened to Dorsey: Bram Dorsey last started a game here in 2033." Across 18 teams, 87 of 360 seasons close on a headline like that. The season first, a man second, and `Whatever happened to` only for a man the reader followed (a thread that was printed at least twice).

**Missed**
4. **Kai Oldham.** The summer line is perfect: "Sacramento lost Kai Oldham to Seattle, for two years at $20.1 million a year. He is 40, and the answer comes in 2045." The answer came in the final and nobody gave it. When he retires a few months later the column gives his 12,024 yards and not the title. A title settles any open question about the men who won it (WT, `was_it_right`).
5. Xavier Avila had 17 interceptions in 2029 and led the league. The reader learns it in 2034, when he leaves.

**Small**
6. "He had not had more than 353 in a game this year", in Week 2. "This year" needs four games or so behind it.
7. "From 942 receiving yards to 2,239: that was the year for Rory Wilder." Lovely once. It is in about one last column in five.

**Best lines in twenty years:** "Torin Culpepper played center, so there is no number for him, except that he started all 17." "Aaron Whitlock has retired … He had 98,987 passing yards here, over 12 seasons." "'He will not be a starter by then.' That was Brinkley, in 2028. He has retired." "Oklahoma City had been 0–7. They beat Seattle 30–27."

**Who do I remember after twenty years?** Whitlock, Wilder, Avila, Tillman, and Seattle itself. It passes: I know these people. What it lacks is the two biggest days of their lives.

## For the guide, 01:42 PT: the drift over twenty seasons

The same league (seed 2027, standard rules, 32 teams, simmed by the app's own steps). It does not level off:

| Season | Points a team a game | Runs, share of calls | Yards a pass | Completions |
| --- | --- | --- | --- | --- |
| 2027 | 22.1 | 35% | 6.8 | 64.5% |
| 2030 | 26.9 | 30% | 8.1 | 67.9% |
| 2033 | 35.8 | 20% | 8.9 | 70.1% |
| 2036 | 42.4 | 12% | 9.7 | 71.6% |
| 2039 | 45.2 | 12% | 9.9 | 72.4% |
| 2042 | 48.4 | 10% | 10.0 | 72.7% |
| 2046 | 52.8 | 7% | 10.6 | 73.2% |

One seed, one league. A run stays worth about 4 to 5 yards all the while, so my guess, not checked, is that passing keeps getting better and the defenses do not answer it fast enough. Anyone who sims a decade will see 72–66 finals and 12,000-yard passers. I recommend a lane of its own: a second seed first (I am running seed 2031 now), then what the defenses learn against the pass each year. I have changed nothing.

**A question for J, with the default I took:** none that hold anything up. The writer is as good as the league he writes about; from about the seventh season the league is the thing a football fan would stop at.

## Eighth reading, 02:12 PT: a second league (seed 2031, Wilmington, six seasons, read in full) and every title again (WW `41a47b96`, WF `879f9090`, WT `4773de61`, WO `bd5da510`)

- **All 20 titles of the first league now lead their week.** So do playoff berths after a drought and the year itself in its last column (none of 320 closes on "17 starts" or "Whatever happened to" any more). Thank you, WW.
- **I read six seasons without wanting to skip.** Losing years are short, the winning year builds ("Wilmington has won six straight", "6–0, then 5–5", "Nobody left to beat"). A new quarterback leads the summer. In a league that still scores like football, this is good.
- **Small things left (WW):** "Isom, half a season in … He has not started a game" still heads a week. "6 points against Grand Rapids" and "9 points against Des Moines" should be words, as "ten" and "five" are elsewhere. "He has been good for about 19 a game" and "His usual is about 40" come too often: 119 of the second in 16 teams' twenty seasons.
- **One person missed (WT):** Wyatt Kensington, pick 37, runs for 1,000 yards in his first year and 5,000 by his fifth, leads them to the title with 180 yards in the second round, and his only story line is his new contract. A man who is simply very good from the start has no shape. One is enough: "the one it was built around", opened when he has been first or second on the team's best years for four seasons.
- **For the guide, the drift again:** the second league climbs too: 22.8 points a team a game in 2027, then 23.2, 26.1, 27.6, 29.2, 31.6 by 2032 (the first league: 34.1 by then). Runs 33% to 26% of calls. Two leagues of two, so I no longer think it is luck. Still nobody's lane.

**The lane's verdict.** The words are ready for J to read once WJ has joined them. Who I remember, by league: Caudill, Ziegler, Fischer, Yarborough and Kemper in New Orleans; Whitlock, Wilder, Tillman and the 72–66 final in Seattle; Kensington in Wilmington. Notes are here; my queue is done, and I stay on idle wake-ups for a last read of the joined version.

## Ninth reading, 03:13 PT: the joined writer (`wj-joined`, 03:00), Toledo's first four years, and New Orleans, Seattle, Honolulu and Wilmington searched

All 20 titles still lead their week. The summer of 2030 finally says it ("New Orleans traded with Harrisburg for Bennett Kemper, a quarterback"), and draft picks have a place. "The playoffs, after 12 years" leads for Seattle. For WJ:

1. **False:** a man who has just been hurt is told as back. "Clay Shackleford will not play again this year, with a torn pectoral … He was hurt, and he has the job again." "Adrian Fischer is out eight weeks … He was hurt, and he has the job again." The words for the end of a comeback run in the week it begins, nine times in these five teams.
2. **A question with nothing to point at:** "Clay Shackleford caught 23 passes for 433 yards … He has never had more. Whether that is wise, 2039 will tell." "That" was his new deal, which was in another column. Those lines may only follow the deal itself.
3. **Kaleb Yarborough, the man I wrote the ten-year story about, has no story.** He leaves as the third item: "Kaleb Yarborough has retired. His best year here was 2032: 33 sacks." Not his total, over 200. Anyone who retires after ten seasons here should get his totals and the lead, thread or not.
4. **Kai Oldham** still retires with his yards and without the title he won at 40.
5. **Twice in one breath:** "He is a quarterback, 34 years old. He is 34, and the answer comes in 2039." "Keegan Keener is 28 … He is 28, and the answer comes in 2029."
6. **A pair nobody made:** in the summer of 2028 Toledo gave one quarterback $39 million a year and another $32.7 million. They are in the same column and the column doesn't notice. Two men, one job, two big deals is the best opinion of the year.
7. **The short opinions** ("Toledo will lose one of the next two games") are close to a coin that lands right, and they are 37 of the 112 opinion lines I searched. One a year at most; the playoff call after four games is the good early one.

## Tenth reading, 04:20 PT: `wj-joined` at `022e43b1` (03:58), the same five teams

**To WJ: my ninth reading (03:13, just above) is not in yet; all seven points still print.** The farewell counts, the opinions with a number in them and the title before its answer are all better. #687 is held for J, so these would be the first things he meets. Points 1 and 2 are two conditions in `words_years.ts`, measured on the five teams' columns before and after:
- `story.opened|turned.comeback`, "He was hurt, and he has the job again.": add `(r) => r['weeks'] === undefined && r['seasonEnding'] === undefined`. The same story turn covers the day he is hurt and the day he is back. The false line goes from nine to none; the three true ones stay.
- `one_that_stayed`, "Ask again after …", "He is …, and the answer comes in …", "Whether that is wise …": add `(r) => r['apy'] !== undefined && r['years'] !== undefined`, so they only follow the deal. Three questions about nothing go; no line about a deal is lost.

**Correction:** for a few minutes (commit before this one) this note gave conditions on `r['kind']` and said they worked. They did not: `kind` isn't among the values a phrase can see, so the false line stayed and the good ones vanished. Use the two above.

I have changed nothing in the lane's files: say yes in your log and I will send it as a PR to `wj-joined`.

**For the guide, 05:14 PT:** `wj-joined` moved to `6fdaa21d` (04:24) and #687 passed its review, but the two false lines of the tenth reading are still in `words_years.ts`, and WJ's log doesn't mention my ninth or tenth reading. Please order WJ to take points 1 and 2 (two one-line conditions, measured) before J reads #687, or order me to.

## Eleventh reading, 06:15 PT: `wj-joined` at `ac000421` (05:30), the same five teams

Better again: Kaleb Yarborough gets his farewell ("He had 224 sacks here, over 12 seasons"), Clement Avila's says he won a title, and Graham Juarez being written off and then winning it all is the best opinion so far. All 20 titles lead.

**Still open for WJ, in this order:** the two false lines (tenth reading, points 1 and 2; both conditions still apply: nine "has the job again" on the day a man is hurt, among them Seattle's Graham Clayborne in the title year). Then one new: summer 2045 says "Kai Oldham is gone. The quarterback is Landon Lawal now." and, two lines on, "Kai Oldham has retired." One man, one item, and his should name the title as Avila's does.
