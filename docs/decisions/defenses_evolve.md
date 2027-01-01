# Defenses evolve the way offenses do

- **J, 2026-12-30, about 15:05 PT:** "Yes I want the defensive adaptations and approve your recommendations". The list he approved: "Make defense evolve the way offense does: Start with a real book of defenses. Let ideas mix two defenses, and change blitzes, coverages and run fits. Test each idea in the situation it was drawn for. Keep the promising ones, let real games decide, and let teams copy what works." And: "I understand if this is a big change, but I want it."
- **On** (`DEFAULT_DEFENSE_EVO.enabled`) by the last PR, #801, which waits for his word with the league before and after in plain words. Everything before it shipped off.

## Why the first try found nothing ([defenses_learn](defenses_learn.md))

A staff started from a blank sheet each year, moved one or two men near where throws hurt it, practiced against every play in the league at once, and kept an idea only if it was two standard errors clear at 96 snaps: about 0.4 points a snap. A true gain of 0.1 almost never clears that, so nothing was kept and nothing could build on anything. Offenses hold a book of about 20 plays, cross and edit the better half, keep what shows promise over 32 practice snaps, and let real games sort it out.

## The shape

- **A defense is a whole defense**: the design we had (`DefenseDesign`, `src/league/adapt/defense_design.ts`: eleven seats, a spot and a job each) plus one optional field, `call: { coverage, blitzers }`. With it a design carries its own coverage; without it, it is laid on whatever was called, as before. Every old design reads and plays the same.
- **The starting book** is data: `BASE_DEFENSES` (`src/league/adapt/defense_base.ts`), the defense's side of the standard playbook.
- **Every rate is in one place**: `DefenseEvoConfig` (`src/league/adapt/defense_evo_config.ts`): ideas an offseason, practice, the bar, copying, the trim, how fast film moves the calls. It starts at the offense's numbers.

## How it works (`src/league/adapt/defense_evo.ts`, `defense_mutate.ts`)

