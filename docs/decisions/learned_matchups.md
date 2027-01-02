# Learned matchups: the rebuild, and its first playable piece

J, 2027-01-01 and 2027-01-02, in chat. **The rebuild is a plan. Only the one-on-one drill below is built, and nothing outside that drill uses it.**

## Decided (J)

- **Six matchups are the building block:** run blocker v defender, pass blocker v rusher, receiver v coverage, passer v distance and pressure, receiver v defender at the ball, carrier v tackler. Each is learned across every rating and body value on its own, never pre-grouped.
- **They feed upward:** matchups, then full plays, then coaching film, then what a position is worth to a front office.
- **Position value** = how well a man wins his matchups × how often they come up in the team's play calling × how much they swing the snap. All learned. A league-wide value from average play calling is the baseline for trades and contracts.
- **One schema** everything runs through. The 39 learning systems of today are grouped under five questions: what do we call, what's in the book, how does a man play, who do we want and where, what was that worth.
- **Games played or watched train players,** as simmed ones do. Teams can change a player's position.
- **Existing leagues and replays** don't need to carry over when the rebuild lands.
- **Start with a small mode beside Learn to play,** apart from the current game. First rep: the plain Oklahoma drill. Play either man or watch, learning on or off for each side, a difficulty setting, and an offer to send your reps when you leave.

- **An assignment is a goal, never how to reach it** (2027-01-02). In Oklahoma: the back reaches the line to gain, the tackler keeps him from it. In a play it comes from the call (a gap, a route, a zone). First a man learns to do it; leaving it for EPA comes once he has teammates.
- **A mind starts empty:** every option worth exactly 0. With no assignment he stands there. No starting preference of any kind.
- **Order of training:** the same few goals over and over (1, 4, 10, 15, 20 yards), then any situation at all.
- **EPA is the only score** after "did he reach the line". Yards beyond the line are counted and earn nothing of their own. Win probability stays with the coaches' calls (fourth down already uses it).
- **Stages are the same for everyone:** saved at 0, 100, 1,000, 5,000 and 20,000 reps, and played on the same men and situation.
- **Learning on the phone is a requirement:** it is how J sees what is happening and probes it.
- **Passing starts from six Air Raid plays** (mesh, stick, shallow cross, Y-cross, four verticals, all curls), J's pick. Blocking comes before it.
- **Simple and consistent wins** (2027-01-02, 05:12). Every decision can be explained, and every decision goes through the same few paths: see, put a worth on each option, take the best; paid for the job or for EPA. No position gets its own way of deciding.
- **Play tests start small** (05:10): passes without the lines, runs with only the lines and the ball carrier. Full plays take over later, so the small ones are the full play with men left out.
- **The running moves stay as they are for now.** Known: with last night's training the back juked in 87% of reps, and a spin takes him nowhere (it only changes the odds).

## Open

- Whether J's own snaps count toward a player's value.
- **Which checks the rebuild keeps.** J leans toward dropping "prove new beats old" (he tests by eye, with our own performance tests) and wants a thorough written answer before the rebuild itself starts. Until then every rule in CLAUDE.md stands. Claude's proposal: keep (1) the level below predicts the level above, (2) it holds on players it never trained on, (3) same seed, same result, (4) a one-page realism readout with ranges J sets.

## Asked for next (J, 2027-01-02, 04:32): the overnight target

- **All six matchups built,** each playable as a two-man test.
- **A full play to test:** all 22 men, where for any one man he can set how much he has learned and how strongly he follows his assignment, from off to full with steps in between.
- **All six Air Raid concepts out of one core personnel group and formation,** with the runs off the same look. More packages and formations only if time allows.
- **The data has to be settled first:** where everyone starts, where everyone is at each tick, who is eligible, and the EPA expected if each man were targeted at that tick.

### The two dials (Claude's defaults; J can change them)

- **Learning, per man:** today's AI · empty · 100 · 1,000 · 5,000 · 20,000 reps, plus a separate "keeps learning" switch. Same stages for everyone.
- **Assignment, per man:** off (nothing asked, nothing paid, so an empty man stands) · EPA only · 25% · 50% · 75% · full. In between, his pay is that share for doing his job and the rest for EPA. The share is one of the things his mind sees, so one mind covers every setting.
- **Core look:** the engine's default 11 personnel: shotgun, one back, one tight end, three wide receivers, against nickel.

