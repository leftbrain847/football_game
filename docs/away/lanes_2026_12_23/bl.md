# Lane BL: live ball (item 31)

- 21:02 to 21:58 | chat open, workspace refused (account at its limit of sessions running at once)
- 22:00 | workspace up, repo cloned, rules, orders and queue read
- 22:03 | tips: CT's open branch `ct-contested_catch` already pops a tipped pass up (`next.ct.tip`), so BL does fumbles first and leaves the catch to CT
- 22:08 | item 31, fumbles: built and measured. Recoveries over 1,599 forced fumbles: offense 54% on runs, 49% on catches; half are won within 1.0 s, 9 in 10 within 1.65 s
- 22:29 | incomplete passes hop and roll on (drawing only); three rounds of independent review, last verdict PASS on a24dc623; PR next
- 22:30 | PR #471 opened (reviewed PASS), CI queued behind about 280 runs
- 22:33 | all 16 ready features on at once: 811 forced fumbles, no stuck play, no error, the hit drawn once each time. `bl-for_all_features` has it merged for IN
- 22:34 | tipped passes: covered by CT (`engine/src/sim/next/ct_contest.ts` `popUp`, `next.ct.tip`), balanced there; BL builds no second one
- 22:50 | `bl-your_ball` (follow-up, on top of #471, PR once that merges): tap to send your nearest man for your own fumble. First review FAIL (the tap did nothing on a phone, the defender's press too strong), both fixed. Offense keeps it: 53% untouched, 69% with one timed tap, 71% mashing; against a mashing defender 38%, both pressing 52%
- 22:58 | second and third reviews of `bl-your_ball`: PASS WITH NITS on e5e108d5, every nit fixed after it (stick and resting thumbs no longer count)
- 22:50 | TQ on #471: balanced, no row moves by more than 0.03 EPA a snap

## Questions for J
1. Should a scooped fumble be run back? Default taken: no. The play ends when somebody has it, as decided today. Recommendation: yes later, with interception returns, since both need the same "defense has the ball" play.
2. Should the ball be spotted where it was recovered? Default taken: no, it stays at the tackle. Recommendation: yes, together with question 1.
