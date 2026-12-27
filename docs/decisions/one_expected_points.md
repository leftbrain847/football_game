# One expected-points source

J, 2026-12-26: "epa drives player and coach behavior FULL STOP"; "Every rule, physics, any kind of change should play out over seasons with relevant players/ coaches adjusting accordingly"; "the logic should be its own proof".

**The gap.** The engine's passer valued every throw with `qb.epa`, a hand-shaped table its own comment calls a placeholder. The league fits its own expected points from its own games (`adapt/epa.ts`, `Tape.ep`: each snap's next score, in the points the league's rules put on the scoreboard, a house rule's included), but that model only measured snaps after the fact. So when a league's rules changed what a situation is worth, no decision on the field changed until film slowly shifted.

**The rule: one expected-points table per game, made from the league's own film under the league's own rules, read by every decider that reads expected points.** Built, behind `GameSimConfig.oneEp` (`DEFAULT_ONE_EP.enabled` false: every game is bit for bit as before; switching it on is a re-pin).

- **The table** (`epTable`, `src/league/adapt/ep_table.ts`, pure): the league's samples fitted by least squares to the shape the engine's table already has: a level, a slope per yard to goal, a second slope inside 35 yards, a step per down, a step per distance bucket. Every situation also counts as 8 snaps of the prior, so film outweighs it as it grows; no film at all is the prior itself.
- **Why a fit and not a mean per situation.** A passer reads differences between neighbouring situations, and a mean of a few dozen next-scores, each worth 0 to 7 points, is noisy at that scale. The first version handed over the shrunk means; it was replaced before it was measured on the same games, so there is no number for it here.
- **Exact reasoning where the rules give it** (`leagueEpaConfig`): a touchdown is worth what the sport pays plus the try, a safety what the sport pays, and the prior is scaled by the touchdown's worth. Standard scoring: unchanged.
- **Film under other rules does not count** (`seasonEp`, `src/league/ep_bootstrap.ts`; `adaptOffseason` drops it instead of fading it when on). A league with fewer than 6,000 samples under its rules (new, just changed, or tiny) starts the season from a seeded bootstrap: 24 league games under the rules, called by the engine's callers on the engine's own table, their snaps counted like any film. Re-derived from the league's seed, rules and year, never saved; the season's own film replaces it.
- **Both sides read the same table.** In a game with it on, `startGame` puts the table in the engine config (`qb.epa`) and every league-side reader in that game (`snapEpa`, `kickEpa`, the WP sample's EP, fourth down) reads the same table (`tableReader`), with the league's touchdown and safety worth.
- **Fourth down** (`callFourth`, `fourthEpValues`): with it on and no win-probability model yet, each option's film is shrunk toward its expected EPA under the rules (the kick's points, the touchdown's, the conversion chance) instead of toward the situation's mean. A field goal worth 1 is kicked less from the first snap.
- **Replay.** The table is one more engine override on the game's log row (`DimGame.engine`, third entry), so `replayPlay` rebuilds the snap from the log alone, bit for bit. No schema change.

- **The passer's point cut-offs go with the table** (`passerCutoffs`, `tableScale`; `OneEpConfig.cutoffs`, on). They are points tuned on the engine's table, each about one thing a table gives a worth to: `throwThreshold`, `throwMargin`, `patience` and the progression's `minValue` are about a lost down; `shotValue` and `opennessValue` about yards; `turnoverPenalty` about losing the ball (the engine table's own average for that is 4.4; the cut-off is 4). Each is multiplied by what the handed table says that thing is worth over what the engine's table says. The same table: every factor is exactly 1. They ride in the same logged layer as the table. Engine untouched.

**Measured** (`LONG=1 npx vitest run test/league/one_ep.test.ts`; 8 teams, 5-minute quarters; per team a game).

The same 60 games, engine callers, film from 24 bootstrap games (about 1,450 snaps). `table`: the fitted table with the engine's cut-offs; `on`: with the cut-offs scaled.

| Rules | Arm | Points | Completions | Yards an attempt | Sacks | Attempts |
| --- | --- | --- | --- | --- | --- | --- |
| Standard | off | 11.5 | 68.4% | 8.9 | 0.8 | 16.6 |
| Standard | table | 13.3 | 66.4% | 10.8 | 1.1 | 15.8 |
| Standard | on | 13.2 | 66.7% | 10.7 | 1.1 | 15.8 |
| Touchdown 9 | off | 16.7 | 68.5% | 9.0 | 0.8 | 16.8 |
| Touchdown 9 | table | 17.7 | 62.2% | 10.5 | 1.3 | 15.2 |
| Touchdown 9 | on | 17.9 | 65.5% | 10.9 | 1.3 | 15.2 |
| Field goal 1 | off | 10.6 | 68.5% | 9.0 | 0.8 | 16.6 |
| Field goal 1 | table | 12.3 | 66.0% | 10.7 | 1.1 | 16.0 |
| Field goal 1 | on | 12.1 | 67.0% | 10.8 | 1.1 | 15.8 |

