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

Cost: the carrier's move record is at most 12 integers a player. After one 32-team season about 1,000 players have
one; the test holds it under 80 bytes of JSON a player (`test/league/player_learning.test.ts`), so ~70 KB a league
save, growing only as records pick up more options.

Shrinkage: an option's EPA a play is `(priorTries × his average + EPA summed) / (priorTries + tries)`. A few lucky
plays barely move him; a career of them does. Each decision documents how the edge moves it, with a cap.

## Wired: the carrier's move on a closing tackler (`move`)

Options: `none`, `juke`, `spin`, `stiffArm`, `truck`, `hurdle`. Each closing tackler is one decision (`none` when he
lets it be). `moves.ai.learn` (`engine/src/config/moves.ts`): `priorTries` 12; each kind's lean moves `leanPerEpa` 2
log-units a point of edge; the try-or-not curve moves `attemptPerEpa` 2 logits a point of his moves' edge over his
no-move plays; each shift is held to ±`maxShift` 2.

## Next, in order (each a small follow-up PR)

Ordered by how much a player's own results should matter and how cleanly a decision maps to one snap's EPA.

1. **QB: scramble vs keep looking** (`sim/qbTick.ts` `tryScramble`, `scrambleRoom`). Options `stay`, `scramble`. A
   mobile QB whose scrambles pay should leave the pocket sooner. One decision a play, EPA is the play's.
2. **QB: throw it away vs take the sack / force it** (`policies/heuristicQb.ts`, `pocketExpiryQb.ts`, `qb.throwaway`).
   Options `throwaway`, `hold`, `force`. Clean: one per play.
3. **QB: touch vs bullet** (the throw style the heuristic QB picks). Options `touch`, `bullet`, by depth band.
4. **QB: read / target choice** (`throwOptions`, `progressionLook`, `requiredValue`). The QB already scores options by
   EPA; his own record per route family (or per target slot) would shift the score. Options are open-ended, so the
   decision needs a small fixed key set (route family × depth band) before it fits `DECISIONS`.
5. **Ball carrier: cut-back vs bounce vs straight** (`policies/afterCatch.ts` `carrierAim`, `sim/run.ts`). Options by
   aim side relative to the design. Ties to run schemes; read after moves.
6. **Ball carrier: lateral or not** (`sim/lateral.ts`, `yac.lateral.aiChancePerTick`, off by default). Options
   `keep`, `lateral`. Only matters in sandbox leagues that turn AI laterals on.
7. **Pass rusher: rush move** (`sim/trenches.ts` `engagementDiff`, sheds). Today a shed is one rated roll; to learn,
   the rush needs named moves (speed, bull, swim, spin) as options first. Credit: the snap's EPA from the defense's
   side (negated).
8. **Defender: play the ball vs play the man** at the catch point (`sim/contest.ts`, `policies/coverageDefense.ts`
   technique breaks). Options `ball`, `man`. Negated EPA.
9. **Tackler: wrap vs hit vs dive** (`sim/yac.ts` `tackleChance`, `approachFactor`; the person's dive in
   `sim/human.ts`). The AI tackler has one approach today; options come first.
10. **Receiver release** (press release vs stem): needs release options in routes before it can learn.
11. **Blockers: who to block** (`sim/trenches.ts` `assign`): assignment is a matching, not a personal choice; leave to
    the staff level (the adaptive league already learns schemes).

Defensive decisions credit the negated snap EPA. Decisions that need options the engine doesn't have yet (7, 9, 10)
add those options first, each with the engine's model as the no-record behaviour, so the golden fingerprint moves
once per decision.
