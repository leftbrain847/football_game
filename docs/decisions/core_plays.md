# The core plays

The learning rebuild's plays (J, 2027-01-02: "All 6 air raid concepts" out of one core look, runs off the same look). Code: `src/game/learned/core_plays.ts`. Nothing outside the learned mode reads it, and no play or route of the standard book is changed.

**The look:** the engine's default 11 personnel: shotgun, the back on the passer's right, tight end right, one wide man left and one right, the slot man left. Against nickel, in one zone call (three deep) or one man call (man with one deep).

## How to use it

```ts
import { coreLayer, lineUpCore, coreJobs, coreMenOf, partsOf, CORE_PLAYS } from 'src/game/learned/core_plays';

// play, 'zone' | 'man', part, look ('core' if left out). Your policies go after it.
const config = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), coreLayer('core_mesh', 'zone', 'no_lines'));
const s = lineUpCore(config, { seed, down: 1, distance: 10, yardsToGoal: 65, ratings, bodies }, 'core_mesh');
coreMenOf(s); // { QB: 'o0', X: 'o1', Y: 'o3', CB_L: 'd2', … }: names stay the same in every part, ids don't
coreJobs(s, config); // by player id: what he is asked to do, in words and as numbers. Before the snap only.
```

- **Parts** (J, 05:10: "Pass plays can test without lines, run plays can test with only lines and [ball] carriers"): `no_lines`, `lines`, `lines_backers`, `full`. Each is the full play with men left out: whoever stays has the same spot, and on a pass the same job. `partsOf(play)` lists a play's own.
- **Without the lines** the passer has until half a second after the last man should be open (`clockOf`: 2.8 seconds on stick, 4.3 on Y-cross) and can't run. One 4-second clock for all left him standing there on the quick plays, then throwing to a back who had drifted downfield.
- **A job** has the same fields as the snap record's assignments (`AssignmentFact`). A receiver's is a spot and a time: where an average man running the route with nobody in his way is at that moment. A slower man gets there late. That is his problem to solve, not a different assignment.
- **On a run** the line's, the front's and the coverage's jobs are read from who the engine matches up at the snap, so a man's target in `lines` can differ from his target in `full`: the tight end and the linebackers aren't there.

## Other looks

`coreLayer(play, defense, part, look)` and `lineUpCore(config, setup, play, look)`. The same ten plays, same parts, same two calls:

| Look | Who is out there | Defense | What changes |
|---|---|---|---|
| `core` | one tight end, a slot man left | nickel | |
| `trips` | the slot man moves right: three on that side | nickel | on mesh the left wide man is the under crosser; where a play needs a short man on the left, the back goes there |
| `ten` | no tight end, a slot man each side | dime | nothing but who runs them, and when he gets there |
| `twelve` | two tight ends, one each side | 4-3 | nothing but who runs them, and when he gets there |

Every man has a job in all of them, and each small test is still the full play with men left out (tested). Who lines up where in trips and what each man runs there is my call, from the same sources. 200 snaps of each with today's AI ended normally (trips before its passer's order was set); nothing is trained.

With two slot men or two tight ends, today's passer may look at those two in the other order; a job's `order` is the right one.

## The plays, checked against how they are drawn

| Play | Left wide | Slot | Tight end | Right wide | Back | First look |
|---|---|---|---|---|---|---|
| Mesh `core_mesh` | dig at 10 | crosses at 3 | crosses at 5 | corner | flare | back, slot, tight end |
| Stick `core_stick` | slant | arrow at 3 | stops at 5 | go | arrow | back, tight end |
| Shallow cross `core_shallow` | post at 10 | dig at 11 | crosses at 3 | go | flare | tight end, slot, left wide |
| Y-cross `core_y_cross` | go | quick out at 3 | deep cross to 18 | dig at 15 | flare | left wide, tight end, slot |
| Four verticals `fourVerticals` | go | seam | seam | go | flat | slot, tight end |
| All curls `core_all_curls` | curl at 13 | arrow at 3 | curl over the ball | curl at 10 | arrow | left wide, slot, tight end |

