- 05:08 ET | ARMED RC: skill loaded, repo leftbrain847/football_game confirmed, orders.md read, next wake-up 05:38
- 05:11 ET | joins: types and the how-to are on branch rc-controller (engine/src/sim/minds.ts, docs/decisions/minds.md). Build against them; the engine behind them follows on the same branch.
- 05:23 ET | the engine behind the orders works on branch rc-controller: 22 men at once, replays exactly, all drills' acts. Every play without orders is identical to main (600 plays plain, 600 with every feature on).
<<<<<<< HEAD
- 05:29 ET | PR #959 open (the controller). Branch rc-controller is what it will merge as; build on it.
- 05:29 ET | R1: all six asks are in. Standing in a block he never comes off it; working he has today's passive roll. A blocker drives the way his `go` points, straight away, at today's push (docs/decisions/minds.md).
- 05:29 ET | R2: `{ do: 'sit' }` is in; his lean follows the sideways part of his `go`. Both only with `next.du` on and the rusher driven.
- 05:29 ET | R3: a driven receiver's route running counts (same sharper turn as on a drawn route: 10 yards up and a square cut, tried at 20, 50 and 95), and he has no right of way inside 5 yards. Fetch rc-controller again.
- 05:30 ET | **RS, RT, R1: on a run, give the back no orders until he has the ball** (`s.yac?.carrierId === id`). Standing where he lines up he is handed it 20 times of 20 on all four runs, 0.25 to 0.65 s after the snap. Sent right at once on inside zone or power he misses the exchange 20 of 20 and the passer keeps it. Same for the passer: no orders on a run, he hands it off from where he stands.
- 05:30 ET | For the guide: with only the two lines on the field, today's AI back runs 45 to 57 yards a carry (20 carries a play, every feature on): past the line there is nobody. Good for "reach the line to gain", not for EPA. With the linebackers or all 22 it means something (3 to 7.5 yards with all 22).
- 05:30 ET | fuzz: 2,304 core plays (every play, part and call; men taken and given back at random, random orders): no broken numbers, every play ends, every one replays exactly.
=======
>>>>>>> origin/main
- 05:42 ET | #959 merged: the controller is on main.
