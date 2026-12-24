# Lane TQ: balance and exploits

All times ET, 2026-12-23. Newest last. The tools are in `test/realism/next/` (`npm run tune -- test/realism/next/balance` and `.../money`).

- 20:44 | started: repo confirmed, run rules, orders and queue read from `guide-next_setup`, next wake-up 21:14.
- 20:55 | baseline of today's game (engine at 064fe3e, no Next feature); the harness is PR #432.
- 21:04 | #432's fresh review FAILED it, rightly: the scripts read who was X or H mid-play (a late "H" throw on stick went to X), and "no call stops it" was tried without a two-man blitz. Both fixed, tests strengthened (they now fail for each breakage the reviewer listed), and every person number below measured again, except burst (item 4), which the slot bug doesn't touch.
- 21:15 | numbers sent on their PRs: TK #435, DU #431, OL #437, CV #445, CT #440, QB #429, RU #438, MN #433.
- 21:26 | PU #451 measured: deep catches 23.2 to 18.9 yd, your passing 13.9 to 10.1; the second money play is mostly fixed. PS line calls: none always wins. CT #440: "go up" makes a blind deep ball too safe; its next branch costs your passing 0.6 EPA.
- 21:28 | juke mashing found: RU's blocking takes a mashed juke on outside zone from 13.2 to 17.6 yd (RU #438).
- 21:42 | RF, PU and CV merged onto IN's build for measuring (`tq-defense_gathered`, 591e8d35; engine fingerprints hold with all off) and handed to IN (#447).
- 22:10 | #432 merged. IN gathered `tq-defense_gathered`. A soak of 3,780 snaps with everything on: none hangs, none breaks, every one replays.
- 22:15 | fixes measured: BC's repeat rule ends juke mashing (#461), RF's ladder now meets both targets (#457), OL's blitz pickup (#464) and OL2's rush (#466) each fix part of the pocket (measured together at 22:25, below). PB's end-around, reverse and jet sweep are too weak, and RPO stick and the back screen have a deep man left alone (#441).
- 22:25 | the next full build (`tq-defense_gathered` d4a0d014: IN's 8abaf02b, RF 19d647cc, OL #464, OL2 #466) measured and handed to IN. #468's first review FAILED it: the worst exploit was missing from the table below and one row wasn't like for like. Fixed, with the pair measured together; the soak now reads every number on every tick, and the new plays too: 3,276 snaps of build 2, none bad.
- 22:40 | MQ #469: holding the stick past its rim (`scramble`) loses yards on 92 to 95% of snaps, in today's game and with MQ on, because the whole coverage leaves its men at once. Moving him with the stick is fine.
- 22:50 | `tq-defense_gathered` d2b93c63 stacks the pieces KI, PT, BZ and PB left for IN on top of build 2.
- 23:00 | full computer games: that build scored 15.2 points a team. OL's `feelYds` is the main lever; my earlier 5 was too much, about 4.25 is right. OL has set 4.15.
- 23:07 | IN's 22:58 build (5de4207c) measured: on target almost everywhere. Results below.
- 23:25 | corrected on #447: my 23:07 search left out PB's new plays, and the newest build (b8337318, all of TK) is a little under target. Also found there: `carrier_strip.test.ts` fails, from a stale line 432 in `game.css`; the one-line fix is in the comment.

## The newest build (b8337318, 23:00; all of TK added)

150 full computer games: 19.1 points a team, 3.88 yd a carry, 6.55 yd an attempt, 5.72 net, 2.39 sacks, 39.1% on third down. A little under target on points, runs and passes. Run ladder 8.1 / 6.1 / 5.3 / 4.5 / 4.2. How much of the drop from the build below is TK and how much is chance is not settled: that one had only 50 games.

## The build before it (IN's `in-all_features` 5de4207c, 22:58; every ready feature on)

| per team per game, 50 full computer games | points | yd a carry | yd an attempt | net yd a dropback | sacks |
| --- | --- | --- | --- | --- | --- |
| today's game (all off) | 23.5 | 4.16 | 7.94 | 7.16 | 1.95 |
| **everything on** | **20.8** | **4.23** | **6.83** | **5.97** | **2.37** |
| pro average (`test/realism/realism.test.ts`) | 21-23 | 4.2-4.4 | 6.8-7.2 | about 6 | 2.2-2.5 |

| a scripted person at Pro | today's game | everything on |
| --- | --- | --- |
| you run, thumb only | 8.1 yd | 6.9 yd |
| you pass, reading the field | 13.9 yd | 8.1 yd |
| best single passing habit found | 33.5 yd (late slant) | 17.0 yd (PB's back screen thrown deep to Z); 16.5 on today's plays (mesh to X at 1.4 s) |
| best mashed button on a run | 12.6 yd (juke) | none in the top eight; a timed juke gains 9 to 11 |
| you steer a linebacker at the passer | sacked 10% | sacked 13% |
| run ladder, Rookie / Pro / All-Pro / Legend / Hall of Fame | 11.9 / 8.1 / 6.6 / 4.7 / 3.8 | 8.2 / 6.2 / 5.4 / 4.5 / 4.3 |

All-Pro is inside its 5-8 band. Rookie is 1.9 over Pro (target 2, each number about ±0.4). A soak of 2,340 snaps found none that hangs, breaks or fails to replay.

**Still open:** PB's new plays thrown deep (back screen 17.0 yd, RPO stick 15.4, tight end screen 15.1) and its jet sweep and end-around (0.2 and 0.4 yd); deep throws against two-deep zones (four verticals, smash; for CV), the `scramble` trap (MQ), and computer passing against a person who leaves the rush alone (4.9 yd, a little low). Numbers only: nobody in this lane looked at the pictures.

## Baseline (no Next feature on)

**AI v AI, 200 games, franchise lineups:** 25.1 points, 65.8 snaps, 4.38 yd a carry, 64.4% complete, 8.01 yd an attempt, 2.00 sacks, 0.66 interceptions, 39.7% on third down, 17.0 broken tackles. Against `test/realism/realism.test.ts`'s pro averages, points (21-23) and yards an attempt (6.8-7.2) are high, sacks (2.2-2.5) a little low. A beaten move also counts as a broken tackle since 2026-12-17, so that number is not the 6-7 of the engine README.

**A scripted person at Pro**, run realism 1x, franchise lineups (420 runs, 480 passes a row; ± is one standard error of the EPA):

| | yd | EPA | |
| --- | --- | --- | --- |
| you run (thumb, no moves) | 8.07 | 0.35 ±0.06 | 13% lose yards |
| you pass (the play's reads in order) | 13.94 | 0.78 ±0.11 | 58.8% complete, 22.7% go 20+ |
| they run / pass, hands off | 4.01 / 5.38 | -0.10 / 0.09 | sacked 5.2% |
| they pass, you only steer the linebacker at the passer | 7.01 | 0.21 ±0.07 | sacked 10.2% |
| the same, with the button too | 3.43 | -0.18 ±0.07 | sacked 34.4% |

What the scripts are not: average players. They read the field exactly and press on the first tick they can. Situations are downs 1-3 from the 20 to the 85; the AI's defense is the engine's coordinator, not a franchise's own staff. Compare rows with each other, not with a pro box score.

## Money plays in today's game (Pro; 250 snaps each, other situations and seeds than the search)

1. **The late throw to a man still running.** Slants, hold 2.5 s, throw to the slot man (his slant never ends: about 12 yd deep at the throw, 24 at the catch): 33.5 yd a snap, 69% complete, sacked 10%. Stick to X (also a slant) 29.4 yd, smash to the slot man (a corner route) 29.1 yd. All eleven coverages with 0 or 1 blitzer lose to them (EPA +0.7 to +3.3). **Two blitzers stop them cold** (about -0.9), but the engine's coordinator never sends two. CV's zones (#445) cut them to 22, 11 and 14 yd (150 snaps each, `tryout.tune.ts` on that branch). **For AD:** a two-man blitz should be on the menu against a passer who keeps holding it.
2. **Deep catches go all the way.** Four verticals thrown to X at 1.4 s: caught 46% of the time, 22.2 yd a snap (to Z, 41% and 19.0 yd, the reviewer's run). In a look at 40 snaps, 13 of 16 catches were touchdowns; the reviewer counted 13 of 15 for X, 13 of 17 for Z, 7 of 14 for H, 0 of 22 for Y. The throw is fair, the run after it isn't. **For PU and CV:** a deep man who keeps his depth.
3. **The dive button on the passer.** Take your linebacker at the passer from the snap and press as soon as it lights: sacked 34%, against 10% without the button and 5% hands off. A real thumb is slower, so expect somewhere between. **For DU and OL.**
4. **Not reachable today: burst.** (300 snaps, the 20:51 hunt, same situations as its search.) Pressed whenever it is ready it takes a carry from 8 to about 22 yd (toss, outside zone, sweep, inside zone). No control on the game screen sends it. **For BC:** don't put the engine's `burst` on a button without a real cost.

## What each feature does alone (change in EPA a snap; the "they" columns are hands off)

| feature | you run | you pass | they run | they pass | verdict |
| --- | --- | --- | --- | --- | --- |
| OL pocket (fc65558c) | -0.02 | -0.14 ±0.15 | +0.02 | **+0.22 ±0.08** | a steered linebacker gets **30%** sacks (10% off): tune |
| CV match (df7ad7d2) | -0.07 ±0.03 | -0.06 ±0.09 | -0.02 | +0.09 ±0.06 | fixes money play 1; slants still 22 yd |
| CT catch types (a3892c52) | 0 | **-0.35 ±0.07** | 0 | +0.01 | "always run" beats every other pick: tune |
| QB accuracy (01fa92a2) | 0 | -0.02 ±0.04 | 0 | -0.08 ±0.04 | fine |
| RU second level (4241f4f6) | -0.04 ±0.06 | 0 | +0.11 ±0.05 | 0 | fine, 4.6 yd for them |
| MN press (#433) | 0.00 | -0.05 ±0.07 | 0.00 | -0.04 ±0.03 | fine |
| DU rush moves (33d6e754) | 0 | 0 | 0 | 0 | mashing a named move earns nothing over steering a lineman (sacked 13-15% v 11%, 5% hands off); the one button drops from 27% sacks to 13% |
| TK big hits (6a1cb20a) | +0.03 ±0.02 | +0.01 ±0.03 | +0.03 ±0.02 | +0.02 ±0.01 | fine |
| TK wraps (55001044) | +0.04 ±0.02 | +0.02 ±0.02 | +0.01 ±0.02 | 0.00 ±0.02 | fine |
| BC stumble (cd9e5ae7) | +0.04 ±0.02 | +0.03 ±0.02 | +0.03 ±0.01 | +0.01 | fine |
| PS line calls (#436) | +0.01 ±0.02 | -0.02 ±0.04 | 0 | 0 | fine with no call made. One call on every snap: none wins; guessing the shift wrong costs +0.13 ±0.05 on their runs |

**The seven features ready at 21:04 together** (tk bc qb ct du ao wx, `in-all_features` 8e8f64d6, 400 of their passes): 5.05 yd against 5.25 with them off, -0.02 ±0.05. No feature adds more than 0.05 when it is left out. Forcing the unfinished ones on too (OL's pocket, MN's adjusting routes, PS and the rest) makes their passing too easy: 8.3 yd, 70% complete, sacked 2.5%. Don't mark those ready together before OL's fix is in.

## Everything together, earlier builds

Pro, the same snaps (420 runs, 480 passes a row; sacks with `feelYds` 5 are from 600). Build 1 is `tq-defense_gathered` at 17909023 (IN's 21:42 build plus RF's second version, BC's chained moves, PU and CV). Build 2 is d4a0d014 (IN's 22:08 build plus RF 19d647cc, OL #464, OL2 #466). Every ready feature on.

| | all off | build 1 | build 2 | build 2, `next.ol.pocket.edge.feelYds` 5 (4 now) |
| --- | --- | --- | --- | --- |
| you run, thumb only | 8.1 yd | 5.2 | 5.6 | |
| you pass, reading the field | 13.9 yd | 9.0 | 9.2 | |
| they run, hands off | 4.0 yd | 3.6 | 3.2 | |
| they pass, hands off | 5.4 yd, sacked 5.2% | 5.5, 7.3% | 5.0, **11.0%** | 5.8, 6.5% |
| ladder, Rookie / Pro / All-Pro / Legend / Hall of Fame | 11.9 / 8.1 / 6.6 / 4.7 / 3.8 | 6.7 / 5.6 / 4.7 / 3.6 / 3.1 | 6.6 / 5.1 / 5.0 / 3.9 / 3.3 | |

`docs/decisions/run_realism_test.md` holds All-Pro to 5-8 yd and Rookie 2 or more over Pro. Build 2 is at the bottom edge of the first (each number is about ±0.4) and misses the second at 1.5. RF alone meets both (9.4 / 6.3 / 6.0 / 4.4 / 4.2), so the other features take the rest.

**Where each money play stands** (worst first; "alone" = measured with only that feature on)

| money play | today's game | now |
| --- | --- | --- |
| linebacker driven at the passer, button on the first possible tick (no thumb is that quick) | sacked 34% | **45% in build 1**, 21% in build 2, 19% with `feelYds` 5 |
| the same with only the stick, or a 250 ms thumb | sacked 10 to 12% | 20 to 27% in build 1, 16 to 17% in build 2, 7 to 8% with `feelYds` 5 |
| RPO stick pulled, thrown deep; back screen thrown deep | new plays | 18 to 19 yd in build 1 plus PB: open, for PB |
| mesh, the corner route to Z, against the coordinator's mix of calls | 21.6 yd | 18 to 20 yd (build 1 without RF): open, for CV. It feeds on two-deep zones (EPA about +2.2 there, +0.3 against cover 3) |
| late slant to the slot man | 33 yd | out of the top ten (build 1 without RF) |
| deep catches going all the way | 23 yd a snap | 19 with PU alone |
| juke mashed on outside zone | 12.6 yd | 7.8 with BC's repeat rule alone; a timed one still gains 9.9 |

## Questions for J

None yet.
