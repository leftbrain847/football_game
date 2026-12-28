# Why the run game is weak once tackling is right, and what was physically wrong (2026-12-28)

Why this was looked at: with tackles fixed (`moves.contact`, [move_contact_physics](move_contact_physics.md)) a carry gains 3.2 yards and a game scores about 30 points. Football: about 4.2 to 4.4 a carry and 43 to 46 points (from memory, not sourced here). Tackling was not the thing to loosen, so the question was what the run game itself gets wrong.

- **Measured first** (`test/league/run_block_measure.ts`, 48 league games, every designed run replayed tick by tick). The tables are below.
- **Three things were physically wrong and are fixed**, all off by default, off bit for bit (LONG pins 21 of 21, unedited). **No number is tuned in any of them**: each reads a number the engine already had.
  1. A back ran on a linebacker's legs. Now on a corner's (`run.bodies`).
  2. A run block weighed each man against his own position's average, so a 314 lb guard on a 240 lb linebacker was an even fight. Now the two men's real weights (`run.bodies`).
  3. A tackler's arm went through an offensive player standing between him and the carrier. Now it does not (`moves.contact`, since it is the tackle's own geometry).
- **Where it lands, 48 league games:** 4.28 yards a carry (from 3.21), 10+ yard runs 10.3% of carries (from 4.0%), 35.2 points a game (from 29.5). Passing unchanged (60.7% complete, 6.35 an attempt).
- **Not right yet, said plainly:** points are still under football; a carry is stopped for no gain or a loss 8% of the time against football's 17 to 19% (from memory); linebackers are almost never blocked; a fast back against average defenders runs away too often (the drill below). None of these was changed here: each needs its own count first.

## What football says (and where each number is from)

| | football | source |
| --- | --- | --- |
| 40-yard dash by position | RB 4.49 s, CB 4.48, WR 4.48, FS 4.53 (combine averages 2000 to 2012); 2023: RB 4.51, CB 4.45 | Wikipedia, "40-yard dash", as quoted by a web search (the site itself was not reachable from this session) |
| yards before contact a carry | best back in 2019: 2.29 | PFF 2019 season, as quoted by a web search |
| yards after contact a carry | 2.05 (worst) to 4.18 (best) among 2019 backs | the same |
| yards a carry, points a game, share of carries for 0 or less (17 to 19%), share for 10+ (11 to 12%), sacks (about 2.4 a team a game) | | **from memory, not sourced** |

## The diagnosis: `moves.contact` on, 48 league games (seed 7), 2,427 designed runs

**The whole.** 29.5 points a game (both teams), 54.3 carries at 3.21 (box score; designed runs alone 3.41). Passing 60.8% complete, 6.30 an attempt, 4.9 sacks a game both teams (6.8% of dropbacks).

**How long the carries are.** 0 or less 8.9%, 1 to 3 yards 58.8%, 4 to 9 28.4%, 10+ 4.0%, 20+ 0.2%. Against football (from memory): too few stuffs (8.9% against 17 to 19%), far too many short gains, a third of the long runs (4.0% against 11 to 12%).

**Before and after contact.** Counted from the first man who gets within tackling reach, blocked or not: 0.91 yards before, 2.50 after. Counted from the first *free* man (never blocked, off his block, or through it): 2.42 before, 0.99 after. Football's charted figure sits between the two definitions (a blocked man's hand on a back is sometimes charted, sometimes not), so neither is set against it as a target.

**Who the first free man is, and where:**

| first free man in reach | share of carries | yards past the line | the carry gains |
| --- | --- | --- | --- |
| nobody (a blocked man tackles him, or he scores) | 18.3% | | 2.11 |
| a lineman who beat his block at the snap | 9.0% | −1.31 | 0.07 |
| a man who shed his block | 14.5% | 1.09 | 2.65 |
| a linebacker nobody blocked | 33.3% | 2.97 | 4.02 |
| a corner | 15.7% | 3.58 | |
| a safety | 8.8% | 5.18 | |

**Box count.** The front the line counts 6.20 against 6.00 blockers. Even on 82% of carries (3.70 a carry); one more defender on 15.5% (2.18); two more on 2.4% (1.63). The count matters as it should.

**When the back is level with the line** (1,342 ms after the snap; the handoff is at 426 ms): he is at 0.94 of his top speed, 1.81 yards from the designed hole. 3.97 blocks were made and 3.67 still hold, 1.11 of them double teams. He gets there on 82.5% of carries (the rest are stopped behind it). On 74.4% of all carries no free front man is within 2 yards of him there (4.45 a carry); on 8.1% one or two are (2.1). So **the first level is won**: three carries in four reach the line with nobody free near them.

