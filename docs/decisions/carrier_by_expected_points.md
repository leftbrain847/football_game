# The carrier chooses by expected points

J, 2026-12-27: "epa drives player and coach behavior", and on the hurdle rule: "NO I DONT WANT YOU SPAMMING HURDLES BECAUSE IT GREENLIGHTS A TEST I CREATED - THE TEST SHOULD GO GREEN BECAUSE EPA DEMANDS IT".

- **What it is** (engine `moves.ai.ev`, `sim/aiMoves.ts` `evChoice`, `sim/moveRules.ts`; **ships off** until its re-pin). An engine-run carrier deciding on a closing tackler takes the option worth the most expected points among no move (0) and each kind (juke, spin, stiff-arm, truck, hurdle). A tie goes to the earlier option, no move first. Nothing is rolled for the choice, only for his timing. There is no bonus for any move, no target rate and nothing tuned toward a count.
- **A planned move ends one of three ways**, and a kind is worth their odds × what each was measured to be worth against no move:
  - **he beats the man**: the same odds a person's move gets (`moveChance`: both men's ratings and bodies, the angle) × `hit` × the share of the move his stamina covers now. Worth `gain`, or `gainOpen` when the nearest other defender ahead of him is 10 yards or more away (`openYds`): the last man beaten is worth about twice one with help behind him.
  - **he sends it and is held**: the rest of `sent`. Costs `held`.
  - **it is never sent** (the man, or somebody else, gets there first): worth nothing, as no move.
  - **Still recovering from his last move when the man arrives** (the cooldown): nothing can be sent, every kind is worth 0, he takes the hit. Measured: planning one there anyway is worth −0.003 to +0.021 points (± 0.013), nothing.
- **What the rules pay** (`rulePay`): for each house rule in order, the chance it fires at the whistle, weighed over the same three outcomes, × its points (`offensePoints` +, `defensePoints` −), less the same with no move. First match, as the series scores it. A move never sent earns no "a hurdle"; a tackle is broken for sure when he beats the man and with chance `brokeAnyway` (0.37, measured on the no-move branches) otherwise.
- **What he can know when he decides.** His to decide: `move` (the kind he gets off, or one he already sent this carry: a rule pays once a play) and `brokenTackle`. Settled: down, distance, field position, a designed run, a scramble, a catch and who made it, who is carrying, yards already gained. Still open (how the play ends: a touchdown, out of bounds, the final gain, a fumble, the tackler, a lateral): a rule that needs one is left out.
- **The old chooser stays behind the switch**, to the bit (`attempt`, `lean`, the record shift, the old `moves.ai.value`). On, none of those are read, and his own record is not added (its EPA already holds what the rules paid).

## How the values were measured (2026-12-27)

Paired counterfactuals: league games played with the switch on; at every decision (a carrier meets a closing tackler) the snap is forked on the same seed into no move and each kind forced, each branch played to the whistle and scored in EPA. 80 games, 20,385 decisions, 15,694 with the carrier recovered. The older `moves.ai.value` was measured the same way (every kind forced at every decision, so no selection by the old chooser), but before the Next gameplay features were on and at the old rate of moves; its `hit` was too high and it had no place for a move that is never sent.

| kind | sent | beats the man | whole value, points | gain (help behind / open) | held costs |
| --- | --- | --- | --- | --- | --- |
| juke | 79% | 31% | +0.069 ± 0.008 | 0.29 / 0.61 | 0.07 |
| spin | 56% | 19% | +0.014 ± 0.008 | 0.35 / 0.81 | 0.20 |
| stiff-arm | 62% | 25% | +0.063 ± 0.008 | 0.40 / 0.79 | 0.15 |
| truck | 57% | 23% | +0.043 ± 0.008 | 0.30 / 0.86 | 0.17 |
| hurdle | 57% | 22% | +0.036 ± 0.008 | 0.37 / 0.74 | 0.17 |

