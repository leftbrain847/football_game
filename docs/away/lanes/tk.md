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
- 21:44 #435's CI: the area check failed (I had not updated game_screen's notes). Fixed; brought up to date with BC's stumbles (a held man never stumbles, a stumbling one can't drag); retuned on 100 full games, where the first numbers gave the runner half a yard too much.
- 22:11 item 2 brought onto item 1 and BC; wraps and hits retuned together on 100 full games: 4.31 → 4.37 yd a carry.
- 23:06 #435 was green on every run but conflicted with #461 (chained moves); merged main once more.
- 00:15 #435 (item 1) merged. Big hits next.

## Questions
