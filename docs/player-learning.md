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

Cost: the carrier's move record is at most 12 integers a player, every other record 4 or 6. After one 32-team season
about 600–1,000 players have one (56 B of JSON each on average with all seven decisions wired); the test holds it under 80 bytes of JSON a player (`test/league/player_learning.test.ts`), so ~70 KB a league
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

In league games (`test/league/player_learning.test.ts`, `REPORT=1` prints; 12 games for the scramble): a QB whose
scrambles have paid takes nearly every chance to run (62% of chances with no record, 97% with a paying one, 5% when they
have cost him); one whose forced throws cost him throws it away more (65% → 83%) and never forces it.

## Wired: touch or bullet (`styleShort`, `styleDeep`)

Options: `touch`, `bullet` (`THROW_STYLES` order), one decision for throws short of `qb.style.deepAirYds` (15) in the
air and one for throws past it: a bullet is a different bet deep, so the two records are kept apart. The heuristic QB
used to throw every ball `defaultThrowStyle` (touch). Now, once a throw is decided (`sim/qbTick.ts` `pickThrowStyle`,
`throwStyleOdds`), log-weights `modelWeight` 3 for the default style and `otherPrior` 0 for the other, plus
`leanPerEpa` 4 per point of each option's shrunk edge (±`maxShift` 2.5); a seeded roll picks; a bullet is re-aimed for
its own flight (`aimAt` with the style) and the windup carries its style. With no record that's 95% touch, 5% bullet:
the bullets are what lets a record learn. `qb.style.enabled: false` is the old behaviour exactly (no roll).

**Not today's behaviour with no record:** a throw that was always touch is now a bullet one time in twenty, and every
throw spends one roll, so the rest of the snap's rolls shift. Without some bullets no record could ever learn one.

## Wired: the back's lane (`runLane`)

Options: `straight` (the read at the hole), `cutback` (a read left of it, `reads` < 0), `bounce` (right of it, > 0). The
engine-run carrier reads the play's lanes at the handoff (`sim/run.ts` `readLane`) and re-reads until he's through the
line (`rereadLane`); each lane's score gains `run.learn.yardsPerEpa` (6) yards of room per point of that kind's shrunk
edge in his record, held to ±`maxShiftYds` (3). No roll: with no record the read is exactly what it was. The lane he
ends on is the decision (the last read stands). A person carrying the ball neither leans nor writes one down.

## Wired: an AI carrier's lateral (`lateral`)

Options: `keep`, `lateral`. Only while `yac.lateral.aiChancePerTick` > 0 (the sandbox; 0 by default: no roll, no
decision, nothing changes). Each tick's roll is the carrier's decision for the play (a toss ends his carry, so it stands);
his record moves the chance's logit `yac.lateral.learn.perEpa` (4) per point his tosses earned over his keeps
(±`maxShift` 2.5; `rules/aiLateral.ts` `lateralChance`). No record: the chance alone, the same single roll.

## Wired: ball or man at the catch point (`catchPoint`)

Options: `ball`, `man`. A defensive decision: his record earns the snap's EPA negated (`DEFENSE_DECISIONS`,
`creditOf`, applied in `src/league/match.ts`). When a thrown ball (not a lateral) arrives, each engine-run defender in
reach of it (the contest's own list; not the person's defender) calls it (`sim/contest.ts` `catchPointCalls`,
`catchPointOdds`, `defense.catchPoint`): play the ball (what every defender did: a won ball is a pick
`resolution.interceptChance` of the time) or play the man (through the receiver's hands: `manBonus` 0.15 on his contest
score, about half again his odds at the contest's temperature, but `manInterceptChance` 0: a won ball is knocked away).
Log-weights `modelWeight` 3 for the ball, `manPrior` 0 for the man, `leanPerEpa` 4 a point (±`maxShift` 2.5); a seeded
roll for each. `enabled: false` is the old behaviour exactly.

**Not today's behaviour with no record:** 5% of calls are the man, and each defender in reach spends a roll. Contested
balls are rare (about a dozen calls a league game), so the league moves little.

In league games (`REPORT=1`, 4 games each, 12 for the catch point): short bullets 7.8% of 193 throws with no record,
20.4% when they've paid, 0.5% when they've cost; cutbacks 5.5% of 235 runs → 24.8% when they've paid, 0% when they've
cost; with AI laterals on at 1% a tick, tosses on 8.0% of 451 carries → 27.1% / 1.5%; the man at the catch point 3.4% of
207 calls → 18.0% / 0%.

## What it did to the league (2026-12-05)

The same 40 league games (`measureMoves`: the first 40 of a 32-team league's first season, and after one simmed season
40 games of the next with records off and on), before these four decisions and after:

| | ppg | yards a carry | completion | yards an attempt | INT rate |
| --- | --- | --- | --- | --- | --- |
| 40 games, before | 24.55 | 4.44 | 69.2% | 8.30 | 1.87% |
| 40 games, after | 24.56 | 4.53 | 69.2% | 7.96 | 1.72% |
| after a season, records off, before | 23.82 | 4.53 | 70.4% | 8.09 | 1.82% |
| after a season, records off, after | 25.51 | 4.41 | 69.6% | 8.22 | 2.16% |
| after a season, records on, before | 24.70 | 4.75 | 69.5% | 7.94 | 1.87% |
| after a season, records on, after | 26.88 | 4.80 | 69.1% | 8.45 | 2.45% |

The first rows are the same rosters, so they show the new decisions with no record: about the same. The season rows
are not the same rosters: the season before them played differently (injuries, the draft, development), so their swing
(+1.7 ppg with records off) is mostly a different league, not the decisions. Records on vs off within a row is the clean
comparison: +0.88 ppg before, +1.37 after (within the 10% the LONG test holds).

## Next, in order (each a small follow-up PR)

Ordered by how much a player's own results should matter and how cleanly a decision maps to one snap's EPA.

1. **QB: read / target choice** (`throwOptions`, `progressionLook`, `requiredValue`). The QB already scores options by
   EPA; his own record per route family (or per target slot) would shift the score. Options are open-ended, so the
   decision needs a small fixed key set (route family × depth band) before it fits `DECISIONS`.
2. **Pass rusher: rush move** (`sim/trenches.ts` `engagementDiff`, sheds). Today a shed is one rated roll; to learn,
   the rush needs named moves (speed, bull, swim, spin) as options first. Credit: the snap's EPA from the defense's
   side (negated, as `catchPoint`).
3. **Tackler: wrap vs hit vs dive** (`sim/yac.ts` `tackleChance`, `approachFactor`; the person's dive in
   `sim/human.ts`). The AI tackler has one approach today; options come first.
4. **Receiver release** (press release vs stem): needs release options in routes before it can learn.
5. **Blockers: who to block** (`sim/trenches.ts` `assign`): assignment is a matching, not a personal choice; leave to
   the staff level (the adaptive league already learns schemes).

Done: touch vs bullet, the back's lane, AI laterals, ball or man (above).

Defensive decisions credit the negated snap EPA. Decisions that need options the engine doesn't have yet (2, 3, 4)
add those options first, each with the engine's model as the no-record behaviour, so the golden fingerprint moves
once per decision.
