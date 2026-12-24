# PL. Playtest the offense

One line per event (ET). Played headless from the real page on a stepped clock, with a scripted thumb that taps catch dots and steers to open grass.

- 21:01 | armed: repo confirmed, rules, orders and queue read, wake-up set.
- 21:31 | found why nobody is caught from behind (list, 1); evidence on PU's #451, which fixes it.
- 21:44 | See the catch: the camera shows the receiver while your pass is in the air (slot `pl`, off by default), PR opened.

## Worst five things
1. **Chasers never tackle from behind.** A safety closes to 1.5 yd, slows, drops back and closes again for 40 to 60 yards, with three more in a line behind him. He runs at where the carrier was up to 394 ms ago. Fixed by PU's #451 (4 of 4 replayed states end in a tackle).
2. **You can't see a deep ball's receiver.** He is off the screen for up to the first half of the flight, sideways and upright, so go up / secure / run is a guess. Fixed by See the catch.
3. **The throw can be for the wrong man.** A tap on one man's dot names the receiver nearest to that spot now (13% of throws, mostly slants): the catch call, "Intended for" and the target stat go to him. `next.qb.placement` (QB2, #446) picks the right man; to check once it is in `in-all_features`.
4. **Deep on the first read is a money play** (four verticals, drive, mesh: 26 to 27 yd a throw against the base defense). TQ has the numbers; CV, MN and PU own the answers.
5. **Words over words.** "STUMBLING!" and "KEPT HIS FEET!" sit on the result line after the whistle, and the moves hint covers the carrier's name upright.

## Questions for J
none
