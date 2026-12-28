# The carrier decides on a man who will reach him (2026-12-28)

**Since then ([moves_one_rule](moves_one_rule.md)):** the table is re-measured on corrected move odds and now shown to pay (+0.014 ± 0.003 points a decision on two unseen leagues); the shipped fit was compared with the twelve-cell one on five unseen leagues and stays; the stiff-arm is used. The numbers below are from before.

Follows [move_contact_physics](move_contact_physics.md). Everything here is behind the same engine switch, `moves.contact`, **still off**; off, every game is bit for bit what it was (LONG pins 21 of 21). No number in it is tuned to a count or a test.

Why: with `moves.contact` and `moves.ai.ev` both on, the chooser's table did not predict on a league it never saw (predicted +0.0048 points a decision, measured −0.0023 ± 0.0030), and carriers hurdled 13.9 times a game. The measured cause: with no move, the man the carrier decided on got a tackle try on only 49% of those snaps (84% when contact was under 0.15 s away, 31% over 0.7 s). He was making moves at men who would never have reached him.

## What changed

1. **He decides late** (`sim/aiMoves.ts` `decideMs`). With the switch on he does not decide on a man when he first sees him (`moves.ai.seeMs`, 0.9 s from contact) but when contact is as near as the earliest any kind is aimed: the middle of the juke's window, 0.325 s. That is derived from the moves' own windows, not a new dial. It is the last moment every kind can still be sent on time; a kind with less time than it needs is already counted down by `planShare`.
2. **Only a man whose run reaches him** (`reaches`). If both men keep their lines and the tackler's closest approach (`passYds`) is outside his own reach, the carrier does not decide on him: running on is what beats that man. He is looked at again every tick, so a man who turns into him is decided on then.
3. **No move is measured like with like.** The forks are taken at the decision, so they now compare a move with running on against a man who is 0.3 s away and on course, including the times he still never gets there. Nothing else was needed for this.
4. **`EvCell.miss` and `EvMeasured.perMiss` are gone** (and `heldCost`). Its slopes moved between rounds (spin −0.07, then 0.79) and with it the table predicted worse on the unseen league than without it.
5. **`gain` and `held` are measured against the carrier's own odds** (`test/league/move_ev_measure.ts` `byOdds`, `fitTable(rows, 'odds')`), one pair a kind. See "Why the plain averages misled" below.
6. **A hurdle goes over a man who is coming in** (`sim/moves.ts` `moveChance`). See "The hurdle".

## Does he now decide about a man who reaches him

Forks, 120 games of league 31 (14,300 decisions; 123 a game, down from 182):

| contact in | share of decisions | the man gets a try with no move | he makes the tackle |
| --- | --- | --- | --- |
| under 0.1 s | 14% | 85% | 78% |
| 0.1 to 0.2 s | 16% | 79% | 69% |
| 0.2 to 0.3 s | 50% | 67% | 57% |
| 0.3 s and over | 21% | 62% | 54% |
| all | | **70%** (was 49%) | 61% (was 43%) |

Not 100%: three in ten times the man on course still gets no try. Guess, not measured: another defender gets there first, a blocker picks him up, or the carrier's own steering in the next 0.3 s takes him clear. A probability-of-reach term by time and angle was not added; deciding later did most of it and the table's `sent` and `hit` carry the rest per cell.

## Why the plain averages misled

The chooser's value for a kind is a straight line in the chance he beats the man: `beat × gain − held × held`. The first table set `gain` to the average points when a move beat its man and `held` to what was left per held move. Those are right at the average decision. They are wrong where the chooser moves, and always the same way: on league 4242, where the cell table picked the juke (4,358 decisions), the model had the beat rate right (0.191 against 0.188) and still predicted +0.033 a decision against a measured +0.004, because a beat there was worth 0.34, not 0.39, and a hold cost 0.087, not 0.064. The men a carrier is likeliest to beat are the men likeliest to miss him anyway: beating them gains less, and failing against them costs more.

So `gain` and `held` are now the two numbers that make the chooser's line say what the forks measured as his odds vary: the least-squares line of a decision's points over no move on his chance to beat the man. One pair a kind; `sent` and `hit` stay a cell's own.

Leagues 4242 and 2027:

| kind | `gain` plain average | `gain` by odds | `held` plain average | `held` by odds |
| --- | --- | --- | --- | --- |
| juke | 0.36 | 0.22 | 0.10 | 0.08 |
| spin | 0.39 | 0.19 | 0.15 | 0.11 |
| stiff-arm | 0.55 | 0.08 | 0.10 | 0.07 |
| truck | 0.42 | 0.24 | 0.13 | 0.11 |
| hurdle | 0.45 | 0.37 | 0.17 | 0.16 |

Three ways of measuring were crossed between two leagues (4242 and 2027, 120 games each, fitted on one and checked on the other, both directions), points a decision:

