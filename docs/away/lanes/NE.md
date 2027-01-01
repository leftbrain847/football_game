# NE: defenses that evolve

- 21:00 ET armed; away-run and ship-pr loaded; push access confirmed; started at 21:00 as ordered.
- 21:12 ET main joined into #801 with no clash, on branch `ne-801_current`; it goes onto #801 once GitHub's machines are free. Every pin it moved still holds. Why it is red, file by file:
  - `league_run`: green now. That was main's own bug, fixed by #811 (lane PB).
  - `ingame` ("a defense that shows one coverage"): **a real gap.** A staff's own book gets half its snaps whatever is in it, so a staff set on one coverage showed it on 43% of snaps, not nearly all. Fixed in the new system's version (`byStyle`), not in #801, whose pins it would move.
  - `defense_design`, "an illegal design is never used": **a real gap**, small: an illegal one handed over also cost the staff its own book. Fixed on main (nothing moves while it is off).
  - `defense_design`, "no design, no layer"; `peek`; `height_value`: they assume a defense with no layers of its own, or one random league coming out one way.
  - `speed`: a defense practices with its own men, and an offense set to Off drafts others. True of plays too (`adaptation_speed.md`).
  - New with today's main: two in `learning_switch` ("classic goes on studying..."). With evolving on in classic, the memory not in use keeps film of every defense, the one in use only of its own.

- 21:24 ET the switch, off: #851. 21:30 a fresh review: pass with nits; fixed the real ones (ideas were practiced against its own offense's plays too; the copying bar went by the offense's speed; wording; more tests).

## For the guide

- `test/game/presentation/top_play.test.ts` ("a new game (Play again) has no top play until it has one") went red once on #851 and once on a dependabot branch tonight. "Play again" draws a random seed (`screen.ts`, `newGame(randomSeed()...)` by the final card's buttons), so now and then the one snap doesn't end the quarter (my reading of it; not reproduced). Nothing to do with either change. It wants a seed of its own in the test or the screen: a change to a test, so not mine to make tonight.

## Questions for J

None yet.
