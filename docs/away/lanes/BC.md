# Lane BC: ball carrier

- 20:33 armed, first push. 20:36 item 3 (stumble and recover) started on `bc-stumble`.
- 20:53 item 3 built: independent review PASS WITH NITS, all seven findings fixed (contact needed for the truck's jar, let-go stick, hard hits lean wider, one hit a tick, laterals, the goal line fall, Oklahoma's words), plus a balance gauge at the runner and the stick.
- 1,500 seeded inside runs each, engine defaults: engine-run back 6.36 to 6.57 yd a carry; a person holding straight up 8.82 to 9.62, stick let go 8.07, pulling against it 7.78. A stumble about 1 carry in 7. For TQ to check.
- 21:54 #449 (item 3) merged, every run green.
- 21:01 item 4 built on `bc-chained_moves` (stacked on my own item 3). 21:14 independent review: FAIL, fixed. It showed my shorter repeated hop made well-timed jukes stronger (18.5 to 24.7 yd a carry in its script); a repeat now costs speed instead. 700 seeded inside runs, stick straight up, stumbles off: perfectly timed juke spam 19.0 yd a carry with the switch off, 13.3 on; always to the right 11.5 to 9.2. Mixing juke, spin and stiff-arm: 13.9 off, 10.9 on.
- For TQ: well-timed jukes are a money play on main today. This eases it, only with the switch on; the juke is still the best single move.
- 22:53 #461 (item 4) merged, every run green.
- 21:30 stretch built on `bc-reach`: dive for the goal line or the line to gain, and a skinny run while covering the ball. Independent review: FAIL (the dive outlived a lateral, covering the ball cancelled its fumble risk, Oklahoma Run had a hidden line to gain); all fixed, with tests. Waits for item 4.
- 21:47 second review of the reach: FAIL, fixed. Covering the ball all the way with a big squeeze was the best play at every distance (3rd and 1 75% against 68% running plain), so the squeeze is now small. After it, 1,500 runs each: 3rd and 1 plain 69.1%, covered 69.9%, diving at first sight 39.9%; from the 3 40.7%, 41.6%, 40.1%. A dive is for the last yard, not a money play.
- 21:58 #461 (item 4) open. 21:58 third review of the reach: FAIL, fixed: on first down 835 of 856 hurdles near the sticks still became dives, so the line to gain now counts only from third down.
- 22:07 fourth review of the reach (6518ab45): PASS WITH NITS, nits fixed.
- 22:09 tried and dropped: a tackler who steps across with a juke he has seen (13.9 to 13.4 yd a carry for timed juke spam, not worth the code).
- `bc-for_all_features`: all of this on top of `in-all_features` at 5b5750f7, conflicts resolved, for IN. 900 random plays with every ready feature on: none hung, all replayed exactly.
- For TK: `startStumble(state, tacklerId, severity 0-1, config)` in `engine/src/sim/next/bc_stumble.ts` starts one, whether or not BC's switch is on; the tick, the fall and the tackle credit follow by themselves.

## Questions
- Q-BC1: on a dive the ball is spotted where it is, up to 0.9 yd ahead of his body (or where he falls to, if that is further; never both). That fits "the furthest point the ball reached", but it is new. Keep it? Recommended and taken: yes, only with the switch on.