- **What explains a move's value**, of the things tried (his odds on the man, room behind the man, the angle, closing speed, time to contact, tacklers already met this carry, distance to the goal, run or pass): his odds (the top quarter of decisions by predicted value earned +0.09 to +0.13 for every kind but spin, the bottom quarter about 0), room behind the man (gains double with nobody within 10 yards), and whether he has recovered from his last move (which is all that "tacklers already met" was measuring). Those three are the model; the rest moved values by less than their error.
- **The model checked against a second 40 games played with it**: it predicted +0.080 points a decision and the forks measured +0.063 ± 0.009; by quarter of predicted value each kind's measured value rises with the prediction (juke 0.03, 0.03, 0.07, 0.09 against 0.00, 0.05, 0.07, 0.12 predicted).

## Why no move is rarely best

It is the physics, not the chooser, and it is the same for a person: every move goes through the same `startMove`, so a person's failed move and the AI's cost the same. A failed move costs a share of his speed, tackles 1.1 to 2 times likelier for a quarter to six tenths of a second, and (not the juke) fumbles 1.3 to 2 times likelier in that window. But the man who holds him was going to tackle him most of the time anyway (with no move a tackle is broken on 37% of these plays), so being held costs 0.07 to 0.20 points, while beating the man gains 0.3 to 0.9. At a 20 to 30% chance of beating him the move wins. Nothing was changed: whether a failed spin or hurdle should cost more is a design call for J, not a bug.

No move is best when he has not recovered from his last move (22% of decisions) and, when he has, only where every kind's odds are poor.

## What it does to games (12 league games, 32 teams, seed 7; switch off against on, no rule)

| | off | on |
| --- | --- | --- |
| moves sent a game | 23.3 | 114.7 |
| by kind (juke / spin / stiff-arm / truck / hurdle) | 6.9 / 1.8 / 3.7 / 10.5 / 0.4 | 68.0 / 0.0 / 34.1 / 11.9 / 0.7 |
| yards a carry | 3.60 | 4.46 |
| yards a catch | 10.81 | 12.91 |
| broken tackles a game | 40.2 | 77.0 |
| snaps ending in a lost fumble, a game | 1.3 | 1.0 |
| points a game | 36.7 | 49.8 |

The spin is never chosen: it is the worst-valued kind everywhere. With no rule the hurdle is rare (0.7 a game): it wins only for the best jumpers on some men.

## The hurdle rule (same 12 games, switch on)

Expected points over no move for one average back on one linebacker, head on, open field (with help behind every value is smaller, the order the same):

| jumping | he beats him | hurdle, no rule | best other | no rule | +1 a hurdle | +1 a hurdle that breaks a tackle |
| --- | --- | --- | --- | --- | --- | --- |
| 20 | 20% | 0.10 | juke 0.18 | juke | hurdle 0.67 | hurdle 0.44 |
| 40 | 24% | 0.14 | juke 0.18 | juke | hurdle 0.71 | hurdle 0.51 |
| 60 | 29% | 0.19 | juke 0.18 | hurdle | hurdle 0.76 | hurdle 0.58 |
| 80 | 33% | 0.23 | juke 0.18 | hurdle | hurdle 0.80 | hurdle 0.65 |
| 99 | 35% | 0.25 | juke 0.18 | hurdle | hurdle 0.82 | hurdle 0.68 |

| rule | hurdles a game | won | rule points a game | points a game | hurdles per 100 touches, by jumping third (low / middle / high) |
| --- | --- | --- | --- | --- | --- |
| off, +1 a hurdle | 0.4 | 0.1 | 0.4 | 37.0 | 0.5 / 0.2 / 0.5 |
| on, none | 0.7 | 0.3 | 0 | 49.8 | 0.8 / 0.3 / 1.0 |
| on, +1 a hurdle | 76.6 | 29.5 | 79.8 | 120.8 | 71 / 81 / 82 |
| on, +3 | 77.5 | 30.6 | 242.0 | 281.8 | 73 / 81 / 84 |
| on, +6 | 76.4 | 30.1 | 478.5 | 518.3 | 71 / 81 / 84 |
| on, +1 a hurdle and a broken tackle | 76.2 | 30.2 | 40.5 | 83.3 | 71 / 81 / 81 |
| on, +3 a hurdle and a broken tackle | 77.4 | 29.7 | 122.3 | 162.3 | 71 / 79 / 84 |
| on, +6 a hurdle and a broken tackle | 76.8 | 30.3 | 246.0 | 287.3 | 71 / 78 / 84 |

