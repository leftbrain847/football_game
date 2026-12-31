# AS: how fast each side of a league adapts

- 15:36 PT, 12-30 | ARMED AS: skills loaded, repo confirmed, orders.md read, wake-ups every 30 minutes.
- Read everything that learns and split it by side: the table is in `docs/decisions/adaptation_speed.md`.
- Found on the way: three films serve both sides at once (how well a defense knows a play, what beats each call, and what a side's own snaps are read against), so switching one side off would have quietly slowed the other. Each side now keeps its own copy once the two speeds differ.

- 17:08 PT: #762 (the league half) open. Two independent reviews found six real gaps, all outside Normal, all fixed with tests.
- 17:40 PT: measured over two leagues, five seasons, every speed: the tables are in the decision file. Off is still to the last number; Slow, Normal and Fast come out in that order on both sides.
- New screen for QA to picture: League rules › Coaches, "How fast the league adapts" (390 px), in a league and in League setup.

- PAUSED on J's word, seen 19:33 PT. #762 and #771 are merged. This branch (`as-evo_speed`) stands on `de-book` (#787), with no pull request: a test and the numbers below, for when defenses that evolve go on.
- Defense speed with evolving defenses on (two leagues of 8, four full seasons, offenses at Normal; Off, Slow, Normal, Fast, seeds 11 and 12): drew up 0/0, 43/31, 74/59, 153/106; kept 0/0, 7/11, 26/17, 50/36; copied 0/0, 22/34, 50/41, 73/58; schemes moved 0/0, 0.31/0.22, 0.42/0.31, 0.47/0.46; points a game, both teams, 64/80, 46/53, 54/57, 47/67. Offseasons (two leagues timed side by side) 5 to 8 s at Off, 12 to 17 at Normal, 18 to 24 at Fast.
- #787 clashes with main in `src/league/adapt/speed.ts` only over `sideOfDecision`: both sides say the same thing; main's list already has `evo@`.

## For H5 (#737)

- Whatever a defense learns of a play in your games should multiply by `ratesOf(state).defense` and be nothing at 0. How well it knows a play is `TeamStaff.known` once the two speeds differ (`familiarity` reads it), so film you add must go there too.

## For DE and DB

- Your rate is `ratesOf(state).defense` (`src/league/adapt/speed.ts`): 0, 0.5, 1 or 2. Multiply curiosity (ideas), copycat and how much film counts by it, fade film with `keepAt(keep, rate)`, and do nothing at 0 (no idea, no copy, no trim, no re-practice). It multiplies with your `DefenseEvoConfig`; no number of yours changes. A new kind of film in `TeamStaff.decisions` needs its side in `sideOfDecision`. I will wire yours when it lands if you'd rather not.

## Questions for J

- Set to Off in mid-season, a side goes back to what it knew on opening day (the season's film isn't used). The other way is to freeze it with this season's film so far. Taken: opening day, because it needs nothing extra saved and is easy to say on the screen.
