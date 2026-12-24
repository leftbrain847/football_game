# Lane PD: playtest the defense and the whole game

Item 41. Worst-things list first, log below it, questions at the bottom.

How it was played: whole games through the real `screen.ts`, headless (about 7 s a game): your defense by thumbs, Sim drive, and Watch; every feature off, all on, and each ready one alone; season games on the league's stepper, home and away, overtime and house rules. Every snap in the log is replayed and compared bit for bit; score, downs and clock are checked every frame. Then the real page at 390x844 and 844x390, reading the pictures: pickers, kicks, tries, quarter cards, the last two minutes, the final, replays, and two random players mashing for four minutes. More than 100 whole games in all. The game tester itself is not committed.

## Worst things (ranked)

1. **Every sack loses exactly 7 yards** (about 9 in 10), and the computer's scrambles run sideways and lose 5. Owner: MQ (#469). PD's own version (#467) is withdrawn; its numbers and the two parts worth taking are in a comment on #469.
2. **Steer a linebacker at the passer and press as it lights: a sack 1 time in 3** (34% of 1,500 dropbacks; 42% with the pocket on). TQ found it too. Owners: DU, OL.
3. **Quick games never kick** with Kicking off: every fourth down is a go. With it on, both teams punt and kick, but **Sim drive still never does**, and nobody kicks before fourth down as a half runs out. Owners: KI (note on #453), AO (`ao-end_of_half`).
4. **The computer throws when it should run out the clock** (ahead 12-6, 1:24 left, three incompletions; feature off). Owner: AO.
5. **The hint before your snap covers the field held sideways** ("Four verticals, Tap HIKE, flick a receiver for a hot route, flick your line to slide it, tap the linebacker..."): two lines across the whole screen. Owner: PS.

## Fixed by this lane

- #450 (merged) and #476: a dive pressed just before a switch was made by the wrong man, and the snap replayed as a different play.
- #458: banner colors, "Gain of 10" on 2nd & inches, tries told as "No gain", the score bug during a try, the quarter card and the hint held sideways, sacks and incompletions in the play-by-play. Overlaps #460 (PL) on the try words: PL's wording wins, whichever merges second gives way.

## Log

- 21:03 | armed: skill loaded, repo confirmed, orders.md read, wake-up booked for 21:32.
- 21:14 | 22 whole games on `in-all_features`: no stuck stage, no bad score, down or clock.
- 21:19 | #450 opened; reviewed. 21:48 | #458 opened; reviewed.
- 22:10 | #467 opened (the passer's feet) in lane MQ's empty slot. 22:40 | MQ had armed at 22:04 and built the same: #467 closed, findings handed over.
- 22:28 | #458 failed CI on a test that reads `screen.ts`; the cause was a line of mine in the wrong place. Fixed, reviewed twice more, PASS on b29f23e0.
- 22:36 | #450 merged, every run green.
- 22:50 | #450 broke DU's pad on the all-features build (switch, then press in one tick). Fixed in #476, reviewed, 34,000 fuzzed ticks.
- 23:00 | `pd-for_all_features`: the all-features build with #450, #458 and #476 in, conflicts settled. Notes left for PT on tests that will fail when its later branches open.
- 23:08 | last round: 24 games, all clean.
- 23:12 | open: #458 and #476, both reviewed, both waiting for CI (336 runs queued). No new item from here.

## Questions

- None.
