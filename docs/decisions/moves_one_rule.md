# One move for a person and the computer, and what the switch-on needs (2026-12-28)

J, 2026-12-28: "a person's moves and the computer's stay identical for now. Same odds, no bonus for a person." Everything here is behind the switches that go on together (`moves.contact`, `moves.ai.ev`, `run.bodies`), **all still off**; off, every game is bit for bit what it was (LONG pins 21 of 21). Follows [move_contact_physics](move_contact_physics.md), [chooser_reach](chooser_reach.md) and [run_blocking](run_blocking.md).

## Why a well-timed move did not beat no move

Two causes, both in the engine, neither the timing cue. No new constant was added, but the second is a real raise, said plainly below.

- **A move started from the wrong odds.** Its odds start from how often this man's tackle fails anyway, and that counted only the plain miss. His clips, dives, big hits and bad angles fail too. So a move began behind standing still, and a held move is a certain tackle. `tackleHolds` (`sim/yac.ts`) now counts every way a try fails; against counted tries at tackling 30, 50 and 70 it is within 3 standard errors.
- **A stiff-arm could only lose by the angle.** Its angle term took away for a man square in front and never gave for a man at the side, which is what a stiff-arm is for (`angleTerm`, `sim/moves.ts`). The same weight (0.15) now counts from the other end, so against a man anywhere in front **every stiff-arm is 15 points likelier than before**, a person's and the computer's alike. Most of its chance in the drill is this term, and it is why stiff-arms went from 3.8 to 25 a game. The direction is reasoned; that 0.15 is the right size is not measured. J, 2026-12-28: keep it; he judges it in play.

First try fails, %, league engine settings, a person's input, 600 tries a row (`test/league/moves_at_contact.test.ts` holds the relationships):

| even men | well timed | late |
| --- | --- | --- |
| no move | 8.4 ± 1.4 | |
| juke | 32.3 ± 2.3 | 0 |
| spin | 30.6 ± 2.2 | 26.4 ± 2.2 |
| stiff-arm | 21.7 ± 2.0 | 17.1 ± 1.8 |
| truck | 27.8 ± 2.2 | 22.7 ± 2.0 |
| hurdle | 21.4 ± 2.0 | 9.9 ± 1.5 |

Every kind clearly beats no move. Good against late is clear for the juke and the hurdle; for the spin, the stiff-arm and the truck it is under two standard errors (their windows still hold most of their share 25 ms out).

| | no move | truck | stiff-arm |
| --- | --- | --- | --- |
| 235 lb back on a corner | 8.6 | 60.8 | 44.2 |
| 190 lb back on a corner | 17.2 | 34.8 | 30.3 |
| 235 lb back on a 245 lb linebacker | 6.9 | 27.8 | 23.5 |
| 190 lb back on that linebacker | 13.7 | 5.1 | 13.5 |

## The cue, and one physics

- `moveCue` (`src/game/moves.ts`) counts a juke's hop: it lights when a move sent now would work, by kind. A beaten man is laid down for his real time out (`outMs` on the move event), not the move's fixed `beatMs`.
- `engine/test/moveParity.test.ts`: for all five moves, the same carrier, tackler, contact and timing give the same chance and the same result whether the input is a person's or the computer's (as shipped, at contact, and with every feature on).
- **One difference remains, from before and shipped on:** `yac.tackleAngle.scope: 'person'` gives tacklers a shorter reach and a lower chance against a carrier a person drives. It is a bonus for a person in the tackle, not the move. J, 2026-12-28: remove it. That goes with the switch-on: alone it makes running harder today, and with the new physics and the bonus kept a person gains 9 yards a carry on All-Pro.

## The carrier's table

