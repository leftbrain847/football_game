# Lane TK log

- 20:35 armed from `guide-next_setup`.
- 20:39 item 1 (wraps, drags, gang tackles) first push: `tk-gang_tackles`.
- 20:57 independent review: pass with nits; all five findings fixed (a dive on a held carrier, out of bounds and whistle spots, blockers taking a holder, drill men who gave up, a hold left on a finished play).
- For AN: the engine now says `wrap` (each man who gets on him) and `tackle.helperIds`; see the TK block in docs/areas/engine.md.
- 20:52 item 2 (wrap or big hit) pushed: `tk-big_hits`, on top of item 1.
- For DU: `bigHit()` in `sim/next/tk_grip.ts` is the landed hit stick; `hitPower()` and `hitAim()` in `tk_hit.ts` say how hard and how true.
- 21:00 item 1 is PR #435.
- 21:12 item 2's independent review: fail (fumbles up a quarter or more, and my note said otherwise from too small a sample). Retuned at ten times the chance, now level; the second man gets the tackle; small men bounce off; styles stay out of careers. A second review follows.
- 21:36 item 2's second review: pass with nits, both fixed.
- 21:38 both numbered items built, so the next-best tackling gap: sacks (`tk-sacks`). Held in the grasp with a moment to throw, and the ball can come out. Before this no sack ever lost the ball.
- 21:44 #435's CI: the area check failed (I had not updated game_screen's notes). Fixed; brought up to date with BC's stumbles (a held man never stumbles, a stumbling one can't drag); retuned on 100 full games, where the first numbers gave the runner half a yard too much.
- 22:11 item 2 brought onto item 1 and BC; wraps and hits retuned together on 100 full games: 4.31 → 4.37 yd a carry.
- 22:15 sacks' independent review: fail when on (a play could be a throw and a sack, a stale wind-up, strip sacks not sacks to house rules, the wrong man credited with the strip). All fixed, each with a test. Second review next.
- 21:56 ankle tackles' independent review: fail (men who would have got there dived and took themselves out, which gave free long runs). Being rebuilt as a last man's last chance.
- 22:21 ankle tackles rebuilt with the words on `tk-heel_dives` (on top of `tk-sacks`). For IN: use this branch for all of TK; `tk-ankle_tackles` and `tk-words` are out of date and give runners free long runs.
- 22:25 sacks' second review: pass with nits, all fixed.
- 22:30 For IN: `tk-gathered_for_in` is `in-all_features` 8abaf02b plus all of TK, conflicts resolved; engine/test/next, test/game/next and the golden pass, except 4 tests in `test/game/next/du_pad.test.ts` that fail on `in-all_features` without it too (for DU).
- 22:32 ankle tackles' second review: pass with nits, all fixed. All of TK is built and reviewed; what's left is CI and merging, in this order: #435, `tk-big_hits`, `tk-sacks`, `tk-heel_dives`.
- 23:06 #435 was green on every run but conflicted with #461 (chained moves); merged main once more.

## Questions
- Q1: how often should a sack cost the ball? Recommendation and default taken: about 1 sack in 9 comes loose, half of those lost (`stripFactor` 5). It is my judgment; TQ may have a sourced number.
