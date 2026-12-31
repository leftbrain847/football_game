# The defenses a staff starts with

- **J, 2026-12-30:** "Yes I want the defensive adaptations and approve your recommendations (below)". The first of them: "Start with a real book of defenses." Offenses open with about 20 plays; a computer team held no defense of its own at all.
- **Off** with the rest of [defenses that evolve](defenses_evolve.md) (`DEFAULT_DEFENSE_EVO.enabled`): the book is data, and no game reads it until then.

## What it is

- **23 whole defenses** (`BASE_DEFENSES`, `src/league/adapt/defense_base.ts`), each a `DefenseDesign`: its men, its front, who rushes and the coverage. The same shape a user draws, so the book can be shown beside his own with nothing converted.
- **Each says what it is for** as data (`answers`): situations (`DEFENSE_MOMENTS`: a staff's own situation keys, the goal line and two-minute) and kinds of play (`playKindOf`, `src/league/adapt/play_kinds.ts`, read off what the play does, never its name).
- **Legal** by the check a user's design goes through. With fewer or more men a side the spots and jobs go to the men there are (`defenseFor`; tried with 7, 9, 10 and 12), and a game without a package has no defense that needs it.
- **Nobody is told to guard a man by his id:** who that is changes with the offense's formation.

## Does each do what it says?

Measured in the engine as league games play it, on paired snaps: same teams, play, spot, side and luck, once with the defense and once with what the engine's own coordinator calls there. Points a snap (expected points), below 0 is fewer given up; ± is one standard error.

`CLAIMS=1 N=160 SEED=5 npm run tune -- test/realism/defense_base`: only the plays and situations each one claims, on snaps nobody had looked at when the claims were settled. The last column is from every play on normal downs (`N=16 SEED=6`): the kinds of play it is clearly worse than the coordinator against (more than 2.5 standard errors).

| Defense | For | When | Points a snap | 20+ yard gains, with it and without | Worst at |
| --- | --- | --- | --- | --- | --- |
| 4-3 Cover 3 | deep shots | 1st/2nd & long, 3rd & long, two-minute | -0.29 ±0.09 (480) | 48, 63 | nothing clear |
| 4-3 Cover 3 Sky | drop-backs | 1st/2nd & long, 1st/2nd & medium | -0.17 ±0.05 (960) | 75, 74 | inside runs +0.24, options +0.23 |
| 4-3 Run Blitz | inside runs, outside runs, options | 1st/2nd & medium, 3rd & short | -0.23 ±0.02 (4,160) | 163, 88 | nothing clear |
| 4-3 Edge Blitz | outside runs | 1st/2nd & medium, 3rd & short | -0.35 ±0.02 (1,920) | 18, 22 | nothing clear |
| 4-3 Pinch | inside runs | 3rd & short, goal line | -0.34 ±0.04 (1,280) | 55, 16 | nothing clear |
| Bear Front | outside runs, screens | 1st/2nd & medium, 1st/2nd & long | -0.11 ±0.02 (3,200) | 49, 54 | nothing clear |
| Goal Line | inside runs, outside runs, options | goal line | -0.42 ±0.03 (2,080) | 0, 0 | nothing clear |
| Nickel Cover 2 | quick throws | 3rd & medium, 3rd & long | -0.24 ±0.06 (960) | 78, 54 | inside runs +0.27, outside runs +0.11 |
| Nickel Tampa 2 | drop-backs | 3rd & long, goal line | -0.22 ±0.06 (960) | 52, 49 | nothing clear |
| Nickel Cover 2 Trap | quick throws, options | 1st/2nd & medium, 3rd & medium, 3rd & short | -0.17 ±0.03 (2,880) | 158, 128 | inside runs +0.30, outside runs +0.17 |
| Nickel Quarters | play action | 1st/2nd & medium, 3rd & long | -0.23 ±0.06 (640) | 30, 35 | inside runs +0.27 |
| Nickel Quarters Poach | play action | 3rd & long, 3rd & medium | -0.29 ±0.07 (640) | 43, 45 | inside runs +0.19 |
| Nickel Cover 2 Sink | drop-backs | 3rd & long, 3rd & medium | -0.11 ±0.06 (960) | 99, 84 | inside runs +0.23, outside runs +0.15 |
| Nickel Robber | inside runs, outside runs | 1st/2nd & short, 1st/2nd & long | -0.19 ±0.02 (3,200) | 23, 75 | nothing clear |
| Nickel Cover 1 Blitz | inside runs, outside runs | 3rd & medium, 1st/2nd & short | -0.12 ±0.02 (3,200) | 49, 67 | nothing clear |
| Nickel Slot Fire | play action | 1st/2nd & medium, 3rd & medium, 3rd & long | -0.51 ±0.06 (960) | 40, 60 | inside runs +0.26, options +0.20 |
| Nickel Slot Blitz | options, outside runs | 1st/2nd & medium, 3rd & medium | -0.17 ±0.02 (2,880) | 40, 61 | nothing clear |
| Nickel Zero | inside runs, outside runs | 3rd & short, 1st/2nd & medium | -0.25 ±0.02 (3,200) | 26, 48 | nothing clear |
| Dime Quarters | play action | 3rd & long, 3rd & medium | -0.41 ±0.07 (640) | 41, 45 | inside runs +0.26, options +0.26 |
| Dime 2 Man | screens, inside runs | 3rd & long, 3rd & medium | -0.28 ±0.02 (2,560) | 27, 44 | nothing clear |
| Dime Tampa 2 | deep shots, drop-backs | 3rd & long, 3rd & medium | -0.24 ±0.06 (1,280) | 129, 131 | outside runs +0.14, screens +0.13 |
| Dime Drop Eight | play action | 3rd & medium, 3rd & long, two-minute | -0.25 ±0.06 (960) | 66, 72 | outside runs +0.12 |
| Dime Prevent | play action, deep shots | two-minute, 3rd & long | -0.35 ±0.06 (960) | 71, 90 | inside runs +0.14, outside runs +0.13 |

- **How it was done, so the numbers can be weighed:** 38 were drawn. Seed 1 was for looking at, on every play. Claims were then set and tried on seed 2, cut back where they failed, tried again on seeds 3 and 4, and the table is seed 5.
- **The weakest is the sink:** 1.8 standard errors here. The same claim on seeds 2, 3 and 5 together is -0.15 ±0.04 over 1,920 snaps, and it was below 0 on all three.
- **Deep shots** are one play, four verticals: the only one an opening book has. **Play action** is two.
- **Boom or bust:** the run blitz and the pinch give up about twice and three times as many 20-yard runs as the coordinator does, and still come out well ahead.

## Dropped, because they didn't do what they were drawn for

- 4-3 Over, a front slid to the strong side against outside runs: +0.01. An eighth man in the box behind Cover 3 did not stop the run either (+0.16 inside): the engine counts a safety in the run fits only on a run blitz. The same look stayed in the book for what it does do, the crossers.
- A goal line front with every man in man coverage: +0.17 on inside runs there. The one in the book has a man in each gap instead.
- A zone blitz from the slot with the end dropping (+0.45 against drop-backs: a linebacker had to run the width of the field to his zone), one from the edge, simulated pressure, a double A-gap blitz (+0.53 against quick throws), a trap blitz (-0.19 on seed 3, -0.04 on seed 5) and a spy.

## What the measuring turned up

- **Man coverage stops the run too well.** Every man defense beats the coordinator on runs, even Dime 2 Man with five in the box (-0.43 ±0.03 on inside runs), and none has a kind of play it is clearly bad against, while most zones do. On film (22 traced paths a snap) the man covering a tight end who blocks follows him straight into the hole, and nobody blocks him. That is how the engine plays today, not a rule of this book.
- **One was left out for that reason:** Dime 2 Man with a tackle dropped into the middle gave up less on nearly everything (-0.21 ±0.03 a snap over every play). Staffs that draw their own will find it.
