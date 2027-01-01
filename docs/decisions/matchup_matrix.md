# The matchup matrix and the pattern finder

Part of the new way of learning ([new_learning.md](new_learning.md)), off with it. Each summer a league tries its plays against defensive calls in practice, and defenses start next season from what that showed instead of from "this call's average against everything". Code: `src/league/learning/matrix.ts` (what the league keeps and reads) and `src/league/learning/matrix/` (the work).

## What a summer does

1. **A look at every play:** 40 snaps the first summer, 15 each summer after, spread over every coverage and number of rushers, half evenly and half as often as staffs call them. Every play gets the same downs, spots, luck and pairs of teams, is run as well as the next (`mastery` 0.6) and known as well as the next (`familiarity` 0.5).
2. **An estimate** (`pool.ts`): a matchup's worth is a sum of parts (kind of play, its family, the men it sends out, the play, the coverage, the rushers, and how they meet), each believed only as far as its snaps go. A matchup nobody tried reads like the ones most like it.
3. **What stands out** (`find.ts`): any one or two facts about a play ("two backs", "a pass"), alone or with one about the call, that did better than the other plays. It is tried again on 200 to 600 **fresh** snaps beside the other plays on the same calls, downs and luck, and is real only if those alone say so. Its worth is then taken off its snaps, so the next search finds what it doesn't explain. Nothing tells it what to look for.
4. **An answer:** the two calls the estimate likes best against a real pattern, each tried on fresh snaps.
5. **Memory:** old snaps count 0.8 as much each year; a real pattern stands 3 summers, then has to be found again; a changed rulebook (the clock alone aside) drops everything, the table for the coming season too.

The budget sees about one pattern through a summer: a try takes 1,200 snaps, and with about 90 plays or more a summer that still owes an answer tries none.

## Who sees it

One matrix for the league, but a staff reads only plays it runs, has film of, or that are in the standard book (`mayRead`). Until each staff keeps its own film (lane NF), every staff has film of every play the league ran, so this hides little yet. `everything` (a sandbox option, off) opens all of it. `findingsFor(now, staff)` gives the findings a staff may act on.

## What was measured (2026-12-31)

Two 12-team leagues played 10 seasons on classic (seeds 2027 and 11), then the matrix replayed summer by summer.

- **It finds two-back passes without being told.** Seed 2027, both runs of luck: found real after season 3, when the league had three or four of them (+0.35 EPA a snap on 600 fresh snaps), and found again later. By season 9 they were 57% of that league's snaps. In seed 11 they spread only at the end and it named other things.
- **Luck is seldom called real:** with every play equally good, under 0.1 findings a summer (60 made-up summers, `matrix.test.ts`).
- **A random forest did no better** than the estimate on snaps neither had seen (error taken off at 40 snaps a play, in squared EPA a snap: forest 0.049, estimate 0.048 in one league; forest 0.013, estimate 0.016 in the other), so there is none.
- **The package on the field made no measurable difference,** so a call here is its coverage and rushers; the men follow the coordinator's rule.
- **One snap swings 1.4 EPA** in these leagues, not the 0.97 the plan started from, so small gaps need more snaps than it assumed.
- **What-if throws** (`what_if.ts`) branch at the quarterback's decision, aimed as he aims at that moment. The same throw again is worth what it was: +0.006 ± 0.024 over 2,796 passes. Nothing in a summer uses them yet.

## What it costs

At most 3,000 snaps a summer (`maxSnaps`), 55% of them for the look at every play. On one core: 15 to 20 seconds here, 12 to 15 in the browser, 52 to 66 in the browser slowed four times. The look at every play, about half of it, is shared out over the threads that already practice ahead for the staffs (`matrixAhead`, called by `practiceAhead`); what stands out is only known once that is in, so the rest runs on one. The league's save grows by about 35 KB and each game's input by about 17 KB at 58 plays.
