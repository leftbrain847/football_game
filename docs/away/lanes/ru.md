# Lane RU: run blocking

- 20:36 armed: repo confirmed, `ru-lane_start` pushed, first wake-up 21:05.
- 20:37 the guide's branch read (rules, orders, lane RU).
- 20:48 item 9 built on `ru-second_level`: double teams climb, pullers kick out, receivers block downfield. Off by default.
- 21:00 independent review: PASS WITH NITS; every finding fixed (lateral target kept his order, receiver on another man, three missing tests).
- 21:11 found while building item 10: pullers got stuck on the man in front of them, and pulled for a kick-out a tight end already had. Fixed in #438.
- 21:31 item 10 built on `ru-lanes_develop`, reviewed (PASS WITH NITS) and its findings fixed. Opens when #438 merges: no stacking.
- 21:33 this chat's worker restarted once; nothing was lost.
- 21:52 stretch built on `ru-wide_runs`: sweep and toss with a lineman out in front. Reviewed (PASS WITH NITS), findings fixed.
- 21:57 #437 and #449 landed and conflicted with #438 in `trenches.ts`: resolved, pushed. CI restarted; about 150 runs were queued at 21:42.
- 21:59 `ru-lanes_develop` and `ru-wide_runs` are up to date with that and wait their turn; their PR texts are written. `ru-for_all_features` is refreshed for IN.
- 22:05 to 22:36 the workspace was refused three times (the account was at its limit of running sessions). Back at 22:57.
- 23:02 #438: three of its four runs are green; the full one (`app`) still waits, with 351 runs queued. No conflict with `main`.
- 23:02 `ru-for_all_features_2` for IN's last page: `in-all_features` (5710d1f6) plus RU's final version (linemen chase a little less on wide runs, the review's fixes and tests). RU, RF and OL tests, the fingerprint and `test/game/next`: 353 passed, 1 skipped.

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

## With every ready feature on (23:01, `ru-for_all_features_2`, 1,400 runs)

| Yards a carry | All on | Without RU | Without RF |
| --- | --- | --- | --- |
| Engine's back | **4.39** | 5.85 | 6.21 |
| Scripted thumb, run realism 1x | 5.27 | 6.03 | 7.25 |

- The engine's 4.39 sits on the 4.2 to 4.4 pro average the repo uses, and all seven runs are between 3.7 and 5.2. **RU and RF should go on together**: RU alone makes runs too easy (PL and TQ found the same).
- Reading the man at the hole still pays with everything on, but less: 6.95 against 6.42 for always hitting the hole (720 snaps each; by set +0.8, +0.7, +0.1). With RU alone it was +1.1 to +1.8.
- `next.ru.lanes.moveYdsPerS` 2 or 2.6 does not help the read here, so 1.3 stays. That replaces my 21:40 suggestion of 2.
- Extreme bodies (1 to 13 ft, 100 to 1,500 lb, 560 runs, RU alone): nothing breaks, nobody jumps further than with it off.

## Questions for J

- None.
