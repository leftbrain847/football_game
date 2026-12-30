# The writer's stories over years

J, 2026-12-29: "Less accounts, more depth, and stories followed over years. I care less about the players you cut and more about the ones you kept/ signed." Built by lane WT in `src/league/writer/threads.ts`; every number is in `DEFAULT_STORY_CONFIG`.

- **One thread a man, for as long as he is on the team.** Not one a subject: a sixth-round pick who waits, starts, is hurt and comes back is one story with four turns, so the reader follows him and not a list of topics. If he leaves and returns, the same thread goes on.
- **It opens late and starts early.** Nothing opens on a first start or one good day. At a season's end the facts either make a story or they don't; when they do, the thread takes in what was noted since he came, so its first beat is how he came.
- **Each turn is a question with an answer.** Can he keep the job. Was it right to keep him. Will he be back, and is he the same. The answer is counted from the seasons that follow (`ANSWERS`). `never` is an answer: he left before anyone knew.
- **What opens one:** a late pick or undrafted man who wins a job; anyone who waited years for one; a first-round pick who still hasn't after three seasons; a starter kept past the age most teams let go, or for big money, and a big signing; a starter back from a long injury; many starting seasons in a row; a man's last years; a line that stays together. Nobody is followed for being cut; leaving is only ever an end.
- **Late, too.** A man whose best year is far past every one before it, among the league's best, after at least two that weren't: can he do it again. Stronger for an early pick or a man on real money.
- **The team has a story.** Three years without the playoffs, told until the year they are back; four years in them, told until the one they miss. These don't use up a man's place.
- **Years without a start count too:** that is what makes a wait a wait, for a man here since the league began as well. A year with no season line means he is not on the team: his story ends as `faded`, on the last there is of him.
- **After he leaves,** the first year elsewhere is told once. Then he is let go.
- **Few.** Two men a year at most, six live at once, the strongest first; most years fewer have a case. A line is one only after five seasons side by side. One who finds no room can open a later year and still starts at the beginning.
- **Mostly silent.** `StoryBook.table` is what to speak of this week, two at most and usually none: an end, a new story, an answer, a turn, then a small beat if he hasn't been mentioned for a month. An open question left alone for ten weeks is asked once more, only in a week he did something, and then not again until there is news.
- **Down as well as up.** A followed man who loses the job isn't dropped: the question becomes whether he gets it back. Losing a job never starts a story.
- **Better days, not every day.** A story keeps a game only when it is his best so far, and a career mark only at twice the last one, one a season.
- **What the numbers can carry.** "Is he the same" and "was the deal right" look at yards a game against before (three quarters or more), and otherwise only at whether he held the job. Sacks and interceptions swing too much on luck.
- **Hurt is not benched.** In a year a man missed time hurt, he had the job if he started the games he could play.
- **"Not really" is an answer.** A man kept on a new deal who holds the job and does well short of what earned it: neither right nor wrong. A quarterback also has to be in the better half of the league for at least half of it.
- **A title answers for the money.** A man paid on a new deal who starts for a champion was worth it, that day.
- **Simply good counts.** One of the league's twelve best in three of his last four years is a story with no hardship in it.
- **Never a feeling.** Men on a line "started side by side for four years". Nothing says they are friends.
- **The same book either way.** A week at a time, ten seasons at once, or facts in another order: the same stories (tested). `factsNeeded` names every fact the book still stands on, so storage can drop the rest.
