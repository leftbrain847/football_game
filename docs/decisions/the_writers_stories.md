# The writer's stories over years

J, 2026-12-29: "Less accounts, more depth, and stories followed over years. I care less about the players you cut and more about the ones you kept/ signed." Built by lane WT in `src/league/writer/threads.ts`; every number is in `DEFAULT_STORY_CONFIG`.

- **One thread a man, for as long as he is on the team.** Not one a subject: a sixth-round pick who waits, starts, is hurt and comes back is one story with four turns, so the reader follows him and not a list of topics. If he leaves and returns, the same thread goes on.
- **It opens late and starts early.** Nothing opens on a first start or one good day. At a season's end the facts either make a story or they don't; when they do, the thread takes in what was noted since he came, so its first beat is how he came.
- **Each turn is a question with an answer.** Can he keep the job. Was it right to keep him. Will he be back, and is he the same. The answer is counted from the seasons that follow (`ANSWERS`). `never` is an answer: he left before anyone knew.
- **What opens one:** a late pick or undrafted man who wins a job; anyone who waited years for one; a first-round pick who still hasn't after three seasons; a starter kept past the age most teams let go, or for big money, and a big signing; a starter back from a long injury; many starting seasons in a row; a man's last years; a line that stays together. Nobody is followed for being cut; leaving is only ever an end.
- **Years without a start count too.** They leave no fact of their own, so a man's empty seasons are noted when the year ends: that is what makes a wait a wait. A followed man with two in a row, on no spring roster and with no word of him leaving, `faded`.
- **Few.** Two men a year at most, six live at once, the strongest first; most years fewer have a case. A line is one only after five seasons side by side. One who finds no room can open a later year and still starts at the beginning.
- **Mostly silent.** `StoryBook.table` is what to speak of this week, two at most and usually none: an end, a new story, an answer, a turn, then a small beat if he hasn't been mentioned for a month. An open question left alone for ten weeks is asked once more, and then not again until something happens.
- **Down as well as up.** A followed man who loses the job isn't dropped: the question becomes whether he gets it back. Losing a job never starts a story.
- **Better days, not every day.** A story keeps a game only when it is his best so far, and a career mark only at twice the last one.
- **What the numbers can carry.** "Is he the same" and "was the deal right" look at yards a game against before (three quarters or more), and otherwise only at whether he held the job. Sacks and interceptions swing too much on luck.
- **Never a feeling.** Men on a line "started side by side for four years". Nothing says they are friends.
- **The same book either way.** A week at a time, ten seasons at once, or facts in another order: the same stories (tested). `factsNeeded` names every fact the book still stands on, so storage can drop the rest.