- **Which table (the open question of the #548 review):** both fitted on leagues 4242 and 2027, scored on five leagues neither had seen (77,535 decisions). Points a decision: shipped +0.0032 ± 0.0013, twelve cells +0.0050 ± 0.0020, difference +0.0018 ± 0.0016. Within error: **the shipped one stays**.
- **Re-measured on the odds above** by the same method (4242 and 2027, 30,686 decisions). On leagues 99 and 555 (31,417 decisions): predicted +0.017 and +0.014 a decision, measured +0.010 ± 0.005 and +0.018 ± 0.005; together **+0.014 ± 0.003**. The moves pay.
- By kind, points a move: truck +0.15 ± 0.04, spin +0.20 ± 0.07, juke +0.035 ± 0.016, stiff-arm +0.026 ± 0.011, hurdle −0.01 ± 0.02. He now moves on four in ten decisions.

## Kick returns

The returner has his real legs (the exemption is gone). What else was wrong: a punt's cover men ran at 0.9 of their own speed (`returns.punt.pursuit.speedShare`), set against a returner on slow legs; a kickoff's never did. With `run.bodies` they run at their own. 1,500 punts, all three switches on: 10.1 yards with the old legs, 11.7 with only the returner's real, **9.9 ± 0.2** with both. The band (9 ± 2.5) is unchanged. A cover man on a punt still breaks down to 0.7 of his speed inside 10 yards: that is how he closes, not his legs, so it stayed; without it, 7.8.

**Kick units** (J, 2026-12-28: "it should just be 2nd string players at those positions + the team's best returner - no inserting speed metrics"). With only the legs on, kickoffs grew from 26.5 to 28.5 yards and touchdowns in 300 from 2.0 to 6.4, because eight of the ten cover men were made linebackers (9.0 yards a second) against a returner at 9.8. Now, with `run.bodies` on, each unit is a list of positions (`next.ki.returns.units`: kickoff cover two corners, two safeties, three linebackers, a receiver, a back, a tight end and the kicker), each man on his own position's legs, and a league mans it from the depth chart (`returnPersonnel`, `src/franchise/bridge.ts`): second string first, the chart's returner, the kicker or punter himself. A thin position (tight ends, sometimes safeties) puts a starter out there; a man out of position plays on his own raw speed, and so does the kicker (an average kicker is far slower than an average safety; `ratedAt`). A kicker hurt covering stops kicking. The mix of positions is a usual one from general knowledge, not a sourced count; no long snapper yet. League men, everything on, 3,000 returns each:

| | yards | touchdowns in 300 |
| --- | --- | --- |
| kickoffs (off) | 26.7 ± 0.2 (26.5) | 3.4 ± 0.6 (1.8) |
| punts (off) | 11.7 ± 0.2 (10.6) | 6.2 ± 0.8 (1.3) |

Neutral men, 1,500 each: kickoffs 26.4, punts 8.9. **Not right yet: a punt is run all the way back about one time in fifty**, more than in football (about one in a hundred, from memory). Once the runner is past the first wave the last man is a punter on a punter's legs.

## 48 league games on the final physics (seed 7, a game, both teams)

| | points | complete | intercepted | a carry | sacks | moves |
| --- | --- | --- | --- | --- | --- | --- |
| standard, everything off | 38.2 | 60.9% | | 3.63 | | |
| standard, carriers | 39.7 | 60.3% | 2.46% | 4.32 | 8.7 | 45.9 |
| standard, carriers and AI defenders | 37.5 | 55.0% | 2.68% | 4.38 | 8.5 | |
| adaptive, everything off | 51.2 | 61.3% | | 3.83 | 9.6 | |
| adaptive, carriers | 41.1 | 61.1% | 2.41% | 4.35 | 9.1 | 41.9 |
| adaptive, carriers and AI defenders | 40.7 | 61.1% | 1.92% | 4.48 | 8.5 | |

Carriers first: AI defenders still take a standard league under 60% complete. Of the 46 moves, 25 are stiff-arms (3.8 with everything off), 22% of which beat their man; that is what the points say, and it will be seen on screen.

## Tests with the three switches on

The whole suite was run with the switches on, in pieces here and then whole on CI (5,703 tests, #551). The table below was put to J with no limit changed; what he then decided is under it.

**J's answers, 2026-12-28.** Agreed as proposed: the gesture and stick rows, `truck`, 30 won jukes, `boxScore`, `realism`, `body` and `difficulty`, the ones about yards and points read on the engine as games are played, every limit as it was. `wx_stamina`: the average is not held, only that work tires and rest restores. Dropped: `run_ladder`'s All-Pro band and `ki_return`'s median time (that test's other checks now read the engine as played). `mn_adjust`: as played it is 2.3% over 1,982 pairs, so the old 3% stands and nothing was wrong. `contact_gang`: the drawing was fixed, the check is unchanged. `counterMatrix` and `next_rf_fits` pass as they were. `new_plays` and `draft_worth`: replaced by his own test, a house rule on small leagues looked at after 5, 7 and 10 seasons ([trait_practice](trait_practice.md)). The table as it was put to him:

**What was asked.** "Bare" is the engine with none of the features games are played with; most of these were written on it. ± is one standard error.

| test | old check | measured with the switches on (off) | proposed check | why |
| --- | --- | --- | --- | --- |
| `carrier_moves`: gesture moves beat their man | each kind > 20% | truck 15.6% | each kind, well timed, beats no move | rates came from the old odds; every kind does, by 13 to 24 points |
| `carrier_moves`: stick moves beat their man | each > 20% | juke 15% | the same; keep "sent" and "on his man" | as above |
| `carrier_moves`: a beaten man stays beaten | over 30 jukes win to look at | 24 | run snaps until 30 have won | the check itself (he does not turn and tackle) is not in doubt |
| `truck`: big back on a corner | ≥ 65% | 55% | big beats small on the same man, and beats no move | 61% against 35% and 9% in the drill |
| `boxScore`: yards a carry; runs of 10+ | 4 to 5.3; 4 to 14% | bare, six seed sets: 6.10 (5.36 to 6.53); 18.3%. Off 4.63; 10.9% | the run bands with every feature on | there 4.55 (4.31 to 4.88) and 10.1%, inside on all six |
| `counterMatrix`: every call has a play that beats it by 0.4 | ≥ 0.40 | bare, eight draws of the poach: 0.29 to 0.62; pooled 0.29 (off 0.43) | the same 0.40, every feature on, 320 snaps | there the weakest is 0.45 (off 0.67): a thinner margin than before |
| `next_rf_fits`: fits stop runs up the middle | under half as many 10+ | bare, 480 runs: 62% as many (off 32%) | at least a third fewer, every feature on | there 49%, and 50% with the switches off. The new check would not see what happened in the bare engine: fits do less there now |
| `body`: a 260 lb back gains 0.3 more than a 185 lb one | > 0.3 | bare, 2,400 runs: −1.39 ± 0.38 (off +0.74) | the same 0.3, on the league's settings | there +1.37 ± 0.21. In the bare engine it is truly reversed: light backs break more 40-yard runs |
| `mn_adjust`: scramble drill ends men apart | < 3% of pairs | 4.6% of 1,530 (off 3.3%) | < 6% over 1,530 pairs | the old limit fails with the switches off too, given more plays; the switches may also add a point, and no cause was found |
| `draft_worth`: short receivers go later | ≥ 10 picks | four leagues: +3, +12, −4, +12 (off +19, −4, 0, −1) | the mean of eight leagues above 0 | one league was luck; it fails three in four with the switches off. Eight have not been run yet, and the effect may be small |
| `new_plays`: a rule that pays gets receiver carries found | > 10% of calls after two seasons | four leagues: 0, 13, 8, 6% (off 14, 19, 11, 9%) | found in three leagues of four | found, but about half as much, a real drop: worth a look of its own. The bar is what was measured, so it only guards against losing it |
| `wx_stamina`: a long drive tires the hardest worker | 35 to 65% | fixture 34%; 120 drives 46.4% (off 47.6%) | the same band, 120 drives | the draw |
| `contact_gang`: tackles drawn without a jump | no play in 40 | 2 of 128 plays (off 1 of 127) | at most 3 in a game | the same rate; the first 40 now hold one |
| `run_ladder`: All-Pro with a person carrying | 5 to 8 yards a carry | bare 15.3 (off 6.6) | two asks: read it with the bonus removed and every feature on (4.7); and lower the floor from 5 to 4 | J, 2026-12-28: remove the bonus. With it gone and every feature on, the five levels run 7.6, 5.4, 4.7, 3.9, 3.1 (today 7.2, 5.6, 5.5, 4.9, 3.9) |
| `difficulty`: on defense, their offense gains more at each level | every step up, one seed of 1,200 snaps | that seed: Pro 6.48, All-Pro 6.22 | every step up, the mean of four seeds | the mean rises at every step (5.6, 6.4, 6.6, 8.8, 10.7); with the switches off two seeds of four fail the old way too |
| `realism`: points a team | 12 to 31 | bare, six batches: 32.0 (30.8 to 35.6) | the same 12 to 31, with every feature on | the league gives 19.7 a team, on all of them (48 games) |
| `ki_return`: the median punt return lasts | > 1.6 s | 1.45 s over 1,500 neutral punts (off 1.85) | > 1.3 s | a real cover unit gets there sooner; league men 1.70. The file's kickoff and scoring checks are to be read again at the switch-on |

**Rewritten under 3a** (the old design stated, or a new example of the same rule): `ai_moves_ev`, `ai_moves`, `player_learning` (four: carriers leaning on their own records, which the expected-points chooser does not read yet), `body` (the juke), `bz_size`, `brokenTackleOnBeat`, `st_stars`, `bc_stumble` (two), `runFits`, `runBodies`, `next_rf_fits` (two), `drill`, `tryHouseRules`, `ai_defender_moves`, `tkHit`, `presnap_camera`, `league_game_late` (two), `checks`, `moves`, `run_precision`, `tackle_gap` (two), `lineup11`, `person`, `move_ev_overrides`.

**What carriers lose at the switch-on:** the chooser by expected points does not read a carrier's own record of moves yet, so a back whose trucks have worked no longer trucks more for it. It is on J's list ("carrier evidence by individual"). Built 2026-12-29: [his own moves](carrier_own_moves.md).

**Two lessons that broke:** the practice drill "Keep your feet" needs a man dead ahead to clip you, which contact no longer allows, so nobody could have passed it; and in the tutorial's run lesson, where every move is meant to work, a juke pressed late failed. Both state the plain moves for themselves now (`src/game/next_drills.ts`, `tutorial.ts`).

**For the re-pin itself:** the golden hashes (`fingerprint`, `stepper`, `your_staff_watch`, and `classic_screen`'s recorded shots, which follow the ball) and the "ships off" lines.
