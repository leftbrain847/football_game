# PL. Playtest the offense

One line per event (ET). Played headless from the real page on a stepped clock, with a scripted thumb that taps catch dots and steers to open grass.

- 21:01 | armed: repo confirmed, rules, orders and queue read, wake-up set.
- 21:31 | found why nobody is caught from behind (list, 1); evidence on PU's #451, which fixes it.
- 21:44 | See the catch: the camera shows the receiver while your pass is in the air (slot `pl`, off by default), PR opened.
- 21:55 | tries were announced as "No gain" and "4th & Goal": fixed, #460.
- 22:07 | sideways, the Carrier row took half the screen on every franchise run: a strip now, #465, held for J's look.
- 22:12 | numbers to RU (#438), CV (#445) and PU (#451) as PR comments.
- 22:22 | words over words and over the thumbs after the whistle: fixed, #470.
- 22:26 | everything of PL's settled for IN on `pl-for_all_features`.
- 22:40 | 68 plays of quick and franchise games on everything gathered, both ways up: no page error, no play without a whistle. No game was played to its end.
- 23:04 | the line's hint ("tap to pitch it") stayed up for a whole run from your third carry on: fixed in #470.
- 23:09 | settled again on `in-all_features` at 23:00 and played: 50 more plays since 22:40, snow included, both ways up, no page error.
- 23:14 | last measure, same thumb, Pro, base call: runs 15.7 yd with everything off, 9.9 with everything on (`pu` included); passes 26.7 and 15.5. Still too good: counter 19, sweep 19, draw 16, stick 28, four verticals 32, back screen 25 (its clear-out go ball).

## Worst five things
1. **Chasers never tackle from behind.** A safety closes to 1.5 yd, slows, drops back and closes again for 40 to 60 yards, with three more in a line behind him. He runs at where the carrier was up to 394 ms ago. Fixed by PU's #451 (4 of 4 replayed states end in a tackle). In `in-all_features` since about 22:55.
2. **The go ball up the sideline into two-deep.** Lit from 1.25 s, 26 yd downfield, caught more than half the time: mesh, stick, four verticals and the back screen's clear-out all have it. With everything on it is still about 20 yd a call. CV has the seeds (#445).
3. **You can't see a deep ball's receiver** for up to the first half of the flight, so go up / secure / run is a guess. Fixed by See the catch (#456).
4. **Sweep is too good in a real game.** 8.4 yd a carry over 19 franchise carries (small sample) at the default level (Pro). My thumb on the engine agrees: with everything on, counter (18.6) and sweep (17.8) are the runs that break. Seeds are on RF's PR.
5. **Fixed in the gathered build: the throw could be for the wrong man.** A tap on one man's dot named the receiver nearest to that spot now (13% of throws). CT and QB2 both fix it: none wrong with everything gathered at 23:00.

**Balance**, my thumb steering (it sees the whole field, so compare, don't read as averages), Pro, base call, gathered at 22:08 plus `pu`: runs 15.9 yd with everything off, 20.1 with `ru` alone, 8.5 with `ru` and `rf`, 10.2 with everything. Passes 26.0 off, 30.1 with `cv` alone, 15.2 with `pu` alone, 16.2 with everything. So `ru` and `rf` belong on together, and `pu` matters most.

My first tables on #438 and #445 (22:00 to 22:12) had the engine running the carrier by mistake; corrected there at 22:50.

## Questions for J
none
