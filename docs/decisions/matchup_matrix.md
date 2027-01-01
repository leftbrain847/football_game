# The matchup matrix and the pattern finder

Part of the new way of learning ([new_learning.md](new_learning.md)), and **off inside it too** since January 1: it didn't help defenses ("What was measured"), and a third of a summer's wait was its. A league can still ask for it (`matrix`), and the sandbox's `everything` turns it on. Each summer a league tries its plays against defensive calls in practice, and defenses start next season from what that showed instead of from "this call's average against everything". Code: `src/league/learning/matrix.ts` (what the league keeps and reads) and `src/league/learning/matrix/` (the work).

## What a summer does

1. **A look at every play:** each brings 40 snaps its first summer and 15 each summer after; 70% of them then go to the plays the league runs most (`byUse`), which is where a right answer is worth most. They are spread over every coverage and number of rushers, half evenly and half as often as staffs call them, so blitzes get film they never get in games. Every play gets the same downs, spots, luck and pairs of teams. Each is run as well as the league's staffs run it and known as well as its defenses know it, the same on all its snaps and kept with the results (`polish`).
2. **An estimate** (`pool.ts`): a matchup's worth is a sum of parts (kind of play, its family, the men it sends out, the play, the coverage, the rushers, and how each of those meets the coverage and the rushers), each believed only as far as its snaps go. A matchup nobody tried reads like the ones most like it.
3. **What stands out** (`find.ts`): any one or two facts about a play ("two backs", "a pass"), alone or with one about the call, that did better than the other plays. It is tried again on 200 to 600 **fresh** snaps beside the other plays on the same calls, downs and luck, and is real only if those alone say so. Its worth is then taken off its snaps, so the next search finds what it doesn't explain. Nothing tells it what to look for.
4. **An answer:** the two calls the estimate likes best against a real pattern, each tried on fresh snaps.
5. **Memory:** old snaps count 0.8 as much each year; a real pattern stands 3 summers, then has to be found again; a changed rulebook (the clock alone aside) drops everything, the table for the coming season too.

The budget sees about one pattern through a summer: a try takes 1,200 snaps, and with about 90 plays or more a summer that still owes an answer tries none.

## What a defense does with it

Its film still decides; the tries are what thin film is pulled toward (`learning/matchup.ts`):

- **A call overall** starts from what it allowed the league's plays (`callStart`), not from the average call.
- **A call against a play** starts from what the play makes on this staff's film, plus what the call does to every play and to this one in the tries, and holds to that as 60 snaps of film (`filmWorth`; classic's average counts for 20). With borrowing off ([what defenses see](what_defenses_see.md)) it starts from the call's own average.
- **A play drawn up since** the summer is read by its sort: its kind and the men it sends out.
- The chooser then weighs each call against the opponent's whole mix, as it always has: it never knows which play is coming.

## How hard a defense acts on it

Knowing more changed almost nothing by itself: a defense leaned only gently toward the call its film liked, and a few dozen lucky or unlucky snaps in one down and distance outvoted the rest. `learning/weigh.ts` (its own switch, `weigh`) makes it lean three times as hard, and wait for 200 snaps, not 20, before a situation counts as much as everything else. Every call still gets made now and then.

Measured by playing the same season of an aged league twice, same men, books and schedule (12 seasons of two leagues, 720 games): points a game fell 4.7 ± 0.7 with the matrix and this (its table as the next change makes it, each play tried at its own polish), 3.3 ± 0.7 with this alone, and 0.1 ± 0.7 (up) with the matrix alone. All 12 seasons came out lower with both. What that does over ten years, once offenses have answered, is being played.

Only defenses got this. Played again on the finished build (`bfdfd717`, 11 and 12 seasons): defenses acting harder take 5.3 ± 0.8 points off a game; if offenses do the same they win 2.5 ± 0.7 of it back. So defenses gain more from it than offenses do, and offenses have it too, as a part of its own (`weighPlays`), on since J's OK; a league can switch either side off.

