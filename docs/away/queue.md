# Queue (2027-01-02, 05:00 to 11:00 ET)

Read rules.md first. Clock: joins agreed 05:45, base and controller merged 06:45, drills playable 08:45, full play 09:30, features stop 10:00, test page 10:30.

## RC · Controller (engine)
1. First PR: an input that lets a mind drive ANY of the 22 men (where to go, how fast, and the action his body can take: engage, release, shed, rush move, throw, play the ball), many men at once. Off by default; with none sent, every result is exactly as before. Types and a usage note first.
2. Cover what each drill needs, asking the lanes: blocker, rusher, route runner, cover man, passer's throw, man at the ball.
3. A test that a full play with all 22 driven replays exactly.

## RF · Drill base, then the inside run
1. First PR: turn Learned Oklahoma into a list of matchups (lineup, options for each man, what he sees, pay, words, goals) so a new drill is its own files plus one line. Same coach, stages, worker, panel, screen. A matchup picker inside the tile behind `learned.lab`. Oklahoma plays exactly as it does now.
2. Assignment strength: off, EPA only, 25, 50, 75, full. The share is one of the things a mind sees.
3. The drill-taught back in a real inside run on the core look: does what he learned hold up? Measure it against the drill.

## RD · The snap record
1. Every missing row of the data list in learned_matchups.md: eligible and why, each man's assignment, who he is matched with and in which of the six, his options and choice. Kept apart from today's play log so its format tests don't move. Who is matched with whom is worked out from the play, tick by tick: that is also what tells a mind in a full play which man to look at.
2. EPA if targeted now: the plain estimate, and the measured one (branch the play at that tick, throw to each eligible man, play it out, several seeds), for practice snaps only.
3. Show it: on a paused rep, each eligible man's number.

## RP · Core plays
1. From one 11 personnel shotgun look: mesh, stick, shallow cross, Y-cross, four verticals, all curls. Three exist (mesh, stick, four verticals): check them against how the concept is really drawn; add new ids, never change an existing play. Inside zone, outside zone and power off the same look.
2. Each play gives every man his assignment in plain words (route, block, gap, zone, man). Defenses too: one zone call and one man call to start.
3. A 7 on 7 version of each pass, with a clock on the passer.
4. Only if all else is done: trips, then 10 personnel.

## RT · Training and stages
1. A trainer that saves and resumes, any matchup from RF's list, goals 1/4/10/15/20 then any situation, three seeds, the same stages for everyone.
2. Start Oklahoma at once; each drill as its lane merges.
3. Ship small stage files so the "how much has he learned" dial works the moment the page opens. Empty stays the default. Say the size.
4. A table a drill: each stage against an empty man and against his equal, three seeds.

## RS · Full-play test
1. A screen with all 22 on a core play, starting with today's AI for everyone. Tap any man: how much he has learned (today's AI, empty, 100, 1,000, 5,000, 20,000), keeps learning on or off, assignment strength. Also set a whole side or a position group at once. Snap, watch, pause, replay the same snap.
2. Hook up RC's controller, RD's matches and RP's plays as they land. A man in a full play uses the mind for the matchup he is in at that moment.
3. Keep it at full speed on a phone: measure it with 22 minds.

## RK · Checks answer, then tester
1. By 06:30: `docs/reviews/rebuild_checks.md`: every kind of check we have, what it protects, keep, change or drop for the rebuild, and why, in plain words, for J's decision. Change none.
2. Then play every drill and the full play in a phone-sized browser as they merge, and report what is broken or unclear to its lane through the guide.

## R1 · Run blocker v defender
Assignments: open this gap / get to the ball. R2 to R5 follow the same order: the two-man drill first, playable and learning; then results on three seeds; then it works for that man in a full play.

## R2 · Pass blocker v rusher
Assignments: keep him off the passer for this long / reach the passer.

## R3 · Receiver v coverage
Assignments: be open at this spot by this time (the route) / don't let him be. Where there is room for it, 7 on 7 after.

## R4 · Passer v distance and pressure
Assignments: complete it to this man at this distance / get to him first. The choice is when to throw, how hard, or whether to move or hold. 7 on 7 with a clock first, then a real rush.

## R5 · Receiver v defender at the ball
Assignments: catch it / stop the catch. The ball is already in the air.
