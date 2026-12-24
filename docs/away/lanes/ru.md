# Lane RU: run blocking

- 20:36 armed: repo confirmed, `ru-lane_start` pushed, first wake-up 21:05.
- 20:37 the guide's branch read (rules, orders, lane RU).
- 20:48 item 9 built on `ru-second_level`: double teams climb, pullers kick out, receivers block downfield. Off by default.
- 21:00 independent review: PASS WITH NITS; every finding fixed (lateral target kept his order, receiver on another man, three missing tests).
- 21:11 found while building item 10: pullers got stuck on the man in front of them, and pulled for a kick-out a tight end already had. Fixed in #438.
- 21:31 item 10 built on `ru-lanes_develop`, reviewed (PASS WITH NITS) and its findings fixed. Opens when #438 merges: no stacking.
- 21:33 this chat's worker restarted once; nothing was lost.

## Numbers (1,400 runs, the seven designed runs, the game screen's path at All-Pro)

| | Off | Item 9 on |
| --- | --- | --- |
| Engine carries: yards a carry | 5.17 | 4.84 |
| Engine: runs for no gain or a loss | 15% | 9% |
| Simple thumb carries, run realism 1x: yards a carry | 5.98 | 6.20 |
| Simple thumb: runs of 10+ | 20% | 21% |
| Double teams that climb to a linebacker, per run | 0.00 | 0.60 |
| Counter, engine carries: yards a carry | 3.26 | 4.42 |
| Power, engine carries: yards a carry | 5.07 | 3.45 |

## Numbers, items 9 and 10 on (same runs)

| | Off | 9 on | 9 and 10 on |
| --- | --- | --- | --- |
| Engine back, all runs: yards a carry | 5.17 | 4.84 | 5.53 |
| Engine back, power | 5.07 | 3.45 | 4.48 |
| Engine back, inside zone | 5.15 | 3.65 | 7.61 |
| Scripted thumb, all runs | 5.98 | 6.20 | 6.18 |
| Thumb that always hits the hole (4 runs, 3 seed sets) | | | 7.03, 7.06, 8.10 |
| Thumb that cuts back when the man at the hole chases | | | 8.86, 8.77, 9.21 |

For TQ and RF: the engine's inside zone is too good with 10 on (runs of 10+ go from 19% to 40%). Its linebackers over-run the bounce; that flow is RF's.

## Questions for J

- None.
