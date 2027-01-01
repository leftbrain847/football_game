# Lane PL: the ball and laterals

- 18:00 ET armed: away-run and ship-pr loaded, push access confirmed, no orders for PL. 3D_engine's catalog has no piece that holds a ball in the arm.
- 19:18 ET item 1 built and held: #824, the ball, forearm and hand as one piece against the ribs. Three rounds of independent review; the last passed.
- 19:18 ET item 2 built and held: #825, PITCH in the middle of the d-pad and nowhere else. Reviewed, passed.
- Pictures for both are on branch `pl-pictures`, not for main.

## For the guide

- `src/client/game/ball_hold.ts` belongs in 3D_engine by the "3D: engine first" rule. This session had no access to that repo; the file knows nothing of the game and can move as it is.
- PD: the run hint, tip and help now say PITCH. Lessons that teach a tap to lateral would need the same words.

## Questions for J

1. May #824 and #825 merge? Recommendation: yes to both after a look at the pictures. "OK to merge football_game #824" and "OK to merge football_game #825". Default taken: held.
2. A stiff-arm with the arm the ball is in: the ball goes across in 0.14 s as he winds up. The other way is to stiff-arm with the free arm, across his body, whichever side the man is on. Recommendation and default taken: across, early.
3. PITCH reaches 12 yards, as far as the computer's runners toss it. Before, a tap could throw it any distance. Recommendation and default taken: 12.
4. After a live fumble a man who scoops the ball up still stands with it on the turf when the play is over (as today). Recommendation: a small follow-up after #824. Default taken: left.
