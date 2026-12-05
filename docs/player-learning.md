# Player learning

J, 2026-12-04: "It's all players. They learn what's working and not working for them on an EPA/play basis and lean in."

## The mechanism

Every AI decision a player makes for himself is a choice among a fixed list of options. Each player keeps his own
record of those choices: per decision, per option, how often he chose it and the summed EPA of the plays he chose it
on. The engine reads the record when it makes that decision and leans toward what has worked for him.

| Part | Where |
| --- | --- |
| Decisions and their options (fixed order, append only) | `engine/src/config/learning.ts` `DECISIONS` |
| The record: `Tendencies` (per decision, `[tries₀, epa₀, tries₁, epa₁, …]`, EPA in hundredths) | `engine/src/config/learning.ts` |
| Reading it: each option's EPA a play shrunk toward his own average (`priorTries`), as an edge over that average | `engine/src/sim/learning.ts` `shrunkEpaEdges` |
| Into a snap: plain data on the setup, by player id | `PlaySetup.tendencies` → `PlayState.tendencies` |
| Out of a snap: each decision the engine made for a player | `PlayState.decisions` (`[player, decision, option]`) |
| A league game adds the snap's EPA (scrimmage snaps; the league's EP model) to each decision | `src/league/match.ts` → `GameResult.learned` |
| The season sums it week by week; the next week's games read career + season so far | `LeagueSeason.learned`, `GameContext.learnBase` / `tendencies` (`withFilm`) |
| The career record, kept with the world; players who leave the league leave it | `LeagueWorld.tendencies` (`recordsAfter`) |
| Replays: the record is part of the player's `dim_player` version | play log schema 6, pack v6 |

Deterministic: the record is data the host hands in; the engine adds no clock and no roll for it. No record (the
tutorial, quick play, a franchise game on the game screen today) means the engine's model alone.

Cost: the carrier's move record is at most 12 integers a player, a QB's scramble and pressure records 4 and 6. After one 32-team season about 1,000 players have
one; the test holds it under 80 bytes of JSON a player (`test/league/player_learning.test.ts`), so ~70 KB a league
save, growing only as records pick up more options.

Shrinkage: an option's EPA a play is `(priorTries × his average + EPA summed) / (priorTries + tries)`. A few lucky
plays barely move him; a career of them does. Each decision documents how the edge moves it, with a cap.

## Wired: the carrier's move on a closing tackler (`move`)

Options: `none`, `juke`, `spin`, `stiffArm`, `truck`, `hurdle`. Each closing tackler is one decision (`none` when he
lets it be).

