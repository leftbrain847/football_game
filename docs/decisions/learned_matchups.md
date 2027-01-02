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
- **The running moves stay as they are for now.** Known: with last night's training the back juked in 87% of reps, and a spin takes him nowhere (it only changes the odds).

## Open

- Whether J's own snaps count toward a player's value.
- **Which checks the rebuild keeps.** J leans toward dropping "prove new beats old" (he tests by eye, with our own performance tests) and wants a thorough written answer before the rebuild itself starts. Until then every rule in CLAUDE.md stands. Claude's proposal: keep (1) the level below predicts the level above, (2) it holds on players it never trained on, (3) same seed, same result, (4) a one-page realism readout with ranges J sets.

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
