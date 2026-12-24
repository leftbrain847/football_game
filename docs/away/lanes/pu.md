# Lane PU log

- 21:05 | armed: skill loaded, rules, orders and queue read; first item started.
- 21:20 | item 32 (team pursuit) built and measured on `pu-team_pursuit`, off by default.
- 21:25 | PR #451 opened. Independent review: pass with nits. All six fixed: the last man now really gives ground at the shipped numbers, nobody changes jobs for a cut before he has seen it, 9 more tests, the balance table names each scripted thumb.
- 21:30 | TQ's money play 2 (deep catches go all the way): with this on, 81% -> 35% of four-verticals catches to X score. The rest is depth in coverage (CV).
- 21:55 | #451: the front keeps its own rules until the ball is past the line (engine runs for nothing back to 13%).
- 22:06 | `pu-carrier_vision` built and reviewed (pass with nits, all fixed): engine-run carriers read the chase and cut back. Its PR waits for #451 (no stacking).
- 22:20 | `pu-for_all_features`: both, merged onto `in-all_features` (471 tests pass). With every feature on, adding pu changes: engine runs 4.9 -> 5.6 a carry, a plain thumb 7.0 -> 7.0, a skilled one 9.1 -> 10.0, passes 10.4 -> 10.7 a catch (420 runs, 258 catches, All-Pro).
- 22:25 | `pu-over_the_top` built: late men on a deep ball run to where the receiver will be after the catch. Its PR follows the vision one.
- 22:28 | second and third reviews done, all findings fixed (sidelines alike, men on his heels, end-zone balls played by everyone). `pu-for_all_features` refreshed on the gathered build with run fits: a man with a fit does that first.
- 23:50 | RF2's finding fixed in #451: within 5 yards a defender goes for where the carrier is now. Every feature on, Pro, 420 runs, pu off -> on: plain thumb 6.1 -> 5.8 (was 6.4), skilled 8.3 -> 8.1 (was 8.4). Main merged in (#445 conflicted).

## Questions

None yet.