- **The book.** Each staff starts with its own half of the [23 starting defenses](base_defenses.md) (`startingShare`, at least two a package, drawn from the league's seed), so the staffs start apart and have something to copy. It is worked out when asked for and written into the save at the first offseason, so an old save starts the same way.
- **Ideas.** Up to `maxIdeas` × curiosity a staff each offseason, as plays. Each has an aim: a situation (early or late down, short, medium or long to go) and the kind of play that hurt this defense there, drawn by what it cost (`Tape.faced`). The parent is one of the better half of its defenses in a package that is really on the field in that situation. Then a cross (one's front and rush, the other's coverage) or edits: another coverage; a blitzer more or fewer, a man coming from a new place, a lineman dropping; a zone given, moved or taken away; a man given one receiver or the passer; the front slid, a linebacker or safety moved into the run. Every draw is even. Nothing says which is good.
- **Practice.** The idea beside its parent on the same snaps (`practicePaired`): in its situation, half against the kind of play it is for and half against everything this defense faced there, so selling out against one play costs it. 12 snaps, then 32, kept at 0.1 points a snap better than its parent. The snaps and the margin are the plays' own; a play has to beat the staff's best of its kind, a defense the one it came from.
- **What practice is worth** (`npm run tune -- test/realism/defense_evo_practice`, two leagues, 257 ideas from the six plain defenses, each then run 220 fresh snaps beside its parent). An idea drawn at random gives up 0.02 points a snap more than its parent; one that was kept gives up 0.04 less, and 58% of the kept are truly better against 43% of all. Practice showed 0.34 for those it kept, so it promises far more than is there: 14 and 23% of it. A new defense is believed by that much (`doubtSnaps`), and real games settle the rest.
- **What practice showed counts only where it was shown** (`drawn`). A new defense starts worth what its parent is, and more in the one situation it practiced. The first version trusted it everywhere, and invented defenses saved nothing in games.
- **Real games decide.** The coordinator calls the package and a coverage as before; then the one chooser weighs the staff's defenses for that package against that call, by what each gave up in this situation against runs and against passes, beside the call as it is on the same kind of snap (`evo@<situation>:<run|pass>:<package>|<id or own>`). Before film the book has half the snaps, shared as the coordinator's own rule weighs each one's coverage; a starting defense is called a quarter as often where it isn't meant for.
- **A defense inherits what is known of its coverage** (`callEdges`, `callCounter`'s `note.values`). One defense is seen a dozen or two times a season, far too few to judge it by. The coverage under it is seen hundreds of times, against this very offense. So a defense is worth what its call is worth here, plus what its own film says its front, its blitz and its jobs add.
- **Copying, the trim, lineage.** A defense with enough film that beats a staff's own middle one may be copied; past 20 the worst on film goes, never a package's last two; a defense keeps its parent, what it was crossed with, what it was for, who drew it up, and how many teams run it (`DefenseLore`).
- **The user's choices win.** A design the user gave a team is played as ever, on the packages it fits, and never weighed; a share he set for one (`use`, [your defenses](your_defenses.md)) comes off the top, and "never" is never; a person's own call is his, with his own design for that package on it and nothing of the staff's; the staff's own defenses don't count against the room for his. A copy of his design in another team's book is weighed with the rest.
- **Film is honest about coverage.** A design with its own `call` is filmed and logged as the coverage it played, not the call it stood in for.

## A league with it and without (2026-12-31)

`ON=1 FULL=1 YEARS=6 SEED=11 LOG=<file> npm run tune -- test/realism/defense_evo_league` and the same with `ON=0`: 32 teams, full seasons, one league each way, so a season's difference is partly the two leagues going their own ways. Points are both teams' together; the route share is of all snaps.

| Season | Points, off | on | A pass, off | on | A carry, off | on | Runs, off | on | Go routes, off | on | Most used route, off | on | Top passer, off | on |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 44.1 | 44.1 | 6.58 | 6.71 | 4.50 | 4.77 | 42.9% | 46.4% | 0% | 0% | corner 37% | corner 25% | 5,994 | 5,423 |
| 2 | 43.2 | 46.9 | 6.57 | 7.10 | 4.49 | 4.41 | 43.3% | 37.3% | 1% | 2% | corner 36% | corner 22% | 5,303 | 8,180 |
| 3 | 50.2 | 59.4 | 7.20 | 8.10 | 4.49 | 4.48 | 33.8% | 30.5% | 19% | 19% | corner 24% | go 19% | 8,499 | 9,613 |
| 4 | 57.5 | 65.9 | 7.81 | 8.64 | 4.79 | 5.15 | 30.4% | 32.4% | 23% | 26% | go 23% | go 26% | 10,225 | 9,978 |
| 5 | 62.4 | 66.8 | 8.13 | 8.84 | 4.89 | 4.40 | 28.2% | 28.0% | 19% | 30% | out 23% | go 30% | 9,753 | 9,647 |
| 6 | 64.9 | 69.4 | 8.37 | 8.91 | 5.12 | 4.41 | 28.5% | 26.9% | 22% | 27% | go 22% | go 27% | 10,725 | 9,517 |

- **It does not stop the climb.** Offenses pull away about as fast with it on.
- **The defenses themselves are real.** The league as it stood after season 6, the same 40 games with its defenses and without: 68.9 points against 83.3, 0.058 points a snap given up against 0.224.
- Six seasons: 394 ideas tried, 123 kept, 336 copied. Of those kept, still held by some team after 1, 3 and 5 seasons: 93 of 111, 51 of 73, 13 of 24. In the sixth, invented defenses were on 18,689 of 36,044 snaps and gave up 0.146 a snap less than all defenses do in the same situation, package and kind of play.
- An offseason took 62 to 138 s on one thread, against 28 to 75 s (two runs side by side on a two-core machine). The save is no bigger after six seasons (3.7 MB of staffs either way).

## In the new system (lane NE, 2026-12-31)

`LearningConfig.defenses` (`src/league/learning/defenses.ts`), **off**: the same defenses, only in a league on the new learning. #801 would turn them on for classic and stays held for J. Not the same as classic's setting:

- **Its own film.** Ideas are tried against the plays this defense has faced, and a defense is copied once the staff has met it enough, by the coaches slider, as plays are.
- **Two looks.** A good first practice (32 snaps beside its parent) earns 96 fresh ones, all against what it would face in that situation. Those alone decide, and are all it is believed by (`invent.confirm`), doubted, since having to pass still flatters what passed.
- **Its own ways** (`call.byStyle`). The book had half the snaps whatever was in it, so a staff set on one coverage showed it 43% of the time instead of nearly always. Now the book is called as far as it has the kind of call that staff likes. This is why `ingame.test.ts` is red on #801.
- **A defense handed to a game that the rules don't allow** leaves the staff its own book; before, it lost that too.
- **Classic never learns which defense it was** (`classicTape`). The snaps themselves were played, so its film has them under the coverage and rushers they showed. With the switch off again the books are kept and nobody plays from them.
- **Not covered:** a team whose every game a person plays gets no ideas and copies nothing, since those games keep no film of defenses. A season doesn't say this part was on. If it ever ships on, a season saved before then must be told it was off (as `season_log.ts` does for `defenseEvo`).
