# Does what the drill teaches a back hold up in an inside run?

2027-01-02, lane RF. The question is from [learned_matchups.md](learned_matchups.md): put a drill-taught back into a real inside run and see if it carries over. Measured with `tools/learned/inside_run.ts`. Nothing in the game changed.

**Short answer: the basics carry over, the extra practice does not.** A back with 100 drill reps does as well behind a line as one with 20,000, and today's AI back is better than both.

**How:** the same back, ratings, body and situation in the drill and in the inside run off the core look (zone call). In the run everyone else is today's AI. 3rd down with 1, 4 and 10 to go, 100 snaps each, three seeds: 900 snaps a cell. In the drill he meets the 5,000-rep tackler of his own seed. Full assignment; EPA only says the same. Each cell: reached the line, EPA.

| Drill reps | In the drill | Only the lines | And linebackers | All 22 |
|---|---|---|---|---|
| 0 | 0%, −1.89 | 0%, −1.84 | 0%, −1.81 | 0%, −1.83 |
| 100 | 28%, −0.29 | 75%, 3.20 | 58%, 1.11 | 47%, 0.14 |
| 1,000 | 21%, −0.60 | 76%, 2.49 | 47%, 0.66 | 35%, −0.18 |
| 5,000 | 28%, −0.33 | 81%, 2.23 | 53%, 0.57 | 44%, 0.09 |
| 20,000 | 34%, −0.16 | 78%, 1.60 | 52%, 0.36 | 44%, 0.08 |
| Today's AI | | 85%, 4.59 | 74%, 3.09 | 58%, 0.83 |

Between seeds a cell moves by up to 10 points, 17 at 1,000 reps.

**Then he practiced in the run itself** (all 22, everyone else today's AI, same test):

| Snaps in the run | Started from 5,000 drill reps | Started empty |
|---|---|---|
| 0 | 44% | 0% |
| 500 | 43% | 42% |
| 1,000 | 46% | 44% |
| 2,000 | 46% | 48% |
| 5,000 | 45% | 49% |

- The drill is a head start worth about 500 snaps. After that the empty back has caught up.
- Neither reaches today's AI (58%) in 5,000 snaps.

**Is it that he sees only one tackler, and not the gap?** Tried from empty, 5,000 snaps, not kept in the code: with the gap also in view 50%; with the gap and the three next defenders 53% (55, 52, 53 by seed). Against 49% (53, 48, 45) that may be a small gain or may be luck. It does not close the distance to 58%.

## What it means

- For the demo: a back's dial changes little in a full run past 100 reps. That is the finding, not a broken dial.
- Not known: why today's AI is better. Two guesses were tested and neither is it:
  - **More practice:** 20,000 snaps in the run, from empty: 47% and 52% (seeds 1 and 2, 450 snaps a cell). No better than 5,000.
  - **Finer running angles** (six more, and the gap and the three next defenders in view), 5,000 snaps: 52, 42 and 54% by seed.
  - Left to test: he mixes options that are within 0.03 of each other, and held to his job nearly all of them are (RT's `rt-finer`, waiting for J).
- Not known: why today's AI is better. Four guesses were tested and none is it:
  - **More practice:** 20,000 snaps in the run, from empty: 47% and 52% (seeds 1 and 2, 450 snaps a cell). No better than 5,000.
  - **Finer running angles** (six more, and the gap and the three next defenders in view), 5,000 snaps: 52, 42 and 54% by seed.
  - **Telling his options apart finer** (three times and fifteen times, full assignment, minds as trained, 1,800 snaps a cell): 45% either way at 20,000 reps, against 44%.
  - **Seeing the gap his play gives him,** trained in the drill (round two): 44% at 20,000 reps, 42% at 5,000 (seeds 1 and 2, 600 snaps a cell). In the drill the gap is always straight ahead, so he can only learn to use it in the run.
- Not measured: the back with the other 21 men learned too (lane RT trains them together), man coverage, toss, and his blockers learned.