Runs, all from the standard book as they are: inside run `insideZone`, outside toss `toss`, then `outsideZone` and `power`.

**The three that existed:**
- **Four verticals:** right as it is, used unchanged.
- **Mesh:** right shape, but the corner is read first and the back runs a wheel. Drawn, the back's flare and the crossers come first and the corner is a look before the snap. New play; the old one stays.
- **Stick:** the flat route was on the wrong side. It has to run under the tight end, so one defender can't take both. New play; the old one stays.

**My calls where the sources differ or are silent:** the right wide man runs a go on the shallow cross (one source has a 10-yard out, but he lines up 4 yards from the sideline and has no room for it); the left wide man's dig on mesh; the back's flat on four verticals.

Sources: [mesh](https://throwdeeppublishing.com/blogs/football-glossary/mesh-concept), [mesh, corner or post](https://scoutingacademy.com/itp-glossary-mesh-concept/), [stick](https://throwdeeppublishing.com/blogs/football-glossary/stick-concept), [stick reads](https://emorywilhite.substack.com/p/learning-to-teach-y-stick), [shallow cross](https://emorywilhite.substack.com/p/learning-to-teach-shallow-cross), [shallow cross 2](https://throwdeeppublishing.com/blogs/football-glossary/shallow-cross-concept), [Y-cross](https://throwdeeppublishing.com/blogs/football-glossary/y-cross), [Y-cross, Air Raid](https://black41flashreverse.substack.com/p/learn-a-holgorsen-play-y-cross), [all curls](https://blogs.usafootball.com/blog/7019/learn-how-west-virginia-utilized-the-air-raid-concept-known-as-96), [four verticals](https://queerfootballbreakdowns.substack.com/p/what-is-the-air-raid-in-honor-of).

## With today's AI playing everyone (2027-01-02)

200 snaps a cell, 1st and 10, every man's ratings drawn at random from 35 to 75, average bodies. Average yards, and in brackets how often it made the first down. One set of seeds, so a check that the plays work, not a measure of which is best. None of it is trained.

| Play | Small test, zone | Small test, man | All 22, zone | All 22, man |
|---|---|---|---|---|
| Mesh | 10.6 (57%) | 11.1 (52%) | 11.2 (53%) | 11.4 (48%) |
| Stick | 6.2 (18%) | 7.4 (36%) | 12.6 (35%) | 6.5 (34%) |
| Shallow cross | 15.7 (41%) | 7.4 (37%) | 5.1 (20%) | 7.6 (35%) |
| Y-cross | 10.9 (48%) | 4.5 (16%) | 10.1 (47%) | 4.2 (14%) |
| Four verticals | 14.0 (24%) | 11.6 (62%) | 5.3 (13%) | 5.4 (23%) |
| All curls | 6.7 (20%) | 4.9 (5%) | 4.4 (15%) | 4.3 (7%) |
| Inside run | 55.3 (79%) | 55.3 (79%) | 8.3 (13%) | 6.7 (19%) |
| Outside toss | 59.6 (85%) | 59.6 (85%) | 6.9 (15%) | 6.2 (11%) |
| Outside zone | 60.9 (87%) | 60.9 (87%) | 6.8 (7%) | 11.7 (40%) |
| Power | 51.6 (74%) | 51.6 (74%) | 8.6 (16%) | 7.2 (13%) |

- **Runs with only the lines are not a test of yards.** Once the back is past the line nobody is left to chase him, so most go all the way. Score them on a short line to gain, and end the snap there. With the linebackers on, the same runs make the first down 31% to 54% of the time on the inside run.
- Today's passer leans on one man in a play (the left wide man on mesh in 9 of 10). That is his habit, not the play's.
- A small test takes 3 to 8 ms a snap here, all 22 takes 4 to 13.

## Not done

Trips to the left. A second look for the back (left of the passer). Motion.
