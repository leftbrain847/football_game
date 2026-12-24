# Lane TQ: balance and exploits

All times ET, 2026-12-23. Newest last. The tools are in `test/realism/next/` (`npm run tune -- test/realism/next/balance` and `.../money`).

- 20:44 | started: repo confirmed, run rules, orders and queue read from `guide-next_setup`, next wake-up 21:14.
- 20:55 | baseline of today's game (engine at 064fe3e, no Next feature) measured; the scripted-person harness is on `tq-balance_harness`.

## Baseline (no Next feature on)

**AI v AI, 200 games, franchise lineups:** 25.1 points, 65.8 snaps, 4.38 yd a carry, 64.4% complete, 8.01 yd an attempt, 2.00 sacks, 0.66 interceptions, 39.7% on third down, 17.0 broken tackles. Against `test/realism/realism.test.ts`'s pro averages, points (21–23) and yards an attempt (6.8–7.2) are high, sacks (2.2–2.5) a little low. A beaten move also counts as a broken tackle since 2026-12-17, so that number is not the 6–7 of the engine README.

**A scripted person**, run realism 1×, franchise lineups (840 runs, 960 passes a row; ± is one standard error of the EPA):

| | Pro yd / EPA | All-Pro yd / EPA |
| --- | --- | --- |
| you run (thumb, no moves) | 8.01 / 0.34 ±0.04 | 6.18 / 0.13 ±0.04 |
| you pass (reads in order) | 13.41 / 0.77 ±0.08 | 9.07 / 0.31 ±0.05 |
| they run, hands off | 4.18 / -0.05 | 4.16 / -0.05 |
| they pass, hands off | 5.14 / 0.03 | 5.79 / 0.09 |
| they pass, you run your linebacker at the passer | 2.99 / -0.21, sacked 36% | 3.37 / -0.18, sacked 37% |

The person reads the field exactly and throws on time, so he is a good player, not an average one. Compare rows with each other, not with a pro box score.

## Money plays in today's game (Pro; second set of seeds, 300 snaps each)

1. **The late slot throw.** Slants, hold 2.5 s, throw to the slot man: 31.7 yd, 66% complete, a big play on 62%, sacked 7%. No call stops it (EPA +2.4 to +3.1 against all 11). His slant never ends: he is 12 yd deep at the throw and catches it 24 deep, past the linebackers, with no safety on him. Smash (25.7 yd) and stick (30.0) do the same. Replay: seed 5101, snaps #1, #3, #5. **For CV and MN:** someone has to carry a crosser who keeps going.
2. **Nobody catches him from behind.** On four verticals thrown at 1.3 s, 13 of 16 catches went all the way (seed 11). The throw is fair (40% complete); the run after it isn't. **For CV, TK and AD:** a deep man who keeps his depth.
3. **Your linebacker at the passer from the snap** gets a sack on 36% of dropbacks with no skill. **For DU and OL:** he should be picked up. Rush moves on top of this will make it worse.
4. **Not reachable yet: burst.** Pressed whenever it is ready, it takes a carry from 8 to about 22 yd (toss, outside zone, sweep, inside zone). No control sends it today. **For BC:** don't put the engine's `burst` on a button for a change of pace without a real cost.

## Questions for J

None yet.