Whether he tries one is a question of expected points, not odds (`moves.ai.attempt`, `moves.ai.value`): each kind's
worth on this man is its chance to beat him (the model's `moveChance` × `hit`) × the points a win adds (`gain`), minus
the chance it fails × the points a failed move costs (`cost`), both against taking the man on with no move. The move
he'd pick is worth those values weighed by his lean odds; he tries with `min` + (`max` − `min`) ×
σ(`perValue` × (value − `pivot`) + his record's shift). `hit`, `gain` and `cost` are measured on the engine's own moves:
league snaps replayed from the play log and forked at every decision into no move and each kind forced, all played to
the whistle and scored in EPA (`test/league/move_value_measure.ts`; `LONG=1 test/league/ai_moves.test.ts` checks the
config against a fresh measurement). On 40 games (7,060 decisions):

| Kind | hit | gain (EPA) | cost (EPA) | yards on a win | yards on a loss |
| --- | --- | --- | --- | --- | --- |
| juke | 0.67 | 0.374 | 0.023 | +3.2 | −0.1 |
| spin | 0.64 | 0.289 | 0.086 | +2.7 | −0.6 |
| stiff-arm | 0.68 | 0.378 | 0.037 | +3.7 | −0.3 |
| truck | 0.68 | 0.369 | 0.064 | +3.6 | −0.5 |
| hurdle | 0.57 | 0.397 | 0.106 | +3.4 | −0.5 |

A failed move costs little and a won one gains a lot, so nearly every move is worth something; `pivot` (0.12 points)
asks a move to clear no move by a margin, which keeps a league's scoring within 10% of one without moves. The 329 lb
tackle at back trucks the corners and backers he meets (his trucks win most of the time); a 190 lb back facing a
backer jukes or spins and never trucks (a truck that wins 17% is worth less than nothing).

Learning: `moves.ai.learn`: `priorTries` 12; each kind's lean moves `leanPerEpa` 4 log-units a point of edge; the
try-or-not curve moves `attemptPerEpa` 4 logits a point of his moves' edge over his no-move plays; each shift is held to
±`maxShift` 2.5.

## Wired: the QB's scramble (`scramble`)

Options: `stay`, `scramble`. When he has room and a reason to go (`sim/qbTick.ts` `tryScramble`: he'd throw it away,
time's up, or he's past his last read and still holding), a seeded roll on `qb.scramble.chance` × his speed and
elusiveness decides. His record moves the roll's logit `qb.scramble.learn.perEpa` (4) per point his scrambles have
gained over his stays (`priorTries` 12), held to ±`maxShift` 2.5 (`scrambleChance`). He may roll on several ticks; it
is one decision a play and the last call stands (`setDecision`). No record: the same chance and the same single roll as
before.

## Wired: under pressure with nobody worth a throw (`throwaway`)

Options: `throwaway`, `hold`, `force`. The heuristic QB, pressured with no option worth a throw
(`policies/heuristicQb.ts`), used to follow one rule: in the pocket hold for `pressure.holdMs`, else throw it away. That
rule is now the model's call among three (`qb.pressure.choice`, `pressureOdds`): log-weights `modelWeight` 3 for the
rule's call, `forcePrior` 0.5 for forcing it to his best option anyway, 0 for the other, plus `leanPerEpa` 4 per point of
each option's shrunk edge (±`maxShift` 2.5); a seeded roll picks. With no record that's 88% the rule's call, 7% force,
4% the other: forcing it a little is what lets a record learn whether it pays. One decision a play, the last call
stands.

In six league games each (`test/league/player_learning.test.ts`, `REPORT=1` prints): a QB whose scrambles have paid takes
every chance to run (68% of chances with no record, 100% with a paying one); one whose forced throws cost him throws it
away more (60% → 70%) and never forces it.

## Next, in order (each a small follow-up PR)

Ordered by how much a player's own results should matter and how cleanly a decision maps to one snap's EPA.

1. **QB: touch vs bullet** (the throw style the heuristic QB picks). Options `touch`, `bullet`, by depth band.
2. **QB: read / target choice** (`throwOptions`, `progressionLook`, `requiredValue`). The QB already scores options by
   EPA; his own record per route family (or per target slot) would shift the score. Options are open-ended, so the
   decision needs a small fixed key set (route family × depth band) before it fits `DECISIONS`.
3. **Ball carrier: cut-back vs bounce vs straight** (`policies/afterCatch.ts` `carrierAim`, `sim/run.ts`). Options by
   aim side relative to the design. Ties to run schemes; read after moves.
4. **Ball carrier: lateral or not** (`sim/lateral.ts`, `yac.lateral.aiChancePerTick`, off by default). Options
   `keep`, `lateral`. Only matters in sandbox leagues that turn AI laterals on.
5. **Pass rusher: rush move** (`sim/trenches.ts` `engagementDiff`, sheds). Today a shed is one rated roll; to learn,
   the rush needs named moves (speed, bull, swim, spin) as options first. Credit: the snap's EPA from the defense's
   side (negated).
6. **Defender: play the ball vs play the man** at the catch point (`sim/contest.ts`, `policies/coverageDefense.ts`
   technique breaks). Options `ball`, `man`. Negated EPA.
7. **Tackler: wrap vs hit vs dive** (`sim/yac.ts` `tackleChance`, `approachFactor`; the person's dive in
   `sim/human.ts`). The AI tackler has one approach today; options come first.
8. **Receiver release** (press release vs stem): needs release options in routes before it can learn.
9. **Blockers: who to block** (`sim/trenches.ts` `assign`): assignment is a matching, not a personal choice; leave to
    the staff level (the adaptive league already learns schemes).

Defensive decisions credit the negated snap EPA. Decisions that need options the engine doesn't have yet (5, 7, 8)
add those options first, each with the engine's model as the no-record behaviour, so the golden fingerprint moves
once per decision.