### What one snap must record (Claude's proposal)

The engine ticks every 50 ms. "Saved" means in the play log today; "known" means the engine has it while the play runs but does not save it.

| When | What | Today |
|---|---|---|
| Once a snap | Down, distance, spot, hash, seed, rules | saved |
| | Score, clock, quarter, timeouts | the league has them; not in the play log |
| | Play called, defense called, personnel, formation | part in the settings; needs its own plain fields |
| Once a man | Starting x, y; role; every rating; height and weight | saved or rebuilt from the snap's setup |
| | **Eligible or not, and why** (position, on or off the line, covered up, reported) | known only as "can be thrown to"; the reason is not there |
| | **Assignment** (gap, route, zone, man, rush lane) and how strongly | scattered: routes, duties, run paths |
| Every tick, each man | x, y, speed and direction of travel | saved |
| | Way he faces, who he is blocking or blocked by, stunned, past the line | known |
| | **Who he is matched with,** and which of the six matchups it is | missing |
| | What each option was worth to him, and what he chose (each look) | only in the drill, not saved |
| Every tick, the ball | Who holds it, or where it came from, where it is going, when it lands | saved |
| | Passer: distance to the nearest rusher and time to him | worked out, not saved |
| Every tick, each eligible man | **Expected EPA if thrown to now** | partly: see below |
| | Separation where the ball would land; odds of a catch, a miss and an interception | worked out, not saved |
| At the end | Yards, EPA, yards beyond the line, how it ended, who won each matchup | part |

**Expected EPA if targeted now.** The passer's AI already scores every receiver each tick it looks, and that score is saved. It is not plain EPA: risk and a bonus for openness are mixed in, and it comes from a formula, not results. So keep three separate numbers:

1. **Estimate:** the formula's plain EPA, without the risk and openness parts.
2. **Measured:** stop a practice play at that tick, throw to him, and play it out; do that for each eligible man. The engine can do this because a play state can be continued more than once. It costs several part-snaps per tick, so it is done on a sample of practice snaps, never in live games.
3. **Learned:** what the passer's mind thinks it is worth, trained on the measured ones.

A man's measured number may use what really happens next; **the passer's mind may not.** It sees only what he could see at that tick.