| fit | predicted | measured | where it moves: predicted | measured |
| --- | --- | --- | --- | --- |
| twelve cells, plain averages | +0.0090 / +0.0163 | +0.0033 ± 0.0039 / −0.0009 ± 0.0043 | +0.036 / +0.042 | +0.013 ± 0.015 / −0.002 ± 0.011 |
| one pair a kind, plain averages | +0.0063 / +0.0115 | −0.0007 ± 0.0035 / −0.0056 ± 0.0038 | +0.032 / +0.037 | −0.004 ± 0.017 / −0.018 ± 0.012 |
| one pair a kind, by odds | +0.0019 / +0.0030 | +0.0025 ± 0.0024 / −0.0007 ± 0.0028 | +0.020 / +0.019 | +0.026 ± 0.025 / −0.004 ± 0.017 |

Only the last predicts within about one standard error in both directions (0.3 and 1.3). It is not a patch on the answer: it changes what is measured, not a level, and it was chosen on these two leagues and then checked on a third.

## The check on a league it never saw

Table fitted on leagues 4242 and 2027 together (240 games, 29,658 decisions), played and forked on **league 31** (120 games, 14,300 decisions), which neither the fit nor the choice of method saw:

| | predicted | measured |
| --- | --- | --- |
| points a decision, all decisions | **+0.0026** | **+0.0058 ± 0.0027** |
| where it moves (14% of decisions) | **+0.020** | **+0.044 ± 0.020** |

Both within 1.2 standard errors, and the table errs low, not high. Whether moves are worth something where it sends them is not shown: the +0.044 here did not repeat (below).

By who moves (league 31, the decisions where the table picks a move):

| | share of his decisions he moves on | picks | predicted | measured |
| --- | --- | --- | --- | --- |
| light (under 205 lb) | 13% | juke 329, hurdle 85, spin 46, truck 4 | +0.015 | +0.107 ± 0.041 |
| middle | 11% | juke 453, hurdle 226, truck 192, spin 39 | +0.018 | +0.025 ± 0.033 |
| heavy (230 lb and up) | 25% | truck 272, hurdle 134, juke 105, spin 63 | +0.027 | +0.024 ± 0.030 |

By kind: juke +0.015 predicted, +0.029 ± 0.032 measured (887 picks); truck +0.020, +0.020 ± 0.042 (468); hurdle +0.031, +0.090 ± 0.037 (445); spin +0.014, +0.072 ± 0.058 (148). Light backs juke and heavy backs truck, and each is worth something; for the middle and heavy classes the measured worth is positive but not clear of zero on 120 games. **The stiff-arm is never picked** (once in 1,949): by odds a stiff-arm that beats its man is worth only 0.08 points over no move. Guess: the men a stiff-arm beats are small men on big backs, who were being run through anyway. That is a finding about the stiff-arm's physics for a later piece, not something to lift here.

## The hurdle

In the drill an average back's hurdle beat the first tackler 0.36 of the time, a juke 0.28. In football a hurdle works on a man who has left his feet or dropped his pads to hit low, and almost never on a man who has broken down and is standing square with his arms free.

**What the engine ignores:** a tackler has no posture. The hurdle's odds read the two men's ratings and heights (`sizedHurdle`) and nothing about whether the man is coming in or standing up. **What it already has:** the failed hurdle's cost. A held hurdle doubles the tackle chance of the man who stopped it (`failTackleFactor`), leaves him exposed for 0.6 s (`exposedMs`) and doubles his fumble chance (`fumbleFactor`); measured, a held hurdle already costs the most of any kind (0.16 points against 0.07 to 0.11). So the cost was not the gap, and nothing was added to it.

**What is modelled:** with the switch on, the hurdle's odds are multiplied by the share of his top speed the tackler is carrying at the carrier (`into(tackler, carrier)`, floored at 0). A man coming in at full speed is committed and low; a man who has broken down (the engine's defenders already slow and square up before contact, `defense` break-down) is standing up, and catches him in the air; a man standing still cannot be hurdled. It is a stand-in for posture, said plainly: the engine still does not know a dive from a wrap.

| drill, first try missed | no move | juke | spin | hurdle |
| --- | --- | --- | --- | --- |
| before | 0.20 | 0.28 | 0.35 | 0.36 |
| now | 0.19 | 0.25 | 0.35 | 0.19 |

