# Look ahead

J, 2026-12-30: "ideally, a user can see the full impact of all rule, physics and body changes", and on the design: "This is great - just be sure the user is well informed that these bodies are used in the sim yet not in the league." The long half of [Try it first](try_it_first.md).

- **Two copies, played on for 3, 5 or 10 seasons**: the league as it is, and the league exactly as Apply (then Confirm) would leave it (`lookPlan`, by the same steps the screens take; one exception, from the short trial: a rulebook pick equal to what the league plays now is no pick, so it doesn't undo a preset's). Every season is a real one: the league sim's own job plays it, so practice, coaches learning, injuries, trades, aging and the draft are all there. The plain copy comes out as the very league simming a season at a time would give, staff answering (tested, bit for bit); several seasons in one go differ only in the writer's book. Nothing in a copy stops to ask.
- **Bodies arrive as they would in the league**: with the draft classes, unless the reshape box is ticked. The short trial puts them on everyone at once; this one shows how long they take.
- **The league is only read, once.** The copies live in a database of their own (`football-game-look`), so neither the franchise's saves nor its plays are ever written. A test plays a look on a league where every part is write-protected. The page says before, during and beside the result that these are copies, that nothing in the league has changed and that nobody in it has the new bodies.
- **In turns, a season each**, so whenever it stops the sides are at most one season apart, and the result so far shows after every pair.
- **It stops and picks up safely**: saved after every week; Pause and Carry on; a closed page carries on when the franchise opens; back from the background it picks up as the league sim does. It waits while the real league sims, runs in one tab only, and ends early with what it has if the game was updated in between (both copies must be played by the same game; what it can see is a change to the football, not one to drafts or coaching alone).
- **Never on the page's own thread.** No workers, no look ahead: it would freeze the game being played. It takes one worker fewer than the league sim. Workers that keep failing pause it. The page still folds each finished week in (0.1 to 0.2 s here, so up to about 0.8 s on a cheap phone), and that waits for the whistle, never in the middle of a play (`whistle`, `src/client/game/live_play.ts`). If only the last step fails, counting a season's plays, the page does that itself.
- **Storage**: a copy is about 4 MB of text a week, under 1 MB as stored, and the season's plays another 4 MB until it ends. When the look is done the copies are deleted and only the comparison stays (tens of KB); deleting the franchise deletes its look.
- **What is told.** Every yearly number of the last season, both sides, with how far apart luck alone can put them; only a gap past that is called clear, and a gap that was clear in an earlier season is told by its year. The average starter's body, the plays that moved most (what happened, not proof), then season by season: champions, the concept run most, points and the best player, from the insight section's own comparison ([compare with the original](compare_with_the_original.md)).
- **What it can't show.** One history each. A change that moves scoring by a few points a game can hide behind luck by the third season; the short trial, with the same games on both sides, sees those better. The page says so in numbers rather than leaving a gap to be read as an effect.

## The wait, measured

One 32-team season at the standard clock, headless Chrome at 390 px on the one-page build, two cores, so one worker. "Slowed" stops the page's whole process, workers included, three quarters of the time (the browser's own slow-down setting leaves workers nearly at full speed). A look ahead plays two copies, so twice the seasons.

| | This machine | Slowed 4x |
| --- | --- | --- |
| A new league's first season, practice games and all 285 games (2026-12-31) | 471 s | 2,151 s |
| Its offseason (46 s in node, worked out for the browser) | 46 s | 180 s |
| 3 seasons ahead | about 50 min | about 4 hours |
| 5 seasons ahead | about 85 min | about 6.5 hours |
| 10 seasons ahead | about 3 hours | about 13 hours |

The last three rows are worked out from the first two. A day earlier the slowed season took 1,850 s with its offseason in: the evening's football is slower to play. Ten seasons is not reasonable on a phone, so three is picked for everyone and the page says why beside ten. After a first look the wait is told at the device's own pace. Not measured: a real phone, and more than one worker (a phone with more cores should wait less).

## What luck does, measured

`sims/look_luck.ts` plays the very same league, nothing changed, under other seeds: four leagues, three seasons each, on the football of 2026-12-31 (the defenses' own book and ideas, rare bodies in every class). How far one league strays (one standard deviation), in its first, second and third season:

| | 1st | 2nd | 3rd |
| --- | --- | --- | --- |
| Points a team a game | 0.37 | 1.06 | 3.49 |
| Runs, share of calls | 4.08 | 2.53 | 4.77 |
| Yards a pass | 0.06 | 0.3 | 0.61 |
| Yards a run | 0.13 | 0.1 | 0.24 |

The third season is the story: one league scored 23.8 points a team a game and another 31.0 with nothing changed between them, and in the two that ran away one play had taken a third or more of all snaps: the deep go (none in the first season, 38% in the third, 29.0 points) in one, the quick slant (33%, 31.0 points) in the other. Two sets of four on the football of the day before gave much the same (23.5 to 33.3 the second time), so the new defenses don't end it by the third season. Two sides are called clearly apart at 3 × √2 of these (`LOOK_LUCK`; a season never counts as steadier than the one before). Starters' bodies hardly move by luck (about 1 lb, 0.1 in). Measured at the standard clock: a shorter one scores less, so there the line is on the careful side. How the rest of `LOOK_LUCK` is worked out: a body's figure is the larger of its second and third season's (the first is the same men), at least 0.3 lb and 0.05 in; `play` is the root mean square of the third-season spread over the concepts averaging more than 5% of snaps. Measured just before a man's word and a team's name began to count in the summer (#686), which can move later seasons a little. Four leagues is few, so the third-season figures are rough; seasons past the third weren't measured, so nothing in them is called clear, and the page says so. With nine numbers and a few seasons, luck will now and then pass the line too; it says that as well.