**Passing trains 7 on 7 first** (J, 04:33: "can train 7v7 if faster"). It is: about 5.5 ms a snap against about 10 (150 snaps each of mesh, stick and four verticals, three times, today's AI, one core), and fewer minds to run. It has no rush: 0 sacks in 150, against 15 at 11 on 11. So receivers, coverage, and the throw and catch learn at 7 on 7 with a clock on the passer, and the passer then finishes at 11 on 11, where pressure is real.

**Eligibility.** The engine knows who can be thrown to (backs, ends, receivers, and a lineman who reported). I found no rule in the play engine for a lineman too far downfield; that is a separate decision, not needed for the core look.

**Storage.** A snap replays exactly from its setup and inputs, so leagues keep that and rebuild the ticks when asked. Full ticks are written out only for training batches and for the snap on screen.

## Proposed (Claude, not yet J's decisions)

- Stages: the matchup drill; the other matchups and "throw now or wait"; everyone else's decisions; film, coaching and front office.
- "Throw now or wait" compares the best throw now with the best throw likely a moment later, less the sack risk. It needs the separation and pocket matchups saved moment by moment.
- Before blocking: a controller for all 22 men (today only the carrier, the passer and one defender take inputs), off by default. Then put a drill-taught back into a real inside run to see if it carries over.
- Before a matchup is trusted: the same answer from three seeds.
- Tables: `fact_snap`, `fact_man_snap`, `fact_decision`, `fact_belief`, with player, play, call, situation, game, learner, decision and rules dimensions.

## Built: Learned Oklahoma (`src/game/learned/`)

- **The rep** (`matchup.ts`, `situation.ts`): one back, one tackler, a lane 16 yards wide; the line to gain 1 to 20 yards off, or any down, distance and spot. Ratings (15 to 95) and bodies are each drawn on their own. The tackler lines up 3 to 9 yards deep by distance.
- **A mind** (`net.ts`, `brain.ts`): ten times a second he sees where both men are, how they move, the line, the down and both men's ratings and bodies, and prices everything his body can do, standing still included. He does what is worth most. The layers that read the field start from a seed; what they say starts at 0, so the seed changes nothing until he has learned.
- **What pays** (`rep.ts` `payOf`): `none` nothing, `line` 1 for reaching it (or for stopping him), `epa` the rep's EPA. EPA comes from a 32-team league's own film (`ep_table.json`, 52,905 simmed snaps). The drill smooths its three distance groups and never pays a shorter gain more than a longer one; the live game's table is unchanged.
- **Learning** (`learn.ts`, `session.ts` `Coach`): he tries options at random (60% of looks at first, 8% by 4,000 reps) and moves what he thinks each is worth toward what it led to. It runs in a worker on the phone. After a rep you see, the panel says which option's worth moved most.
- **Same controls as a person:** a choice goes to the engine as a player input. The one engine addition is a defense policy, `stand` (`engine/src/policies/standDefense.ts`), that nothing else uses.
- **No trained file ships.** A phone starts from zero and keeps its own minds.

### Measured (2027-01-02, goal 4 yards, "reach the line" v "stop him", 300 fresh reps a row)

| Practice reps | Seed 1 reached it | Seed 2 reached it |
|---|---|---|
| 0, no assignment | 0%, both stood every look | 0%, both stood every look |
| 100 | 27% | 14% |
| 1,000 | 30% | 29% |
| 5,000 | 25% | 21% |

Both men learn at once, so a flat line is not "nothing learned": each gain by one is answered by the other. 1,000 reps take about 28 seconds on one core here.

**An earlier version** (160,000 reps for yards, one seed, in this PR's history) had big backs trucking small tacklers and small backs juking big ones. That has not been checked on this version or on a second seed.

### Not in it

Blockers, unusual bodies (1 to 13 feet), a second tackler, and any effect on leagues or franchise. The engine needs a passer on the field, so he stands aside.

## Built: the snap record (`src/game/learned/record/`, 2027-01-02)

Everything in the table above, for one snap, apart from today's play log (its format is unchanged). It only reads the play.

- **Who is matched with whom** (`match.ts`), every tick: locked up with someone first, then the man the call gave him, then a blocker in his way, then the nearest in time. A man stays with his man when another is only 0.15 s nearer. A passer who has handed off, or a lineman once the ball is thrown, is in none of the six, and the record says so.
- **A zone defender** is matched with the receiver the zone has given him, else the nearest to him and to his spot.
- **Eligible** (`eligible.ts`): the league's own formation rule, with the reason. The engine draws both wide men on the line, which would cover the tight end; as the rule check already does, the outside one is read a step off it.
- **EPA if thrown to now** (`targets.ts`): the estimate (the formula's catch, miss and interception odds, priced in the drills' EPA, no risk or openness parts) and the measured one (that throw played out 8 times). Never mixed.
- **The passer's formula is too gloomy** (today's AI for every man; 40 snaps a row of seeds, ten each of mesh, stick, four verticals and drive; every man priced every 0.6 s, each throw played out 8 times; 965 to 1,315 men a batch):

  | | Caught: formula | Caught: played out | EPA: formula | EPA: played out | Ranks them alike (correlation) |
  |---|---|---|---|---|---|
  | Zone, 1st and 10 (3 batches) | 36, 36, 37% | 54, 55, 57% | −0.66 to −0.67 | −0.03 to −0.08 | 0.38 to 0.43 |
  | Zone, 3rd and 4 | 35, 36, 37% | 54, 55, 57% | −0.70 to −0.72 | +0.11 to +0.17 | 0.36 to 0.42 |
  | Man, 1st and 10 | 37, 37, 38% | 51, 52, 55% | −0.73 to −0.76 | −0.22 to −0.32 | 0.29 to 0.34 |
  | Man, 3rd and 4 | 37, 37, 37% | 50, 52, 55% | −0.74 to −0.77 | −0.03 to −0.12 | 0.38 to 0.43 |

  Part of the weak ranking is the noise of 8 throws (about 0.4 EPA a man). A passer's mind should learn from throws played out, not from the formula. Not checked: other spots on the field, or trained minds driving the men. Today's AI passer uses this formula; nothing about him is changed here.
- **Film of the last snap:** stop it at any moment, tap a man to see who he is on and why, and see what each eligible man was worth if thrown to then: today's formula, and each throw played out 8 times (about 0.4 s for five men on one core here; not timed on a phone).
- Cost: matching 0.04 ms a tick (an engine tick is about 0.27); a measured throw about 2.5 ms.
