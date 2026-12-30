# The writer's words

J, 2026-12-29: "Less accounts, more depth, and stories followed over years." The queue: a headline and two or three short items, 20 seconds to read, "dry, warm, exact", every claim counted. The code is `src/league/writer/`: `column.ts` chooses, `words.ts` and `words_years.ts` say, `pairs.ts` joins.

- **Two facts beat one.** `pairs.ts` holds a fact up against the ones before it: the score he did it in, what he is paid, last year's number, how the team went without him, the last time these two met, a season's two halves. A phrase that joins goes before one that doesn't.
- **Under the first item, one fact alone doesn't run** unless it is heavy (`ColumnConfig.single`): a second line has to put two things together, or it is a box score.
- **The man leads, the score is a clause.** The page over the column has the score. A plain score line runs only when it has the column to itself.
- **One man, one item**, however many facts he has. What weighs most leads; housekeeping (half-season notes, a job lost) weighs less; a day far past the round number for it weighs more (`ColumnConfig`).
- **A week has one subject.** In season a second one runs only when it weighs nearly as much (`ColumnConfig.near`); the summer and the look back at a year have room for more.
- **A story's end has the column to itself**, with his numbers here added up and his best day.
- **An opinion is flat and can be wrong.** Its last sentence is what is quoted when it is settled, word for word as it ran, of whom, then what the facts came to. One nobody read is never owned up to.
- **A verdict is a number.** Whether a deal was right is told by what it bought ("The deal was $7.3 million a year. So far it has bought 644 rushing yards."), never by naming the test.
- **An ordinary day isn't news.** After a few big days in a season, only his best of the year or one of the league's best that week keeps its weight. A new quarterback always makes print. The summer gets four items, a playoff game comes before any man in it.
- **No phrase twice in 12 columns**, and the ones a reader would remember not for 60. When every way of saying a thing is worn, it goes unsaid. How a man came, and what he is paid, are told about once in two seasons.
- **Nothing to say, nothing printed.** `writeColumn` gives null for a playoff or offseason week the team had no part in. A week off gets one line.
- **Two men with one last name** are called by both names.
- **Every line is read back.** `test/league/writer/read_back.ts` knows English shapes and the facts, not the phrases, and works each claim out again: who won, by what, how many, which year. A sentence it doesn't understand fails. A test changes every number in a run of columns by one and expects each change to be caught.

`Press` is what has to be kept between weeks: when each phrase and point was last used, who was named last, and the open opinions as they ran.
