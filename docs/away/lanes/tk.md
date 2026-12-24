# Lane TK log

- 20:35 armed from `guide-next_setup`.
- 20:39 item 1 (wraps, drags, gang tackles) first push: `tk-gang_tackles`.
- 20:57 independent review: pass with nits; all five findings fixed (a dive on a held carrier, out of bounds and whistle spots, blockers taking a holder, drill men who gave up, a hold left on a finished play).
- For AN: the engine now says `wrap` (each man who gets on him) and `tackle.helperIds`; see the TK block in docs/areas/engine.md.
- 20:52 item 2 (wrap or big hit) pushed: `tk-big_hits`, on top of item 1.
- For DU: `bigHit()` in `sim/next/tk_grip.ts` is the landed hit stick; `hitPower()` and `hitAim()` in `tk_hit.ts` say how hard and how true.
- 21:00 item 1 is PR #435.
- 21:12 item 2's independent review: fail (fumbles up a quarter or more, and my note said otherwise from too small a sample). Retuned at ten times the chance, now level; the second man gets the tackle; small men bounce off; styles stay out of careers. A second review follows.
- 21:26 ankle tackles built and tested on top of BC's stumble: `tk-ankle_tackles`. No PR until BC's is on main (no stacking). For IN: this branch is all of TK plus `bc-stumble` 506fbd27, conflicts already resolved.
- 21:36 item 2's second review: pass with nits, both fixed.
- 21:38 both numbered items built, so the next-best tackling gap: sacks (`tk-sacks`). Held in the grasp with a moment to throw, and the ball can come out. Before this no sack ever lost the ball.

- 21:45 words on screen for wraps, grabs, hits and strips: `tk-words` (on top of `tk-ankle_tackles`; seen in real games at 844x390). For IN: this is now the branch with all of TK.

## Questions
- Q1: how often should a sack cost the ball? Recommendation and default taken: about 1 sack in 9 comes loose, half of those lost (`stripFactor` 5). It is my judgment; TQ may have a sourced number.