- **A rule that pays for "a hurdle" pays for one sent**, beaten man or not (the condition is "the carrier made this move at least once"). He gets one off 57% of the time he plans it, so +1 is worth 0.57 points against a best move worth 0.08 to 0.18: every recovered carrier's best option on the first tackler is a hurdle, whatever his jumping. That is what the rule as written pays for.
- **Adding "and a broken tackle" halves what it pays and still moves everybody**: +1 is worth 0.34 to a 20 jumper and 0.43 to a 99, both far above any other move. Jumping changes how often he collects, not whether he tries. An integer point is simply large next to a move (the best is worth under 0.2).
- **Jumping decides who hurdles only with no rule** (or would under a price well below a point, which the series does not allow).
- Rule points a game exceed hurdles won under the broken-tackle rule because a tackle broken anywhere on the play counts.

## Limits, said plainly

- Only points are valued. A rule whose outcome is a turnover, a penalty, a touchdown or a dead ball counts as 0 here (and still takes the play from later rules), so a rule that punishes a move with a turnover does not yet stop him.
- Rules that need the play's ending are left out, so "+6 for a hurdle on a touchdown" moves nobody yet.
- He decides only when a tackler closes, so he never hurdles in open field for the point.
- `sent` is one number a kind; a move chained off another (Next gameplay) can be sent during the cooldown, which the recovered test ignores (measured worth: nothing).
- The values were measured with this chooser playing; a different table changes who moves when, so they want measuring again whenever the moves' own odds or costs change (the forks: `test/league/move_value_measure.ts` is the old tool; this run added "sent", room and the cooldown to it in a scratch script, not checked in).
- **The dive for a line (`aiReach`) is not in this choice.** It is a fixed chance near a line; valuing it needs its own forked measurement (dive against no dive at each chance). Not done.

## Pins that move when it is switched on (default flipped, `LONG=1`, 2026-12-27)

`test/league/fingerprint.test.ts`: four of its five (every play in the book tick by tick, plays with a person at the controls, the full-length league games, `LONG`). `test/league/stepper.test.ts`: one of sixteen, "playGame is bit for bit what it was before the split (results and play logs)". `test/league/ai_moves.test.ts`: seven of twelve, the ones that describe the old chooser (kinds by body, sides, the mirrored clips, every kind on the tape, the fact_move rows, the 10% scoring band, the old value table). One worker was killed for memory during that run, so treat the list as at least these.

## The same blind spot elsewhere (checked in the code, 2026-12-27)

None of these reads the rules ahead of time; each sees a rule only afterwards, through the snap's EPA (`rulePoints`) landing in a record:

- The quarterback's target, throw-away, scramble and throw style (`policies/heuristicQb.ts`, `sim/qbTick.ts`): scored by openness and his record.
- The back's lane (`sim/run.ts`), an AI lateral (`rules/aiLateral.ts`: a fixed chance), the dive for a line (`sim/next/bc_reach.ts` `aiReach`: a fixed chance).
- Defenders: ball or man at the catch point (`sim/contest.ts`), the rush move, the tackle style (wrap, hit, dive), each by its own model and his record (credited the snap's EPA negated); none reads the rules.
- Play callers and the staffs' situational calls (`src/league/adapt/`): learned from snap EPA with rule points in it, so a rule reaches them after the fact, as intended in [Rules reach everyone](rules_reach_everyone.md). Fourth down by win probability (`adapt/wp.ts`) is fitted on margin and expected points from the league's film; it has no term for a rule's points on the coming play.
