# KI log (kicking you play)

- 20:41 armed: repo confirmed, rules, orders and lane KI read from origin/guide-next_setup, first push.
- 20:47 item 28: kick model on ki-kick_model; 21:03 PR #442.
- 21:22 review of both diffs: model passes with nits (fixed); screen failed on two real bugs (stuck after backing out of an extra point, dead stick after a kick). Both fixed with tests.
- 21:26 the meter, drawn kicks, punt and kickoff returns, and franchise kicks on ki-kicks_on_screen (PR open, second review running).
- 21:37 second review: passes with nits. Fixed: a kickoff touchdown that could repeat for ever, overtime possessions on returns, safeties named, no spoilers in the pause menu, and a test that really guards the stick fix. Franchise extra points are struck too.
- For IN: take ki-kicks_on_screen only; it holds everything on the other ki- branches.
- 21:52 onside kicks, and Sim drive kicking in quick games (PD's worst thing, number 1). 21:58 third review: passes with nits, all fixed. Folded into #453, so the lane costs CI one more run, not two.
- 22:00 merged by hand onto in-all_features (f65c9048), which still had this lane's first, buggy screen: branch ki-for_in_all, all 22 of the lane's screen tests pass there with every feature on.
- 22:09 both PRs conflicted with main after #437 and #449 (each lane adds a line in the same two places); merged main in, both can merge again.
- 22:20 `ki-kickoff_clock`: a kickoff return takes its time off the clock and can end a quarter, a half or the game; every extra point in a franchise game is drawn (now in #453).
- 22:27 review of `ki-kickoff_clock` failed it on one real bug (the extra point's banner named the wrong team); fixed with a test, nits too.
- 22:34 `in-all_features`: #450 and DU's pad clash (a press right after a switch did nothing); fixed on `ki-for_in_all`, told IN, DU and PD on #447.
- 22:38 main (#444, #450) merged into #453. Drawn kicks make AU's game-day sound on `ki-kickoff_clock`.
- For AN or MO (3D_engine): there is no kicking clip. Wanted: a place kick, a punt and a holder on one knee, the foot meeting the ball at a named moment as the throw's release does. Until then kickers run through the ball.
- PD's "no kick before fourth down as a half runs out" is AO's `aoKickNow` (branch ao-end_of_half), so not built twice here.
- 23:10 everything on top of IN's build: `ki-for_all_features`. 23:15 #442 merged; the kickoff clock, franchise extra points and crowd sound folded into #453.

Questions for J (default taken in brackets)
- In franchise games your staff still decides on fourth down; you strike the kick. Do you want to make the call too? [left with the staff, as you decided for go-for-it]
- 60% of quick-game kickoffs are run back, the rest are touchbacks. More or fewer? [60%]
- An onside kick comes back 9% of the time, about the pro rate. Realistic, or do you want it more often for fun? [9%]
