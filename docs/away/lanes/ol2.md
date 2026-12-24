# Lane OL2 (item 12: rush with a plan)

- 20:35 Second chat on lane OL: stood down. 20:38 the guide's order made it OL2.
- 21:05 to 21:33 No workspace: the account was at its limit of running chats.
- 21:36 First push, `ol2-rush_plan`.
- 21:50 #437 (the pocket) merged; rebased onto it and tuned with it on.
- 22:00 Independent review: pass with nits, off is off. Fixed: the counter's timing was the same nearly every snap, a sideways pop on a pass-off, nose tackles, late blitzes likelier with more linebackers, two untested behaviours.
- 22:07 With the pocket on: a crashing end was still ridden round as an edge, and a hidden blitzer still counted as one. Fixed.
- 23:17 #466's areas check was red: the game screen's notes were not updated with its label. Fixed, with main (#464) merged in. The late blitz is off by default there: with it on, `next_ol_pickup.test.ts` "with no spare lineman, a back who would be late stays the outlet" fails at seed 4.

## Questions for J

- Q1: may lane OL's pickup tests run with the rush plan off (`rush: { enabled: false }` in their config), so late blitzes can be on? The line has a spare man when it hasn't counted the late one, which that test doesn't expect. Recommended: yes, OL did the same in the gathered build. Default taken: late blitzes stay off on `main`, on in the test page.