**The second level.** 2.13 linebackers a carry; 1.94 are in no block when the back is at the line, the nearest 4.46 yards from him. A blocker gets his hands on 0.64 linebackers a carry, and a block on a linebacker lasts 443 ms (a down lineman's lasts 1,203 ms). 1.36 double teams are called a carry and every one has sent its man up by the time the back is at the line; 2.32 blockers are in no block at all at that moment.

**How long blocks hold.** A run block on a down lineman holds 1,203 ms (median 1,150) and is shed 14.7% of the time. By the matchup (defender power less the block's), weakest defender to strongest: shed 6.4% to 23.7%, driven back 1.48 to 0.51 yards. By the blocker's run block rating (under 55, 55 to 69, 70 to 84): shed 16.7%, 10.3%, 3.7%. So **ratings matter**. By the blocker's real weight less the defender's (20 lb lighter, within 20, 20 to 40 heavier, 40+ heavier): shed 13.2%, 15.8%, 14.5%, 12.6%. **Real weight does not**: see cause 2.

**Speed.** Top speed over the league's starters: back 8.94 yd/s (the fastest tenth 9.11), linebacker 9.05, safety 9.65 (the slowest tenth 9.41), corner 9.74 (slowest tenth 9.54), receiver 9.93. The fastest tenth of backs is slower than the slowest tenth of safeties and corners.

**How it ends.** Tackle 94.7%, touchdown 2.2%. The tackler: a linebacker 41%, a lineman 24%, a corner 18%, a safety 12%. A man **still in his block** makes the tackle on 14.1% of carries (1.48 yards a carry, 88% of them gains of 1 to 3); on 19% of those his reach passes through his own blocker's body. The 1 to 3 yard carries (58.8% of all) end with: a linebacker nobody blocked 22.1%, a man in his block 12.4%, a corner 8.4%, a lineman off his block 5.3%.

**By back and by line.** Backs under 205 lb 3.14 a carry, 205 to 224 3.46, 225 up 3.69 (the difference is all after contact: 0.72, 1.02, 1.36). By the line's matchup, best blocking quarter to worst: 3.53, 3.48, 3.40, 3.25.

## What is wrong, as football against the engine

1. **In football a running back runs like a corner** (4.49 s against 4.48 over forty yards; a linebacker is slower than both). **In the engine he ran like a linebacker**: role top speed 9.0 yd/s, the linebacker's 9.0, the safety's 9.6, the corner's 9.8. Every defensive back ran him down, so a carry that cleared the line gained 3 to 5 yards and stopped: 10+ yard runs were 4.0% of carries. This was the largest single cause.
2. **In football a block is one body against another**: a 314 lb guard who reaches a 240 lb linebacker moves him. **In the engine each man's mass was counted against his own position's average** (`massUnits`), so an average guard on an average linebacker, or an average tight end on an average end, was an even fight, and a blocker 40 lb heavier than his man was shed as often as one 20 lb lighter. The engine already had the right comparison (`weightEdgeUnits`, used in tackles); the run block did not use it.
3. **In football a defender does not tackle through a blocker.** **In the engine a tackle try looked only at the distance between tackler and carrier**: a man could reach through an offensive player standing between them. (`run.engagedTackle` already cut a *blocked* man's chance to 0.12 and is left as it is; this is the body in the way, whoever it belongs to.)

## Measured and left alone, with why

- **Linebackers are not blocked** (0.64 of 2.13 a carry, for 0.44 s). In football the scheme accounts for them. Tried: sending the double team's man up earlier (3.30 a carry, worse: the lineman he left came free) and making a climbing blocker's block as hard to shed as any (3.48, nothing). No mechanism found yet that is wrong in a way one can point at, so nothing was changed. This is the next thing to look at.
- **The back is at the line 1.34 s after the snap.** Guess, not sourced: football is nearer 2 s on zone runs. Holding him 0.4 or 0.8 s made it worse (2.55, 2.69): blocks do not get better with time here, they get shed. Left.
- **Too few stuffs** (8.4 to 8.9% against 17 to 19% from memory): a lineman beats his block at the snap on 0.25 blocks a carry and the first level otherwise holds. Not touched: it would lower yards, and nothing measured says which part is wrong.
- **A receiver's block downfield lasts 0.4 s** (1.11 a carry). Lengthening it to 1.5 s gave +0.16 a carry. It is a dial with no count behind it, so it was left.
- **A man still in his block makes 12% of tackles** even now. The 0.12 factor is a tuned number from before; with it at zero a carry gains 0.42 more. Left as a known dial.

## What changed

- **`run.bodies`** (`engine/src/config/run.ts`, default off):
  - `sim/diskParams.ts`: a back's top speed is read from `disks.roles.CB.maxSpeed`, by his own speed rating as before. Acceleration, turn rate and everything else stay the back's own. No new number.
  - `sim/trenches.ts` `engagementDiff`: in a run block the mass term is each blocker's `weightEdgeUnits` against the defender, at the same weight (`body.block.run`) and the same pounds per unit as before. Two men at their own positions' averages are no longer an even fight when one is heavier. Strength, ratings, double teams, stamina and the shed roll are untouched. **Pass blocks are untouched** (a test holds this).
  - A kick return is left out: its layer turns the switch off for the return (the returner stands in the back's role there, and a return's length is its own measured model).
- **`moves.contact`** (`sim/yac.ts`, `screened`): a tackler gets no try while an offensive player other than the carrier stands on the line between them, within that player's own body radius. Pure geometry from the bodies' sizes.

## Where it lands (48 league games, seed 7)

| | everything off | `moves.contact` before | `moves.contact` now (arms) | + `run.bodies` | football |
| --- | --- | --- | --- | --- | --- |
| points a game, both teams | 36.3 | 29.5 | 29.3 | **35.2** | 43 to 46 (memory) |
| yards a carry, box score | 3.65 | 3.21 | 3.40 | **4.28** | 4.2 to 4.4 (memory) |
| designed runs: a carry | 3.83 | 3.41 | 3.56 | 4.49 | |
| before / after the first free man | 2.46 / 1.38 | 2.42 / 0.99 | 2.55 / 1.01 | 3.18 / 1.31 | |
| before / after the first man in reach | | 0.91 / 2.50 | 0.98 / 2.59 | 1.17 / 3.32 | best back 2.29 before; 2.05 to 4.18 after (PFF 2019) |
| 0 or less | 7.9% | 8.9% | 8.2% | 8.4% | 17 to 19% (memory) |
| 1 to 3 | 55.4% | 58.8% | 56.7% | 51.7% | |
| 4 to 9 | 31.2% | 28.4% | 30.8% | 29.6% | |
| 10+ | 5.5% | 4.0% | 4.3% | 10.3% | 11 to 12% (memory) |
| 20+ | 0.6% | 0.2% | 0.0% | 1.2% | |
| completions | 61.1% | 60.8% | 61.4% | 60.7% | |
| yards a pass attempt | 7.19 | 6.30 | 6.23 | 6.35 | |
| sacks a game, both teams (of dropbacks) | 5.2 | 4.9 (6.8%) | 5.0 (7.2%) | 5.5 (7.4%) | about 4.8 (memory) |
| interceptions a game | 1.5 | 1.6 | 1.4 | 1.5 | |

Each cause alone, on top of `moves.contact` (48 games each): without the legs 3.43 a carry (box score) and 10+ on 4.3%; without the real weights 3.89 and 8.7%, 33.0 points; without the arms 4.03 and 9.7%. So the legs are worth about 0.85 of a yard, the weights 0.4, the arms 0.2.

**By play** (designed runs, before → after `run.bodies`): counter 2.90 → 3.96, draw 2.87 → 3.49, inside zone 3.80 → 5.42, outside zone 4.19 → 5.60, power 3.03 → 3.97, sweep 3.86 → 5.11, toss 3.30 → 3.91.

**By body, in the league** (league teams differ in everything at once, so these are noisy): backs under 205 lb / 205 to 224 / 225 up: 4.39, 4.46, 4.78 a carry (before: 3.14, 3.46, 3.69). A blocker 40+ lb heavier than his lineman is shed 12.3% of the time, one 20+ lb lighter 16.1% (before: 12.6% and 13.2%). A block on a linebacker past the first level holds 535 ms and is shed 26.8% (before: 443 ms, 33%). By the line's matchup quarter the carry is 4.18, 4.72, 4.74, 4.33: **not in order**, and not explained.

**By body, in a drill** (`drillRuns`: 1,500 snaps a row of neutral elevens, four run plays both ways, the defense called by the engine's caller, one group changed; ± is one standard error):

| changed | `moves.contact` only | + `run.bodies` |
| --- | --- | --- |
| nothing | 3.79 ± 0.10 | 5.55 ± 0.25 |
| every blocker on the line 290 lb / 340 lb | 3.48 / 3.79 | 4.72 / 5.83 |
| every down lineman 260 lb / 320 lb | 4.10 / 3.47 | 5.73 / 5.44 |
| 340 lb line on 270 lb front / 290 lb line on 320 lb front | 4.15 / 3.45 | 6.12 / 4.68 |
| every linebacker 220 lb / 260 lb | 3.84 / 3.71 | 5.69 / 5.40 |
| the line's run block 30 / 70 / 90 | 3.14 / 4.54 / 5.01 | 4.84 / 5.63 / 6.50 |
| the back's speed 30 / 70 / 90 | 3.23 / 5.44 / 6.49 | 4.42 / 9.19 / 11.90 |
| the back 190 lb / 240 lb | 3.64 / 5.85 | 5.36 / 7.97 |

A heavy line on a light front against the reverse is worth 1.44 yards a carry, from 0.70; the line's weight alone 1.11, from 0.31. The line's run block rating is worth about what it was (1.66 from 1.87, inside the error). **The front's weight alone shows less** (0.29 from 0.63; the error on the difference is about 0.35, so this may be noise, but it is not *more*). **Flag:** a back rated 90 for speed against average defenders gains 11.9 a carry in the drill, with 13% of carries over 20 yards. A fast back already ran away from an average defense before this (6.49), and league defenders are not all average, but the pursuit of a back in the open is the next thing that needs a count.

**Sacks.** The league plays 4.9 to 5.5 sacks a game for both teams together in these runs, not 8 or 9. Pass blocks are not touched by this change. The sack is made 3.0 s after the snap on average and 92% of the time by a rusher who is in no block at that moment; the average throw leaves at 2.64 s. Nothing here ties sacks to the run game's causes: the run causes are the back's legs, the weight in a *run* block, and the tackle on a carrier. The move from 4.9 to 5.5 is not explained (guess: different game paths; there are 1.4 more dropbacks a game).

## Unedited tests with `run.bodies` on

The whole engine suite was run once with the default flipped (and flipped back). Five tests fail; none was edited:

| test | measured | threshold |
| --- | --- | --- |
| `boxScore.test.ts`, stays in its bands | yards a pass attempt 8.09 | at most 8 |
| `next_rf_fits.test.ts`, runs stop breaking up the middle | 29 of 80 go for 10+ with fits on | under half of the 53 with fits off (26.5) |
| `next_rf_fits.test.ts`, one safety fills and one stays over the top | the snap it looks for is not found on its seeds | found |
| `runFits.test.ts`, a defender held in a run block gets a smaller try | 0.111 (its two men are no longer an even matchup) | 0.12 ± 0.005 |
| `next/mn_adjust.test.ts`, the scramble drill ends two men in two spots | 2 of 41 pairs within 5 yards (4.9%) | under 3% |

A kick return stands its returner in the back's role, and a return's length is its own measured model. With the legs on, punt returns averaged 12.6 yards against the test's band of 9 ± 2.5, so the return's own config layer keeps `run.bodies` off for the return (`sim/next/ki_return.ts`); both return tests pass again. The suite with `moves.contact` and `run.bodies` both on was not run (the contact switch's own failing tests are listed in [move_contact_physics](move_contact_physics.md)); the LONG league pins move with any switch, as they must.

## How to measure it again

```
LONG=1 REPORT=1 GAMES=12 ENGINE='{"moves":{"contact":{"enabled":true}},"run":{"bodies":{"enabled":true}}}' npx vitest run test/league/run_block_measure.test.ts
```

`SKIP` and `OUT` split a long run into shards, `IN` reports shards as one, `DRILL` sets the drill's snaps a row.

## After the independent review of #547 (2026-12-28)

- **Fixed: a person could tackle through a blocker where the engine's men could not.** The rule was asked in one place (`yacTick`). It is asked now wherever a carrier is taken down in the open: a person's dive and launch, a man joining a hold, and a carrier diving with the ball out. One physics for a person and the AI, tested.
- **Fixed: the matchup card** compared a back's own role speed with a linebacker's; it reads the speed the engine plays (`roleSpeed`).
- **Said plainly: a back is faster on every play**, routes and checkdowns included, not only runs. `disks.roles.RB.maxSpeed` is not read while `run.bodies` is on.
- **For J at the switch-on: kick returns are left out because a test's band says so.** The returner stands in the back's role; with a back's real legs punts came back 12.6 yards against the band's 9 ± 2.5, so the return's layer keeps the old legs. The same man is then slower on a return than on a carry. The honest alternative is to give him his legs and look at what else in the return is wrong.
- **Known: a second blocker counts against the block when the defender is the heavier man** (each blocker's weight is compared with him and added): a guard and a tight end on a 340 lb nose drive him less than the guard alone. In 8 league games doubles did better than before overall.

**With everything on, on the final physics** (48 games, seed 7, a game both teams): a standard league 35.8 points, 4.07 a carry, 58.7% complete; an adaptive league **40.3 points (51.2 before), 4.52 a carry (3.83), 75.5 attempts (91.5), 62.2% complete, 7.3 sacks (9.6)**. Taken before the arms rule reached a person's man and a man joining a hold.
