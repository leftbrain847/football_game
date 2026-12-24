# Lane TQ: balance and exploits

All times ET, 2026-12-23. Newest last. The tools are in `test/realism/next/` (`npm run tune -- test/realism/next/balance` and `.../money`).

- 20:44 | started: repo confirmed, run rules, orders and queue read from `guide-next_setup`, next wake-up 21:14.
- 20:55 | baseline of today's game (engine at 064fe3e, no Next feature); the harness is PR #432.
- 21:04 | #432's fresh review FAILED it, rightly: the scripts read who was X or H mid-play (a late "H" throw on stick went to X), and "no call stops it" was tried without a two-man blitz. Both fixed, tests strengthened (they now fail for each breakage the reviewer listed), and every person number below measured again, except burst (item 4), which the slot bug doesn't touch.
- 21:15 | numbers sent on their PRs: TK #435, DU #431, OL #437, CV #445, CT #440, QB #429, RU #438, MN #433.
- 21:26 | PU #451 measured: deep catches 23.2 to 18.9 yd, your passing 13.9 to 10.1; the second money play is mostly fixed. PS line calls: none always wins. CT #440: "go up" makes a blind deep ball too safe; its next branch costs your passing 0.6 EPA.
- 21:28 | juke mashing found: RU's blocking takes a mashed juke on outside zone from 13.2 to 17.6 yd (RU #438).
- 21:42 | RF, PU and CV merged onto IN's build for measuring (`tq-defense_gathered`, 591e8d35; engine fingerprints hold with all off) and handed to IN (#447).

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
| TK wraps (55001044) | +0.04 ±0.02 | +0.02 ±0.02 | +0.01 ±0.02 | 0.00 ±0.02 | fine; fumbles no higher |
| BC stumble (cd9e5ae7) | +0.04 ±0.02 | +0.03 ±0.02 | +0.03 ±0.01 | +0.01 | fine |
| PS line calls (#436) | +0.01 ±0.02 | -0.02 ±0.04 | 0 | 0 | fine with no call made; calls themselves not tried yet |

**The seven features ready at 21:04 together** (tk bc qb ct du ao wx, `in-all_features` 8e8f64d6, 400 of their passes): 5.05 yd against 5.25 with them off, -0.02 ±0.05. No feature adds more than 0.05 when it is left out. Forcing the unfinished ones on too (OL's pocket, MN's adjusting routes, PS and the rest) makes their passing too easy: 8.3 yd, 70% complete, sacked 2.5%. Don't mark those ready together before OL's fix is in.

## Everything together (`tq-defense_gathered`: IN's build of 21:31 plus RF, PU and CV; the 15 ready features)

| Pro, the same snaps | all off | all on | all on but RF |
| --- | --- | --- | --- |
| you run, thumb only | 8.1 yd | **4.6** | 7.7 |
| you pass, reading the field | 13.9 yd | 8.9 | 8.9 |
| they run, hands off | 4.0 yd | 4.0 | **5.8** |
| they pass, hands off | 5.4 yd, sacked 5.2% | 5.7, 7.3% | 5.7, 7.3% |
| run ladder, Rookie / Pro / All-Pro / Legend / Hall of Fame | 11.9 / 8.1 / 6.6 / 4.7 / 3.8 | 5.7 / 4.6 / 3.6 / 3.5 / 3.2 | 9.6 / 8.6 / 7.2 / 6.1 / 4.8 |

`docs/decisions/run_realism_test.md` holds All-Pro to 5-8 yd and Rookie 2 or more over Pro. With RF, All-Pro is too hard and the levels bunch up; without it, Rookie is only 1.0 over Pro and the computer runs too well (pro average 4.2-4.4). Eight RF settings tried, the best mix reaches 3.9 at All-Pro: it needs its strength tied to the level on your ball, not a knob.

**Money plays left with all on but RF** (200 fresh snaps each):

1. **Mash the juke.** Outside zone 15.8 yd, sweep 13.8, draw 13.9, toss 11.8, against about 8 with no buttons. Every call loses to it; a run blitz holds it closest to even (EPA +0.2 to +0.4). Raising the juke's stamina cost by half or shortening the beat takes off under 1.5 yd. **For BC:** the second juke at the same man, or within a couple of seconds, should mostly fail.
2. **Mesh, the corner route to Z.** 18 to 20 yd, caught 63%. A corner route should beat two-deep zones, but not by this much (EPA about +2.2 against zone, sink and trap, +0.3 against cover 3 and quarters). **For CV:** the deep half gets there late.

The late slant to the slot man, the worst play in today's game, is no longer in the top ten.

## Questions for J

None yet.