(The juke's small change is the later decision: the drill's carrier decides as the league's do.) Hurdle by jumping 50 / 70 / 85 / 99: 0.12 / 0.16 / 0.19 / 0.22. In league games (48, both switches on) hurdles went from 13.9 a game to **2.8**, 1.0 of them beating the man; per 100 touches by jumping third 1.5 / 1.1 / 6.1 (won 22% / 35% / 41%). The best jumpers hurdle four times as often as the rest and win twice as often. Nothing was set to reach that.

With a house rule that pays a point for a hurdle (24 games): for any hurdle, 74.2 a game (76 / 78 / 79 per 100 touches by jumping third), 74.2 rule points; for a hurdle that beats its man, 44.5 a game (37 / 47 / 56 per 100 by jumping third), 10.9 rule points. The rule moves it because the points demand it, and under the rule that needs a win the better jumpers do it more.

## League, 48 games (seed 7), per game both teams

| | points | yards a carry | broken tackles | moves (juke / spin / stiff-arm / truck / hurdle) |
| --- | --- | --- | --- | --- |
| everything off | 39.3 | 3.59 | 41.7 | 25.1 (6.7 / 2.2 / 3.8 / 11.9 / 0.5) |
| `moves.ai.ev` only | 49.6 | 4.45 | 76.3 | 113.2 (61.9 / 0.4 / 38.9 / 9.3 / 2.7) |
| `moves.contact` only | 29.8 | 3.16 | 14.9 | 2.9 (0.9 / 0.5 / 0.3 / 1.2 / 0.1) |
| both | 30.1 | 3.13 | 16.9 | 11.0 (4.4 / 0.6 / 0.0 / 3.1 / 2.8) |

Both on, per 100 touches by weight (light / middle / heavy): juke 7.0 / 3.9 / 3.5; truck 0.1 / 2.2 / 13.0; hurdle 2.2 / 3.0 / 3.9; spin 1.0 / 0.3 / 1.3; broken tackles a touch 0.14 / 0.17 / 0.27; yards a carry 2.92 / 3.22 / 2.73.

(The off columns differ a little from the last file's because main moved under them: #542.)

## Not right yet

- **Yards a carry (3.13) and points (30) are under football** with tackling right. That is blocking and run fits, another piece of work; nothing here makes it up.
- **The stiff-arm is not used** (above).
- **Eleven moves a game is few.** It is what the measured points say with tackling at 16% missed; if run blocking gives carriers more room, the table must be measured again.
- **Nine unedited tests fail with both switches on** (scratch copy, none edited, all pass as shipped with the switches off), the same nine as before: body "a juke does not care" (0.057 against 0.05), counterMatrix poach 0.381 (wants 0.4), two bc_stumble fixtures, one next_rf_fits fixture, three person-move rates in carrier_moves (truck 7.8% wants over 20%, juke 22 beats wants over 30, stick juke 15% wants over 20%), truck 55% (wants 65%). They belong to the re-pin PR that switches this on, with J's OK.
- The table was fitted on games played under earlier cell tables and checked on games played under itself; it held. A round fitted on its own games was not run.

## Re-measuring

`forkDecisions(games, { moves: { contact: { enabled: true } } })`, `fitTable(rows, 'odds')` on two leagues, write `moves.ai.ev.contact`, then `calibration` on a third league played under the new table. Report predicted against measured, overall and where it moves.

## After the independent review of #548 (2026-12-28)

**Calibrated, yes; shown to pay, no.** Every check so far, points a decision (the last three with `run.bodies` on as well, 120 games each; 777 is the reviewer's own league, 100 games):

| league | predicted, all | measured, all | predicted, where he moves | measured, where he moves |
| --- | --- | --- | --- | --- |
| 31 (this file's check) | +0.0026 | +0.0058 ± 0.0027 | +0.020 | +0.044 ± 0.020 |
| 777, never used before | +0.0020 | +0.0011 ± 0.0027 | +0.017 | +0.010 ± 0.023 |
| 4242, `run.bodies` on | +0.0021 | +0.0032 ± 0.0033 | +0.018 | +0.027 ± 0.028 |
| 2027, `run.bodies` on | +0.0019 | +0.0037 ± 0.0029 | +0.018 | +0.035 ± 0.027 |
| 31, `run.bodies` on | +0.0024 | +0.0011 ± 0.0031 | +0.019 | +0.009 ± 0.025 |

The table says what the games say, in every league. No single league shows the moves worth more than nothing. The light backs' row above (+0.015 predicted, +0.107 ± 0.041 measured) is 2.2 standard errors off.

**A lead to settle before the switch goes on: the fit was chosen for predicting, not for points earned.** The reviewer fitted both methods on two of the three `run.bodies` leagues and scored the third, all three ways: the twelve-cell table this file rejects earned +0.0070 ± 0.0028 a decision, the one that ships +0.0002 ± 0.0018 (paired difference +0.0068 ± 0.0023). On league 777 the difference was +0.0023 ± 0.0033, and the cross above shows none. The cells still promise more than they pay. Expected points drive the choice, so the held-out points earned decide between them, on leagues neither has seen.

Fixed:
- **A hurdle over a man chasing from behind**: he was "coming in at him" by the speed alone (an elite jumper 0.435). The man has to be in front.
- **A stated floor holds** (`minChance`): the chain drill's sure hurdle would have failed on a standing man.

Known:
- Deciding at 0.325 s cuts off a carrier's early timing errors, so `awareness` counts for less: a hurdle keeps 0.81 of its odds at awareness 20 and 0.93 at 90 (0.56 and 0.85 when he decided at 0.9 s).
- `reaches` comes before the expected-points choice: under a rule that pays for any hurdle, a man passing just out of reach is not weighed.
- `moves.ai.seeMs` is not read while `moves.contact` is on.
- He does not know that a blocker's body screens a man ([run_blocking](run_blocking.md)) and can spend a move on him; rare (7 screens of a free man in 3 games).
