# Lane PD: playtest the defense and the whole game

Item 41. Worst-things list first, log below it, questions at the bottom.

How it is played: whole games through the real `screen.ts`, headless (about 7 s a game): your defense by thumbs, Sim drive, and Watch; every feature off, all on, and each alone. Every snap in the log is replayed and compared bit for bit; score, downs and clock are checked every frame. Then the real page at 390x844 and 844x390, reading the pictures.

## Worst things (ranked)

1. **Quick games never kick.** The computer goes for it on every fourth down (4th & 17 from its own 18): 42 turnovers on downs in 12 games, no punt or field goal ever. Owner: KI (its feature adds kicks for both sides). To check there: Sim drive still never kicks.
2. **Every sack loses exactly 7 yards** (197 of 226; the rest 8). The computer's passer stands at 7 yards and is never moved by the rush. Owners: OL, MQ.
3. **The computer throws when it should run out the clock** (ahead 12-6, 1:24 left, three incompletions). Owner: AO (two-minute drill).
4. Dive then switch in one tick: the wrong man dived and the replay differed. **Fixed, #450.**
5. Held sideways, the quarter card showed only your offense; the defense and the coach were cut off. A turnover on downs after a 4-yard gain had a green banner. "Gain of 10", then "2nd & inches". The score bug said "1st & 10" for the other side while your try waited. **Fixed on `pd-result_words`.**

## Log

- 21:03 | armed: skill loaded, repo confirmed, orders.md read, wake-up booked for 21:32.
- 21:14 | 22 whole games on `in-all_features`: no stuck stage, no bad score, down or clock; every logged snap replays (after #450).
- 21:19 | #450 opened; reviewed (PASS WITH NITS, nits fixed).
- 21:26 | 39 more games, newer build: clean.
- 21:42 | `pd-result_words` pushed, in review here before its PR (CI has 26 PRs waiting).

## Questions

- None.
