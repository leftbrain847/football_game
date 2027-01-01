# NM: why scoring climbs

- 17:50 ET, 12-31 | ARMED NM: skills loaded, repo and push access confirmed, orders.md read, wake-ups every 30 minutes.
- 17:51 ET | Item 1 started: 16 leagues, two at a time, on the machine this lane runs on. No game code is touched.
- 19:10 ET | Two leagues a row done. Invention is what climbs. Early table below.
- 19:25 ET | Tried the new plays one snap at a time in both control leagues: they are better plays, and the defense has calls that stop them.

## What is measured, written down before any result

- **Leagues:** 12 teams, 10 games each plus playoffs (63 games a season), 10 seasons, full-length quarters, the game as shipped at `b4907154`.
- **One thing changed at a time**, seeds 2027, 11, 12 and 13, the same four leagues in every row:
  1. Control: nothing changed.
  2. Recognition off: a defense reacts the same to a play it knows and one it has never seen.
  3. Offense adaptation speed Off.
  4. Invention off, copying on.
- **The climb** is points a game (both teams) in seasons 8 to 10, less seasons 1 and 2. Three seasons at the end because one season strays a lot.
- **The bar:** a change counts as slowing the climb when its leagues climb at least 10 points a game less than the control's from the same seeds, on average, and that gap is more than twice its standard error. At least 10 points but a wobblier gap is "maybe". Under 10 is "not shown", which is not the same as "no effect".
- **How sure four leagues can be:** not very. Two leagues of today's game ended ten seasons at 62 and 87 points. More seeds follow the first table.
- Expected points are shown but not judged by: they are refit every summer, so a boom partly hides in them.

## Early table: two leagues a row (19:10 ET; two more a row are playing)

Points a game, both teams. "Climb" is seasons 8 to 10 less seasons 1 and 2; each league is in brackets (seeds 11, 2027).

| | Seasons 1-2 | Seasons 8-10 | Climb | Less than the control's | Points a drive, early and late | New plays' share of snaps, late |
| --- | --- | --- | --- | --- | --- | --- |
| Control | 42 | 73 | 30 (23, 38) | | 1.99, 3.12 | 80% |
| Recognition off | 48 | 71 | 23 (19, 27) | 8 ± 4 | 2.17, 3.03 | 68% |
| Invention off, copying on | 42 | 45 | 4 (3, 4) | 27 ± 7 | 1.99, 2.21 | 0% |
| Offense speed Off | 35 | 38 | 3 (0, 6) | 28 ± 5 | 1.41, 1.48 | 0% |

**What it says so far:** the climb comes from new plays. Without them it nearly stops, copying or not. Recognition off climbs less in both leagues, but by less than the bar, so that is not shown. With nothing invented there is nothing much to copy, so this does not say how much copying adds on top.

## Why new plays win, tried one snap at a time

The most-run new plays of both control leagues' last seasons against the opening book's passes: the same opening rosters, situations and seeds. 14 new plays and 8 old, 200 snaps a cell (each play's own error is about 0.08 points a snap).

| Points a snap (yards) | The defense hardly knows it | Knows it well |
| --- | --- | --- |
| Opening passes | 0.04 (5.9) | -0.03 (5.1) |
| New plays | 0.57 (10.8) | 0.39 (8.8) |

- **They are better plays, not just strangers.** Known well, they still gain about 3.7 yards more. Being unfamiliar adds about 0.18 points a snap to them (0.07 to an opening pass), on top of about 0.4.
- **The package is not it.** Nickel or the base defense makes no real difference to them (0.45 and 0.48 on average). 6 of the 14 split a back out wide, and the league tends to answer those with the base defense.
- **The defense already has an answer to most of them.** Five new plays from each league against all 33 calls (11 coverages, 0 to 2 blitzers) in both packages. Against the standard mix of calls they earn 0.38 a snap; against the best call found for each, scored on fresh snaps, -0.12 (the opening passes: 0.02 and -0.19). That call differs by play: poach and sink most often, sometimes with a blitzer or two.
- **In the league, staffs half find it.** On the league's film of the six most-run new plays, league 2027 answered with poach on 25 to 33% of snaps, its most or second most used call; league 11 on 7 to 15%. Poach with a blitzer or two has 0 to 14 snaps of film on any of them, out of 240 to 1,820, far too few to learn from when one snap swings about a point.
- **Not tested:** later rosters, the staffs' own learned mix in place of the standard one, and a defense that has to guess which play is coming. A call that stops one play can lose to the next, so the league would not get all of that half point back.

## For the guide and the other lanes

- **NX:** this is the case for the matrix: the answers exist and film is too thin to find them. Calls with one or two blitzers are where film is thinnest. The plays and calls tried are in `scratch/nm/plays/` on branch `nm-scoring_climb`.
- **NP:** honest practice should cut lucky ideas, but the plays that drive the climb are truly good, so it may not slow scoring by itself (a guess; measured once it lands).
- **ND:** seeing personnel better may not slow it either, since the package hardly matters to these plays. That fits the prototype, where it did not stop the climb.

## Questions for J

None yet.
