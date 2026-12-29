# HC: house rules, "start from an idea" (night of 2026-12-28)

Branch `hc-start_from_idea`. Never merged: J picks one of HA, HB, HC.

**Try it (private to J):** https://claude.ai/artifact/44gSHcLqGsMocg9gZafpo9
Design, Rules, Change the rules, House rules, A running move, A hurdle, Only if it caused a broken tackle, +3, Keep this rule.

## Log
- 22:50 armed, branch pushed, reading the current house rules page.
- 22:58 first working version pushed.
- 23:04 played at 390 x 844 in Chrome, awkward spots fixed, private page made.
- 23:10 draft PR #557 (held: J picks). A word check stopped two ideas that used the "inside the opponent 20" condition; they ask "With goal to go" now, and the check is untouched.
- 23:22 measured what fewer practice snaps cost, below, and put it on the screen.
- 00:50 merged main in (both notes in the league area kept); nothing else in the lane changed.
- 01:50 merged main in again (order 00:50: keep the branch free of conflicts). Teams now practice physics changes too; the size picked on this screen is for house rules only, as it says, and physics practice stays at 1,000.
- 03:50 merged main in again (practice now runs in the sim's workers; the size picked still decides how many snaps count).
- 06:55 merged main in again (physics practice has its own settings now; the size picked here never touches them).

## What fewer practice snaps cost (measured)
18 practices at each size: six 8-team leagues, each with a rule paying 3 points for a hurdle, a truck or a juke that caused a broken tackle. Counted: practices in which the teams found the trait it rewards in a running back.

| Snaps, twice | Hurdle (jumping) | Truck (strength or weight) | Juke (elusiveness or agility) | All | Seconds here |
| --- | --- | --- | --- | --- | --- |
| 100 | 0 of 6 | 0 of 6 | 0 of 6 | 0 of 18 | 6 |
| 300 | 0 of 6 | 4 of 6 | 1 of 6 | 5 of 18 | 18 |
| 500 | 0 of 6 | 5 of 6 | 5 of 6 | 10 of 18 | 29 |
| 1,000 (today) | 2 of 6 | 6 of 6 | 6 of 6 | 14 of 18 | 57 |

- 100 snaps found nothing right in 18 tries, and once believed a fluke (a quarterback's hands, under the juke rule).
- One season only. Practice adds up over seasons, which this does not count. Not timed on a phone, and a rule that pays less often will be found less often.

## Questions for J
- **Practice snaps: one number for the whole league, or one a rule?** Built as one for the league, because the teams practice all house rules together. Recommendation: keep it.
- **Should 100 be offered to a league at all?** It is, as asked, and the screen says teams got it 0 of 18 times. Recommendation: keep it for a quick look, and leave a league at 1,000 or 500.