- **It is not the same football under standard rules, and the cut-offs are not why.** Scaling them moved almost nothing there (10.8 to 10.7 yards an attempt). Laying one part of the fitted table at a time over the engine's table on the same 60 games: the steps between downs alone give the whole change (13.8 points, 67.6%, 10.9 yards, 1.0 sacks); the field's slope alone (11.8, 68.5%, 8.9, 0.8) and the distance steps alone (11.7, 68.6%, 9.0, 0.8) give none.
- The film says a lost down costs more than the engine's table does: at midfield, long to go, second down is 0.58 under first (engine table 0.35), third 0.68 under second (0.60), fourth 0.88 under third (0.75). So an incompletion costs the passer more and a first down is worth more; he passes up the short throw that does not move the chains and waits. The same offenses score 15% more with it. That is the table being the league's own numbers, not a scale error. It still moves yards an attempt and sacks away from what the realism tuning was set to, which the re-pin has to weigh.
- Where the cut-offs matter is a change of scale: with a 9-point touchdown, scaling them brings completions from 62.2% back to 65.5% and interceptions from 0.4 to 0.3 a team.
- The fitted table, first and 10 at 95 / 55 / 15 yards to goal: standard -0.35 / 2.27 / 4.63 (engine table -0.86 / 1.86 / 4.58); 9-point touchdown -0.54 / 3.27 / 6.76; 1-point field goal -0.37 / 2.19 / 4.49.
- An adaptive league from season 1 (off to on; seasons 1, 2; measured before the cut-offs were scaled). Field goals as a share of fourth downs: standard 21% to 20%, 23% to 21%; 1-point field goal 23% to 10%, 16% to 10%; 9-point touchdown 26% to 17%, 23% to 14%, and going for it 21% to 38%, 23% to 35%. Points and pass share in these small leagues differ by 2 to 5 points a team between arms that differ by nothing that fired (a house rule paying 3 for a receiver's designed run never fired in season 1 with it on, since no book has such a run, and its season was identical to the standard one), so they are not evidence either way.
- **Pins with the switch on** (tried on main at 2026-12-27, then put back): the `games` and `long` fingerprints move, and the stepper's adaptive games (its check stops at the first, `adaptive 0`); `plays`, `inputs` and the engine stamp do not, and the stepper's standard games do not (no film under standard scoring: the table is the engine's own, no layer is made).

**What is left, in order** (each its own PR; each brings a row of the map from "through film" or "never" to "on the snap"):
1. **Played games** (`src/game/`): the game screen's games read `adapt.ep` and never ask `seasonEp`; give them the season's model and the switch, so a game you play is on the same table as a simmed one. Then the live tape (`live_log.ts`) reads the table too.
2. **The try's worth**: replace the fixed 0.95 (`touchdown − counted.touchdown`) with the league's own points per try from its film (`TRY_DECISION` lines), under XFL tries and house rules on the try too. Then `callTry` shrinks toward each option's expected points under the rules, as fourth down does now.
3. **The engine's callers, for leagues without staffs**: `fourthDownCall`'s chart, `conversionCall` / `xflTryCall` and `aiWantsTimeout` take an optional expected-points view (the same `fourthEpValues` arithmetic, moved into the engine as a pure function of the table in `qb.epa`), behind config that defaults to the charts. With that a standard league needs a model: move `ep` from `AdaptState` to the world, with the bootstrap.
4. **Dive and reach** (`next/bc_reach.ts`): the dive is taken when the table's worth of the yard it can gain (the first down or the goal line) beats its fumble risk times the table's turnover worth, instead of a fixed range.
5. **Lateral** (`rules/aiLateral.ts`): the toss is valued by the table (the yards the open man has against the drop chance times the turnover worth) instead of a fixed chance per tick; the staff's rate stays as the prior.
6. **Carrier moves** (`moves.ai.value`), then lane, scramble, throw-away, throw style, ball-or-man and rush move: the hand-set worth of each choice becomes the table's worth of what it gains and risks; each man's record still leans it.
7. **Practice snaps** (`adapt/learn.ts` `practiceTotal`), **the rules lab** (`lab/index.ts`) and **the play grade** (`warehouse/grade.ts`): read the league's table through `tableReader` instead of the engine's.
8. **The bootstrap on staffs**: it is called by the engine's callers; once step 3 lands they read the table as well, and the sim can be run twice (the second on the first's table).

**Known limits of what is built:**
- A standard (non-adaptive) league has no model and no bootstrap: with the switch on it plays on the engine's table, scaled to its touchdown's worth and nothing else.
- A snap layer that sets one of the passer's cut-offs itself (a difficulty layer) replaces the scaled one for that snap.
