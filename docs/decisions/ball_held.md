# The ball held in the arm

J (2026-12-31, "What changed today"): the ball always held right. Drawing only: the engine and every pinned result are untouched.

- **What was wrong.** The drawn ball sat at a fixed spot by the hip (`WorldMetrics.carry`) while the arm and trunk moved without it: it floated off the hand, changed arms halfway through a spin, and hung in the air as a runner slid.
- **One piece.** `src/client/game/ball_hold.ts`, each frame after the motion: the ball goes against the trunk as drawn (his uniform's own skin, watched at a point every 3 cm), pushed out until at most `sinkM` is inside; then the arm is bent round it from the body's own rest pose, the forearm along it, the hand over its nose. A knee coming up under it (a slide, a stumble) lifts it. The world draws the ball where the hold says (`PlayerFigure.held`), turned with the forearm.
- **Half an inch.** Measured on every vertex, both arms, six bodies (150 to 320 lb), 17 actions: never over 12.7 mm into the trunk, the legs or the arm and hand (`test/game/ball_hold.test.ts`). Stooped into a truck, the ball goes ahead of his own upper arm.
- **Which arm** (`src/game/ball_arm.ts`): he runs with it in the arm away from the nearest man within `nearM`, and changes only while he is just running. No move changes it; one that comes while the ball is crossing sends it quickly to the nearer arm. A spin either way keeps its arm. The exception is a stiff-arm asked for with the ball's own arm: it goes across in `hurryS` (0.14 s) as he winds up, before the arm goes out, and stays there. Having it in the outside arm already makes that rare.
- **Down with it.** The ball stays in his arm through a slide, a tackle, over the goal line and after the whistle, until the next line-up spots it. The engine's dead ball names nobody, so the field remembers the last man who had it (`World.had`), dropped by a throw, a fumble, or a ball lying over `deadWithYds` from him.
- **Handed on.** The arm keeps its shape as it comes away, and the ball crosses from where he held it. `test/game/ball_hold_field.test.ts` draws whole plays: slide, touchdown, handoff, incompletion.
- **Not held:** a body drawn under `holdFromScale` (0.75) of the ordinary size, where a full-size ball does not fit the arm, keeps the old spot and the old arm rule (`ballSideOf`). A catch still in the hands, a passer in the pocket, a ball stretched for the line: as before.
- **Cost:** about 0.2 ms a frame for the one man with the ball, on the build machine.
- **Where it belongs.** 3D_engine's catalog has no such piece (checked 2026-12-31, 0.50.0). `ball_hold.ts` knows nothing of the game, so it can move there as it is; this run had no access to that repo.
- **Looking at it:** `/football-game/dev/carry.html` (a row a move, a column a moment).
