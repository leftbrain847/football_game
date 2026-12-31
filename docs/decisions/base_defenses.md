# The defenses a staff starts with

- **J, 2026-12-30:** "Yes I want the defensive adaptations and approve your recommendations (below)". The first of them: "Start with a real book of defenses." Offenses open with about 20 plays; a computer team held no defense of its own at all.
- **Off** with the rest of [defenses that evolve](defenses_evolve.md) (`DEFAULT_DEFENSE_EVO.enabled`): the book is data, and no game reads it until then.

## What it is

- **23 whole defenses** (`BASE_DEFENSES`, `src/league/adapt/defense_base.ts`), each a `DefenseDesign`: its men, its front, who rushes and the coverage. The same shape a user draws, so the book can be shown beside his own with nothing converted.
- **Each says what it is for** as data (`answers`): situations (`DEFENSE_MOMENTS`: a staff's own situation keys, the goal line and two-minute) and kinds of play (`playKindOf`, `src/league/adapt/play_kinds.ts`, read off what the play does, never its name).
- **Legal** by the check a user's design goes through. With fewer or more men a side the spots and jobs go to the men there are (`defenseFor`; tried with 7, 9, 10 and 12), and a game without a package has no defense that needs it.
- **Nobody is told to guard a man by his id:** who that is changes with the offense's formation.

## Does each do what it says?

Measured in the engine with the league's game settings, on paired snaps: same teams, play, spot, side and luck, once with the defense and once with what the engine's own coordinator calls there (his standard odds, not a staff's film). Points a snap (expected points), below 0 is fewer given up; ± is one standard error.

`CLAIMS=1 N=160 SEED=8 npm run tune -- test/realism/defense_base`: only the plays and situations each one claims, on a seed not used before, once the claims and the drawings were settled. The last column is every play in every situation (`N=16 SEED=9`; seed 6 went to an earlier version of it): the kinds of play it is clearly worse than the coordinator against (more than 2.5 standard errors).

| Defense | For | When | Points a snap | 20+ yard gains, with it and without | Worst at |
| --- | --- | --- | --- | --- | --- |
| 4-3 Cover 3 | deep shots | 1st/2nd & long, 3rd & long, two-minute spot | -0.40 ±0.08 (480) | 33, 52 | inside runs +0.15 |
| 4-3 Cover 3 Sky | drop-backs | 1st/2nd & long, 1st/2nd & medium | -0.04 ±0.05 (960) | 73, 65 | inside runs +0.29, options +0.17 |
| 4-3 Run Blitz | inside runs, outside runs, options | 1st/2nd & medium, 3rd & short | -0.20 ±0.02 (4,160) | 180, 89 | nothing clear |
| 4-3 Edge Blitz | outside runs | 1st/2nd & medium, 3rd & short | -0.35 ±0.03 (1,920) | 16, 23 | nothing clear |
| 4-3 Pinch | inside runs | 3rd & short | -0.35 ±0.06 (640) | 32, 19 | nothing clear |
| Bear Front | outside runs, screens | 1st/2nd & medium, 1st/2nd & long | -0.10 ±0.02 (3,200) | 53, 46 | nothing clear |
| Goal Line | inside runs, outside runs, options | goal line | -0.37 ±0.03 (2,080) | 0, 0 | nothing clear |
| Nickel Cover 2 | quick throws | 3rd & medium, 3rd & long | -0.15 ±0.05 (960) | 70, 50 | deep shots +0.45, inside runs +0.22 |
| Nickel Tampa 2 | drop-backs | 3rd & long, goal line | -0.15 ±0.06 (960) | 56, 48 | screens +0.18 |
| Nickel Cover 2 Trap | quick throws, options | 1st/2nd & medium, 3rd & medium, 3rd & short | -0.15 ±0.03 (2,880) | 162, 124 | deep shots +0.38, inside runs +0.24 |
| Nickel Quarters | play action | 1st/2nd & medium, 3rd & long | -0.31 ±0.05 (640) | 29, 57 | inside runs +0.23, outside runs +0.16 |
| Nickel Quarters Poach | play action | 3rd & long, 3rd & medium | -0.23 ±0.07 (640) | 36, 55 | inside runs +0.18 |
| Nickel Cover 2 Sink | drop-backs | 3rd & long, 3rd & medium | -0.21 ±0.06 (960) | 89, 92 | inside runs +0.22, screens +0.15 |
| Nickel Robber | inside runs, outside runs | 1st/2nd & short, 1st/2nd & long | -0.17 ±0.02 (3,200) | 23, 70 | nothing clear |
| Nickel Cover 1 Blitz | inside runs, outside runs | 3rd & medium, 1st/2nd & short | -0.14 ±0.02 (3,200) | 54, 62 | nothing clear |
| Nickel Slot Fire | play action | 1st/2nd & medium, 3rd & medium, 3rd & long | -0.65 ±0.06 (960) | 33, 84 | inside runs +0.31 |
| Nickel Slot Blitz | options, outside runs | 1st/2nd & medium, 3rd & medium | -0.17 ±0.02 (2,880) | 44, 51 | nothing clear |
| Nickel Zero | inside runs, outside runs | 3rd & short, 1st/2nd & medium | -0.31 ±0.02 (3,200) | 8, 48 | nothing clear |
| Dime Quarters | play action | 3rd & long, 3rd & medium | -0.37 ±0.07 (640) | 46, 55 | inside runs +0.33, outside runs +0.17 |
| Dime 2 Man | screens, inside runs | 3rd & long, 3rd & medium | -0.24 ±0.02 (2,560) | 30, 32 | nothing clear |
| Dime Tampa 2 | deep shots, drop-backs | 3rd & long, 3rd & medium | -0.24 ±0.05 (1,280) | 141, 123 | screens +0.17, outside runs +0.14 |
| Dime Drop Eight | play action | 3rd & medium, 3rd & long, two-minute spot | -0.18 ±0.06 (960) | 61, 81 | nothing clear |
| Dime Prevent | play action, deep shots | two-minute spot, 3rd & long | -0.26 ±0.06 (960) | 67, 90 | screens +0.23, outside runs +0.14 |

- **How it was done, so the numbers can be weighed:** 38 were drawn. Seed 1 was for looking at, on every play. Claims were then set and tried on seed 2, cut back where they failed, and tried again on seeds 3, 4 and 5. A fresh review then found drawing faults (below); they were fixed with the claims left alone (the pinch gave up its goal line claim), and the table is seed 8, after that. All of it is one 32-team league with neutral staffs, so the ± leaves out how much another league would differ.
- **The weakest is Cover 3 Sky**, nothing to speak of on this seed. The same claim on seeds 3, 4, 5 and 8 together is -0.14 ±0.02 over 5,040 snaps, and it was below 0 on all four.
- **"Two-minute spot" is only the spot:** first and ten or second and seven from 45 to 75 yards out. No clock was run and nobody hurried, so what a prevent does to the clock is not measured.
- **Deep shots** are one play, four verticals: the only one an opening book has. **Play action** is two.
- **Boom or bust:** the run blitz gives up twice as many gains of 20 yards as the coordinator does (180 to 89) and the pinch more too (32 to 19), and both still come out well ahead.

- **Found by a fresh review and fixed:** turned over for an offense strong to the left, the run blitzes' unnamed safety stayed where he was (Edge Blitz had nobody deep), Nickel Zero's backers stood on their own tackles, and from one hash the outside corner blitzed in place of the slot corner. A whole defense now hands its jobs over by place across the field (`placedOn`), and a test lines up the men a defense places, and its safeties, both ways from the middle and both hashes.
- **Men it doesn't place follow the engine**, which settles ties by a man's id, not by the side the offense is strong on. So in 12 of the 23 one of them has the other man's job against an offense strong to the left: in Nickel Cover 1 Blitz a different linebacker comes, in 4-3 Cover 3 the other safety has the middle. Both ways round are in the numbers.

## Dropped, because they didn't do what they were drawn for

These drawings weren't kept in the repo, so their numbers (seed 1, 128 to 384 snaps a cell) can't be run again.

- 4-3 Over, a front slid to the strong side against outside runs: +0.01. An eighth man in the box behind Cover 3 did not stop the run either (+0.16 inside): the engine counts a safety in the run fits only on a run blitz. The same look stayed in the book for what it does do, the crossers.
- A goal line front with every man in man coverage: +0.17 on inside runs there. The one in the book has a man in each gap instead.
- A zone blitz from the slot with the end dropping (+0.45 against drop-backs: a linebacker had to run the width of the field to his zone), one from the edge, simulated pressure, a double A-gap blitz (+0.53 against quick throws), a trap blitz (-0.19 on seed 3, -0.04 on seed 5) and a spy.

## What the measuring turned up

- **Man coverage stops the run too well.** Every man defense beats the coordinator on runs, even Dime 2 Man with one linebacker (-0.42 ±0.03 on inside runs), and none has a kind of play it is clearly bad against; every zone but Drop Eight has one. In the snaps watched as traced paths, the man covering a tight end who blocks follows him straight into the hole and nobody blocks him. That is the engine as it plays today, not something this book adds.
- **The engine lines up nickel wrong against an offense strong to the left:** the third corner goes over the tight end, 0.2 yards from a linebacker, and nobody is over the slot receiver. It does so with no defense from this book on the field. Not fixed here: it would move every league game.
- **One was left out for that reason:** Dime 2 Man with a tackle dropped into the middle gave up less on nearly everything (-0.21 ±0.03 a snap over every play on seed 1). Staffs that draw their own may well find it.

## Each staff's share

- **12 of the 23** (`giveStartingBooks`, `src/league/adapt/defense_start.ts`; sizes and weights in `DEFAULT_DEFENSE_START`): one for every situation, at least two for each package, and the rest by its scheme, its men and a seeded taste. In two 32-team leagues every book was different, and two staffs shared between 6 and 7 of their 12 on average.
- **Given once a league** (`DefenseBook.started`): to a new league, or to one part-way when its next offseason asks. A staff keeps what it holds. How they are kept out of play while the switch is off, out of a user's list and out of the room for the ones he draws is [defenses that evolve](defenses_evolve.md)'s, and comes with it.
- **Its men count by package, not by one speed or weight.** I first wrote "heavy tackles for the bear front, fast corners for man" and tested it (`test/realism/defense_men.tune.ts`, since changed: it bends ratings only, so the weight half can't be run again): 16 pounds or 8 points of speed either way helped the defenses that asked for them no more than the ones that didn't (6,000 paired snaps each, all four within one standard error or so). What does tell defenses apart is who is on the field. Every team's men made 12 points better against 12 worse, points a snap (9,200 paired snaps each):

  | men | 4-3 | nickel | dime |
  | --- | --- | --- | --- |
  | corners from the third best on | 0.00 | -0.04 ±0.01 | -0.04 ±0.02 |
  | linebackers from the second best on | -0.08 ±0.02 | -0.05 ±0.01 | -0.04 ±0.01 |

  So a staff leans to the package whose extra men stand highest beside the league's (`packageFits`). Corners' speed helped man coverage a little more than zone (-0.03 ±0.01 against 0.00 ±0.01): a hint, not used.
