# Lane BC: ball carrier

- 20:33 armed, first push. 20:36 item 3 (stumble and recover) started on `bc-stumble`.
- 20:53 item 3 built: independent review PASS WITH NITS, all seven findings fixed (contact needed for the truck's jar, let-go stick, hard hits lean wider, one hit a tick, laterals, the goal line fall, Oklahoma's words), plus a balance gauge at the runner and the stick.
- 1,500 seeded inside runs each, engine defaults: engine-run back 6.36 to 6.57 yd a carry; a person holding straight up 8.82 to 9.62, stick let go 8.07, pulling against it 7.78. A stumble about 1 carry in 7. For TQ to check.
- PR waits for #428 (the slots) to merge.
- 21:01 item 4 built on `bc-chained_moves` (stacked on my own item 3). 1,000 seeded inside runs a script, engine defaults, stumbles off: spamming one juke 22.5 yd a carry before, 11.5 now; juke then spin 10.7; a hesitation adds about 0.5 to a runner who makes no moves.
- For TQ: juke spam is a money play on main today (22.5 yd a carry by script). This only fixes it with the switch on.
- For TK: `startStumble(state, tacklerId, severity 0-1, config)` in `engine/src/sim/next/bc_stumble.ts` starts one, whether or not BC's switch is on; the tick, the fall and the tackle credit follow by themselves.

## Questions
