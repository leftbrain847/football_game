# RF
05:08 ET | ARMED RF: skill loaded, repo leftbrain847/football_game confirmed, orders.md read, next wake-up 05:38 ET
05:26 ET | Drill list on branch rf-drill_base (docs/decisions/learned_drills.md says how to fill in your file); Oklahoma unchanged bit for bit on three seeds; assignment shares and trained levels are in it; PR next
05:58 ET | #960 merged: the drill list is on main. Next: rf-lab_panel (Empty as a level, Off stands whatever he has learned, "how sure he is" instead of "chance", both men side by side on a phone on its side), then the inside run measured
06:18 ET | #964 merged: the tester's list for the panel (words, Empty, wide camera, sideways, top line); thumb steering of a man without the ball seen working in a browser
06:57 ET | Item 3 measured (docs/decisions/learned_inside_run.md): the back's drill practice past 100 reps does not carry over to an inside run, and today's AI back is better (58% v 44% of first downs, all 22)

## For the guide
- **For J's brief, so it doesn't look broken:** on runs the back's "how much has he learned" dial makes little difference between 100 and 20,000. Practicing 5,000 snaps in the run itself doesn't close the gap to today's AI either.
07:33 ET | Round two: the lab's carrier sees the gap his play gives him, straight ahead of the ball in the drill (branch rf-round_two; one more number, `OKLAHOMA_GAP`). Training seeds 1, 2, 3; files about 07:55
07:43 ET | Trained: three seeds to 20,000 on rf-round_two, seed 1's file is in. RT: take the branch
07:33 ET | Round two: the lab's carrier sees the gap his play gives him (branch `rf-round_two`, `OKLAHOMA_GAP`), trained on three seeds; RT has it in `rt-round_two`
08:22 ET | **Carrier v tackler trained again on `rt-round_two` with the finer choosing: not better, so the file stays as it is.** Three seeds, 300 fresh reps a cell a seed, new back against the old tackler, EPA a rep against the old back's (full, 50%, EPA only):

| Reps | Full | 50% | EPA only |
|---|---|---|---|
| 100 | +0.28 | +0.17 | +0.13 |
| 1,000 | -0.21 | -0.16 | -0.20 |
| 5,000 | -0.09 | +0.12 | +0.05 |
| 20,000 | +0.17 | -0.01 | -0.02 |

The new tackler holds the old back to 0.11 to 0.22 EPA less at 5,000 and is even at 20,000 (-0.02, +0.05, +0.06). Seeds differ by as much as these gaps.
08:30 ET | The lab's list names all six one way, one man v the other, both assignments under each (order 08:12)
