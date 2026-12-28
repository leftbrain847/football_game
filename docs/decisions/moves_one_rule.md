# One move for a person and the computer, and what the switch-on needs (2026-12-28)

J, 2026-12-28: "a person's moves and the computer's stay identical for now. Same odds, no bonus for a person." Everything here is behind the switches that go on together (`moves.contact`, `moves.ai.ev`, `run.bodies`), **all still off**; off, every game is bit for bit what it was (LONG pins 21 of 21). Follows [move_contact_physics](move_contact_physics.md), [chooser_reach](chooser_reach.md) and [run_blocking](run_blocking.md).

## Why a well-timed move did not beat no move

Two causes, both in the engine, neither the timing cue. No number was added.

- **A move started from the wrong odds.** Its odds start from how often this man's tackle fails anyway, and that counted only the plain miss (about 5%). His clips, dives, big hits and bad angles fail too: about 18 to 20% in all. So a move began behind standing still, and a held move is a certain tackle. `tackleHolds` (`sim/yac.ts`) now counts every way a try fails; against counted tries at tackling 30, 50 and 70 it is within 3 standard errors.
- **A stiff-arm could only lose by the angle.** Its angle term took away for a man square in front and never gave for a man at the side, which is what a stiff-arm is for (`angleTerm`, `sim/moves.ts`).

First try fails, %, league engine settings, a person's input, 600 tries a row (`test/league/moves_at_contact.test.ts` holds the relationships):

| even men | well timed | late |
| --- | --- | --- |
| no move | 8.4 ± 1.4 | |
| juke | 32.3 ± 2.3 | 0 |
| spin | 30.6 | 26.4 |
| stiff-arm | 21.7 | 17.1 |
| truck | 27.8 | 22.7 |
| hurdle | 21.4 | 9.9 |

| | no move | truck | stiff-arm |
| --- | --- | --- | --- |
| 235 lb back on a corner | 8.6 | 60.8 | 44.2 |
| 190 lb back on a corner | 17.2 | 34.8 | 30.3 |
| 235 lb back on a 245 lb linebacker | 6.9 | 27.8 | 23.5 |
| 190 lb back on that linebacker | 13.7 | 5.1 | 13.5 |

## The cue, and one physics

- `moveCue` (`src/game/moves.ts`) counts a juke's hop: it lights when a move sent now would work, by kind. A beaten man is laid down for his real time out (`outMs` on the move event), not the move's fixed `beatMs`.
- `engine/test/moveParity.test.ts`: for all five moves, the same carrier, tackler, contact and timing give the same chance and the same result whether the input is a person's or the computer's (as shipped, at contact, and with every feature on).
- **One difference remains, from before and shipped on:** `yac.tackleAngle.scope: 'person'` gives tacklers a shorter reach and a lower chance against a carrier a person drives. It is a bonus for a person in the tackle, not the move. Not changed; J's call.

## The carrier's table

- **Which table (the open question of the #548 review):** both fitted on leagues 4242 and 2027, scored on five leagues neither had seen (77,535 decisions). Points a decision: shipped +0.0032 ± 0.0013, twelve cells +0.0050 ± 0.0020, difference +0.0018 ± 0.0016. Within error: **the shipped one stays**.
- **Re-measured on the odds above** by the same method (4242 and 2027, 30,686 decisions). On leagues 99 and 555 (31,417 decisions): predicted +0.017 and +0.014 a decision, measured +0.010 ± 0.005 and +0.018 ± 0.005; together **+0.014 ± 0.003**. The moves pay.
- By kind, points a move: truck +0.15 ± 0.04, spin +0.20 ± 0.07, juke +0.035 ± 0.016, stiff-arm +0.026 ± 0.011, hurdle −0.01 ± 0.02. He now moves on four in ten decisions.

## Kick returns

The returner has his real legs (the exemption is gone). What else was wrong: a punt's cover men ran at 0.9 of their own speed (`returns.punt.pursuit.speedShare`), set against a returner on slow legs; a kickoff's never did. With `run.bodies` they run at their own. 1,500 punts, all three switches on: 10.1 yards with the old legs, 11.7 with only the returner's real, **9.9 ± 0.2** with both. The band (9 ± 2.5) is unchanged. A cover man still breaks down to 0.7 inside 10 yards; without that, 7.8.

## 48 league games on the final physics (seed 7, a game, both teams)

| | points | complete | intercepted | a carry | sacks | moves |
| --- | --- | --- | --- | --- | --- | --- |
| standard, everything off | 38.2 | 60.9% | | 3.63 | | |
| standard, carriers | 39.7 | 60.3% | 2.46% | 4.32 | 8.7 | 45.9 |
| standard, carriers and AI defenders | 37.5 | 55.0% | 2.68% | 4.38 | 8.5 | |
| adaptive, everything off | 51.2 | 61.3% | | 3.83 | 9.6 | |
| adaptive, carriers | 41.1 | 61.1% | 2.41% | 4.35 | 9.1 | 41.9 |
| adaptive, carriers and AI defenders | 40.7 | 61.1% | 1.92% | 4.48 | 8.5 | |

Carriers first: AI defenders still take a standard league under 60% complete. Of the 46 moves, 25 are stiff-arms (3.8 with everything off), 22% of which beat their man; that is what the points say, and it will be seen on screen.

