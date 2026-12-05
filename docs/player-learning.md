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
876 players have one (81 B of JSON each on average with all ten decisions wired: rush moves, tackle styles and
releases gave the defenders and receivers records too); the test holds it under 100 bytes of JSON a player
(`test/league/player_learning.test.ts`), so ~70–90 KB a league save, growing only as records pick up more options.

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

## Picked without spending the play's rolls (`sideDraw`)

The three below pick their option with a side draw (`sim/learning.ts` `sideDraw`): a uniform number mixed from the
play's rng state, the player's id and the decision, without advancing the play's rng. A call of the model's option
then plays exactly as the snap did before the decision existed; only a call of another option changes the snap (held
by a test: every call forced to the model's option gives the same game as the calls switched off). The odds are a
`LearnedChoice` (`config/learning.ts`, `learnedOdds`): `modelWeight` 3 for the model's option, `otherPrior` 0 for each
other, plus `leanPerEpa` 4 a point of each option's shrunk edge (`priorTries` 12), held to ±`maxShift` 2.5. With no
record that is 91% the model's option and 4.5% each other (95/5 with two): **not today's behaviour exactly**, because
without some tries no record could learn whether an option pays. `enabled: false` on each is the old behaviour exactly.

## Wired: the pass rusher's move (`rush`)

Options: `power`, `speed`, `bull` (`line.rushMoves`). When a blocker first engages an engine-run rusher in pass
protection (`sim/trenches.ts` `trenchTick`; not the person's defender), he calls his move for the play (one a play, the
first call stands). `power` is the rush as it was (pass rush and strength against the block). While engaged, a move
adds `ratingWeight` 0.3 × (his `rating` Δ − the first blocker's) to the matchup and multiplies the shed rate
(`shedFactor`) and the pocket push toward the passer (`pushFactor`): `speed` (speed; ×1.25 shed, ×0.6 push: around the
man) and `bull` (strength; ×0.75 shed, ×1.5 push: walks him back into the passer). Defensive: his record earns the
snap's EPA negated.

## Wired: the tackler's style (`tackle`)

Options: `wrap`, `hit`, `dive` (`yac.tackleStyle`). An engine-run defender not tied up in a block (`sim/yac.ts`
`yacTick`; not the person's) calls his style the first time the carrier comes within his reach, a dive's reach
included, and keeps it for the play. `wrap` is every tackle as it was. `hit`: his chance × 0.85 (about four misses for
every one a wrap gives up at the standard 0.95 a tick), a made tackle stops the carrier 1 yard shorter (`stopYds`) and
the fumble chance doubles (`fumbleFactor`). `dive`: he tries from 0.6 yd further out (`reachYds`) at 0.8 of the chance,
a miss keeps him down 2.5 times as long, a made one lets the carrier fall 0.5 yd further. Defensive. The person's dive
(`sim/human.ts`) is his own button and is not this decision.

## Wired: the receiver's release (`release`)

Options: `stem`, `stutter` (`routes.release`, `sim/release.ts`). On a pass the engine's QB throws (not a person's:
the routes he reads stay as drawn), each receiver running a route calls his release at the snap, before the QB's
progression reads the routes' timing. `stem` is the route as it was. `stutter`: he holds at the line `holdMs` 250 (the
route and its break times start that much later; `ActivePath.holdUntilMs`, read by `followPath`, so the QB's look-ahead
sees it too), and when he goes each man defender on him (`defense.assignments`, not the person's) bites with chance
`bite.chance` 0.5 + `perRouteRunning` 0.3 × his route-running Δ − `perCoverage` 0.3 × the defender's coverage Δ (a side
draw), stumbling `stumbleMs` 400 at the missed-tackle stun's speed. Zone defenders don't bite: a stutter against zone
only costs time, so his record learns what his stutters earn against the defenses he meets.

In league games (`REPORT=1`, 3 games each): speed rushes 4.8% of 997 calls with no record, 27.2% when they've paid;
bull rushes 3.8% → 1.1% when they've cost; big hits 6.4% of 374 → 32.2% when they've paid; dives 4.5% → 1.1% when
they've cost; stutters 5.3% of 1,055 releases → 22.6% when they've paid, 0.6% when they've cost.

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

Rush moves, tackle styles and releases (2026-12-05), the same 40 games before and after (sacks over dropbacks: attempts
plus sacks):

| | ppg | yards a carry | completion | yards an attempt | INT rate | sack rate |
| --- | --- | --- | --- | --- | --- | --- |
| 40 games, before | 24.56 | 4.53 | 69.2% | 7.96 | 1.72% | 4.29% |
| 40 games, after | 25.36 | 4.52 | 68.6% | 8.13 | 1.68% | 5.21% |
| after a season, records off, before | 25.51 | 4.41 | 69.6% | 8.22 | 2.16% | 3.97% |
| after a season, records off, after | 25.98 | 4.52 | 68.5% | 8.48 | 2.04% | 5.34% |
| after a season, records on, before | 26.88 | 4.80 | 69.1% | 8.45 | 2.45% | 5.54% |
| after a season, records on, after | 26.82 | 4.67 | 67.5% | 8.53 | 1.97% | 6.08% |

How much of that is the draw: with all three calls off the 40 games are bit for bit the "before" row (24.56, 4.29%
sacks); with one call on at a time they give 23.95 ppg / 5.26% sacks (rush), 24.20 / 5.25% (tackle; it can't touch a
sack), 23.81 / 4.84% (release). A call that differs on one snap changes every snap after it in that game, so 40 games
swing about a point of ppg and a point of sack rate on the draw alone. Off the league, 1,500 neutral snaps
(`engine/test/boxScore.test.ts`'s seed set) give 4.0% sacks off, 5.4% with rush moves alone, 4.8% with all three:
inside the 3.5–8.5% band, and the likeliest real move is rush moves adding sacks (the speed rush sheds more). Records on
vs off after a season: +0.84 ppg (+3.2%).

## Next, in order (each a small follow-up PR)

Ordered by how much a player's own results should matter and how cleanly a decision maps to one snap's EPA.

1. **QB: read / target choice** (`throwOptions`, `progressionLook`, `requiredValue`). The QB already scores options by
   EPA; his own record per route family (or per target slot) would shift the score. Options are open-ended, so the
   decision needs a small fixed key set (route family × depth band) before it fits `DECISIONS`.
2. **Pass rusher: more moves** (swim, spin) once the engine models hands and leverage at the block; append them to
   `DECISIONS.rush` (never reorder).
3. **Receiver release against press**: the engine has no press alignment or jam yet; once it does, a release that
   beats the jam (and a corner's press-or-off call) plug in beside `stem`/`stutter`.
4. **Blockers: who to block** (`sim/trenches.ts` `assign`): assignment is a matching, not a personal choice; leave to
   the staff level (the adaptive league already learns schemes).

Done: touch vs bullet, the back's lane, AI laterals, ball or man, rush moves, tackle styles, releases (above).

Staffs learn the same way (`src/league/adapt/choose.ts`, the one adaptive chooser): today's rule as the prior, film
EPA shrunk toward the decision's mean as the pull, an exploration floor. Plays (runs and passes from one book),
defensive calls and packages, fourth down and the try all go through it; see CLAUDE.md, "One adaptive chooser".

Defensive decisions credit the negated snap EPA. Decisions that need options the engine doesn't have yet add those
options first, each with the engine's model as the no-record behaviour, so the golden fingerprint moves once per
decision.
