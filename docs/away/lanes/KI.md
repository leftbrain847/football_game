# KI log (kicking you play)

- 20:41 armed: repo confirmed, rules, orders and lane KI read from origin/guide-next_setup, first push.
- 20:47 item 28: kick model on ki-kick_model; 21:03 PR #442.
- 21:22 review of both diffs: model passes with nits (fixed); screen failed on two real bugs (stuck after backing out of an extra point, dead stick after a kick). Both fixed with tests.
- 21:26 the meter, drawn kicks, punt and kickoff returns, and franchise kicks on ki-kicks_on_screen (PR open, second review running).
- 21:37 second review: passes with nits. Fixed: a kickoff touchdown that could repeat for ever, overtime possessions on returns, safeties named, no spoilers in the pause menu, and a test that really guards the stick fix. Franchise extra points are struck too.
- For IN: take ki-kicks_on_screen only; it holds everything on the other ki- branches.
- 21:52 onside kicks, and Sim drive kicking in quick games (PD's worst thing, number 1), on ki-onside; its PR waits for #442 and #453 to clear CI.
- For IN: ki-onside is on top of ki-kicks_on_screen; take it instead once it is reviewed.

Questions for J (default taken in brackets)
- In franchise games your staff still decides on fourth down; you strike the kick. Do you want to make the call too? [left with the staff, as you decided for go-for-it]
- 60% of quick-game kickoffs are run back, the rest are touchbacks. More or fewer? [60%]