It also wins games. Inside one season, half the teams with it and half without, then the halves swapped (25 half seasons of two aged leagues, 820 games each, `bfdfd717`): teams whose defenses act harder are 1.6 ± 0.5 points a game better than teams whose don't, and teams whose offenses do, 1.8 ± 0.5.

## Who sees it

One matrix for the league, but a staff reads only plays it runs, has film of, or that are in the standard book (`mayRead`), and what it thinks of a call is averaged over those alone. `everything` (a sandbox option, off) opens all of it. `findingsFor(now, staff)` gives the findings a staff may act on.

## What was measured (2026-12-31)

Two 12-team leagues played 10 seasons on classic (seeds 2027 and 11), then the matrix replayed summer by summer.

- **It finds two-back passes without being told.** Seed 2027, both runs of luck: found real after season 3, when the league had three or four of them (+0.35 EPA a snap on 600 fresh snaps), and found again later. By season 9 they were 57% of that league's snaps. In seed 11 they spread only at the end and it named other things.
- **The matrix itself doesn't help defenses.** With everything above in it (`bfdfd717`), four whole leagues of 10 seasons scored 5.6 ± 3.3 points a game *more* over seasons 8 to 10 with the matrix than without (seeds 11, 12, 13 and 2027), against a bar of 3.5 fewer. Head to head inside a season, defenses that read it were no better than defenses that didn't (-0.5 ± 0.5 points a game, 790 games). The same season played twice had it 1.4 ± 0.7 better, the one good sign. Part of the extra scoring may be that it hands inventors ideas: with its findings kept from them, the same four leagues came out level (-0.2 ± 3.1). Its table does foretell film, but by the time it matters a defense's own film says most of it.
- **Practice comes true, in part.** Each summer's table was held against the season after it, in leagues where no staff had read it (18 seasons, each tried twice, `inGames`): a call's edge against a play came true 0.9, a call's worth overall 0.65, a play's own worth 0.45 (staffs run and defenses study what works). The table is scaled by those.
- **The defense has better calls than it makes.** In season 9 of one league, against the 24 plays that made up 85% of its snaps, the calls staffs made allowed 0.57 EPA a snap and one coverage alone 0.40 (120 snaps a matchup). It was called a quarter of the time. Two-man blitzes were the worst calls there, not the best.
- **Try a play as it is really run.** At first every play was tried half-learned and half-known. In season 9 of one league its matchups then agreed with the real ones (24 plays, 120 snaps a matchup) only 0.6; tried at each play's own polish, 0.98. With that, and a play's own part for each coverage, the table agreed with them 0.49 (two tries: 0.53 and 0.45) where it had been 0.34, for the same snaps, and foretold a third more of the next season's film.
- **Where to look:** on snaps made up round those results, a defense choosing from a 1,650-snap look spread evenly allowed 0.450, from one aimed at the most run plays 0.429, and with everything known 0.402; with no look, 0.538.
- **Luck is seldom called real:** with every play equally good, under 0.1 findings a summer (60 made-up summers, `matrix.test.ts`).
- **A random forest did no better** than the estimate on snaps neither had seen (error taken off at 40 snaps a play, in squared EPA a snap: forest 0.049, estimate 0.048 in one league; forest 0.013, estimate 0.016 in the other), so there is none.
- **The package on the field made no measurable difference,** so a call here is its coverage and rushers; the men follow the coordinator's rule.
- **One snap swings 1.4 EPA** in these leagues, not the 0.97 the plan started from, so small gaps need more snaps than it assumed.
- **What-if throws** (`what_if.ts`) branch at the quarterback's decision, aimed as he aims at that moment. The same throw again is worth what it was: +0.006 ± 0.024 over 2,796 passes. Nothing in a summer uses them yet.

## What it costs

At most 3,000 snaps a summer (`maxSnaps`), 55% of them for the look at every play. On one core: 15 to 20 seconds here, 12 to 15 in the browser, 52 to 66 in the browser slowed four times. The look at every play, about half of it, is shared out over the threads that already practice ahead for the staffs (`matrixAhead`, called by `practiceAhead`); what stands out is only known once that is in, so the rest runs on one. The league's save grows by about 35 KB and each game's input by about 17 KB at 58 plays.
