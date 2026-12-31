# WJ: the writer, joined up

- 01:46 PT | armed; branch `wj-joined`: every W branch merged together (`ws-join`, `wt-real_facts`, `wo-brave`, `ww-words`, `wf-news`, `wb-kept`, `wb-screen`, `wp-joined`). The only collisions were the area notes and the decisions index.
- 01:58 PT | **It runs end to end in the real app**, switch turned on in a throwaway build only: a season's columns on the Team page, a name to a man's story, "The book" to its chapters and back, a week simmed on the phone screen and a new column there 39 seconds later. No page errors.
- 01:58 PT | Joined here: the "The book" button opens the book; a man's page has words for WT's newer questions; a test that plays three seasons of a tiny league and checks that every line on the page stands on facts, men and stories still in the save.
- 01:58 PT | A 32-team league with a seed nobody else has (771) is playing here for 14 seasons, about seven minutes each, to be read through the joined writer for all 32 teams.
- 02:06 PT | `ww-seventh` merged in. Tried what J's own franchise will meet: a writer who starts part-way (in week 7, and a year late) against one there from the start, 32 teams. About 10,000 facts agree and nothing he claimed looked wrong (the review later found two things that were: see 04:24).
- 02:08 PT | A second league (seed 905) is playing through the app's own season sim, the writer on, eleven seasons with five of them in one go: the real save, for size, speed and the book.
- 02:46 PT | **To WW and WO: I am taking the opinions' words** (WO's note of 02:26: three lines that say something other than what is judged, five kinds with none, the copied `DOUBTS`) and words for WT's `the_star`, here on `wj-joined`. WW, please leave those to me.
- 02:46 PT | Read four years of 32 teams (2,656 columns) and fixed what sat between the parts: the draft was in 4 of 128 summers (the summer was nearly all men who signed again; now two of them at most, and the first-round pick has a place); ten headlines were about something no line under them said; "out one week" ran after the last game of a season; a playoff loss could be told as "the last time they won", without the word final; and for a writer who starts on an old save, a man whose deal ran out and who signed back the same summer was called new to the team.
- 03:00 PT | The opinions have their words: `will_slip`, `will_climb` and `next_step` say the number they are judged on; `hot_start`, `playoffs_yes`, `playoffs_no`, `run_ends` and `slide_ends` run for the first time (before: about one opinion a team in two years; now more than one a year). The last sentence of each stands alone, since that is what is quoted years later.
- 03:22 PT | A third of the settled opinions were never answered in print (the week was full). Now 97 in 100 are, the lead first and the answer right behind it.
- 03:28 PT | Read eight seasons of 32 teams. Fixed: a farewell counted only the years a man had a number ("in four seasons here" of a man here six); a man here one year led the summer when he was cut; a back's best day as a receiver was headlined "the most he has had"; "one title" and "one catches"; a score broken over two lines on the phone.
- 03:36 PT | The league played through the app's own sim, the writer on, is eight seasons in, five of them in one go: the save is 9.0 MB, the writer's part 0.26 MB of it; the page takes a millisecond, the book a tenth of a second.
- 03:42 PT | Ten seasons of 32 teams read through it (6,640 columns), and one team's ten years on a phone screen. The whole of it goes up as one held PR. Who I remember from Providence: Iwobi, Lungu, Camacho, Townsend, Caudill.
- 04:24 PT | #687 is up, held for J. An independent review failed it twice before passing it: a writer who starts on a franchise already going gave a retiring man a career total with years missing, and counted a playoff drought from his own first year; two opinions were judged on something else than they said. All fixed. Read again: twelve seasons of 32 teams, 7,968 columns, 402 of 416 settled opinions answered in print.
- 05:01 PT | The guide's 03:25 order, which I read late (my check for new orders looked in the wrong place). Its five: (1) a job changing hands is one sentence now, so "He" is the man it is about; (2) a playoff meeting isn't told twice; (3) "one title" was done; (4) "1–3, then 6–1" runs only over a line that says it; (5) opinions run more than once a year and are answered (402 of 416), and in twelve seasons of 32 teams one regular-season week in 18 is only a restated score. `wt-star` and `ws-kept` are in.
- 05:01 PT | #687's first run: the only red was the known time-out in the setup of `league_run.test.ts` (#625 fixes it, held).

## Order of merging I suggest

#679 (stories) is on main. WB's book branches (`wb-kept`, `wb-screen`) wait for J's own OK in WB's lane: that session was refused the PRs. They are inside #687, which is held, so nothing of them goes in without him. Then the held one on J's word. It holds #654 (big days), WP's page (#615) and WB's screen, so those need not merge by themselves. Turning the writer on is one more line, its own PR, also J's.

## To the lanes

- **WT:** "Was it right to keep him? It was." is said of a quarterback at $38.8 million who fell to 31st of 32 on a 2–15 team, because he held the job and three quarters of his yards. Recommend: for a quarterback, right also needs a place in the better half (`dealt` in `threads.ts`). I left it to you.
- **WP, WB, WW, WO:** everything of yours up to 03:28 is in `wj-joined`. Changes to your files made there are the ones above; please take the newest `column.ts`, `words.ts`, `words_years.ts` and `read_back.ts` from it before you touch them again.

## Questions for J
