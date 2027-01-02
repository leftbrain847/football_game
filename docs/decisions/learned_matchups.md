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

## Open

- Whether J's own snaps count toward a player's value.
- **Which checks the rebuild keeps.** J leans toward dropping "prove new beats old" (he tests by eye, with our own performance tests) and wants a thorough written answer before the rebuild itself starts. Until then every rule in CLAUDE.md stands. Claude's proposal: keep (1) the level below predicts the level above, (2) it holds on players it never trained on, (3) same seed, same result, (4) a one-page realism readout with ranges J sets.

## Proposed (Claude, not yet J's decisions)

- Stages: the matchup drill; the other matchups and "throw now or wait"; everyone else's decisions; film, coaching and front office.
- "Throw now or wait" compares the best throw now with the best throw likely a moment later, less the sack risk. It needs the separation and pocket matchups saved moment by moment.
- Tables: `fact_snap`, `fact_man_snap`, `fact_decision`, `fact_belief`, with player, play, call, situation, game, learner, decision and rules dimensions.

## Built: Learned Oklahoma (`src/game/learned/`)

- **The rep** (`matchup.ts`): one back, one tackler, a lane 16 yards wide, 15 yards to score. Both men's ratings (15 to 95) and bodies are drawn independently each rep.
- **A decision** (`brain.ts`): ten times a second each man sees positions, speeds, room, the move under way and both men's ratings and bodies, prices each of his options in yards, and takes the best. No rule says when to juke.
- **Same controls as a person:** a choice goes to the engine as a player input. The engine is unchanged, and your reps are in the same terms as theirs.
- **Training** (`learn.ts`, `tools/learned/train.ts`): 160,000 reps, both men learning at once, against each other, older versions of each other and the game's own pursuit. 42 minutes on one core. `trained.json` holds the result; bump its `version` with every new training, so phones drop what they learned on the old one.
- **Learning on the phone** (`session.ts` `Practice`, in a worker): after your rep it updates a picture of your habits and practices against it. What it learns is used only if it does better than the current brain on the same 150 reps.
- **Difficulty** is how fast a man reacts and how often he takes the second-best option. The physics are the same at every level.
- **What you send** (`SentReps`): seeds and inputs, which replay the rep exactly. Nothing is uploaded by the game: it opens the share sheet. `trained.json` only changes by a PR.

### Measured (2027-01-02)

Yards a rep for the back; 1,500 reps, all on men neither had trained on:

| | Learned tackler | The game's own pursuit |
|---|---|---|
| Learned back | 6.7 | 14.35 |
| The game's own carrier | 4.2 | 12.3 |

- **Bodies matter, unprompted:** a 260 lb strong back on a 185 lb weak tackler trucked 498 times and juked 5 in 500 reps. A 180 lb quick back on a 290 lb strong tackler juked 618 times and trucked 14.
- **Learning you on the phone has not been shown to work.** Against four one-habit runners, 20 reps with 300 to 600 practice reps after each changed the tackler's result by less than the test can tell apart. A first version without the check made him worse. It may be that little is left to learn in a drill this small: 8,400 reps of full training against one fixed runner didn't help either, though against a man who only ran straight it took him from 3.6 to 2.7 yards.

### Not in it

Blockers, unusual bodies (1 to 13 feet), a second tackler, and any effect on leagues or franchise. The engine needs a passer on the field, so he stands aside.
