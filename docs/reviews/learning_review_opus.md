# Learning review: opus

## 0. Stamp

| | |
|---|---|
| Model | Claude Opus 5.6 (`claude-opus-5-6`) |
| Date | January 1, 2027 |
| Commit | `5c3868ad39d6829196b4389105fd741e9a70759a` |
| Time | Wall-clock hours were not logged from the start, so none are claimed |
| Runs | 2 leagues of 8 teams played for 3 seasons and 3 summers (one Classic, one New); 2 film on/off tests (192 games counted in each); 1 player-record on/off test (140 pairs of games); 4 small probes of single decisions |
| How it was checked | Of the 38 systems in section 2: 15 RUN (at least the main claim was seen in a run), 15 READ, 8 PARTIAL, 0 GUESS. Guesses inside an entry are marked where they stand |

**Labels.** RUN: I ran code and saw it. READ: I read the whole path. PARTIAL: I read some of it. GUESS: a guess. Numbers quoted from the repo's own notes are marked "repo's measurement"; I read them and did not repeat them.

**Paths.** `adapt/` is `src/league/adapt/`. `learning/` is `src/league/learning/`. `usage/` is `src/league/usage/`. `mind/` is `src/league/mind/`. `league/` is `src/league/`. `franchise/` is `src/franchise/`. `game/` is `src/game/`. `engine/` is `engine/src/`. `match.ts` alone is `src/league/match.ts`, and any other bare file name is the file of that name already given in the same entry or table. A number after a colon is a line.

**Words used throughout.**
- **EPA** (expected points added): how much one snap changed the points a team can expect.
- **Film**: stored totals of snaps and EPA, by some key such as a play. It is never video or a list of snaps.
- **Cell**: one key's film, for example "quarters with no blitz against slants".
- **Prior**: what a decision assumes before it has film.
- **Shrink**: pull a thin average toward a wider one, as if some extra average snaps had been seen.
- **Call**: a coverage plus how many extra men rush. There are 11 coverages and 3 rush counts, so 33 calls.
- **Package**: which kinds of defenders are on the field (base, nickel, dime).
- **Situation**: one of six boxes, early or late down by short, medium or long to go.
- **Classic** and **New**: the two learning systems. Every league starts on Classic (`learning/config.ts:55-59`).

---

## 1. The whole system on one page

**There isn't one learning system. There are about four, and they barely talk to each other.**

1. **Coaches learn calls from averages.** Every snap adds its EPA to a few totals: this play, this play in this situation, this call against this play. A single shared chooser turns those averages into odds. It decides plays, coverages, blitzes, packages, fourth downs, tries, laterals, flips and checks.
2. **Front offices learn men from on/off results.** A man's team with him is compared with the same team without him. Weight, height and ratings are then fitted to what is left over. This feeds depth charts, rotation, the draft, free agency, re-signing and trades.
3. **Players learn their own habits.** Each man keeps a career count of a dozen small choices, such as touch or bullet, and leans toward what has paid.
4. **The opponent on your screen learns only today's game.** It is separate code, and it forgets at the final whistle.

**What works.**
- Coaches' film matters a great deal. I made half the teams ignore film and played full seasons. Teams that used it were better by **9.5 ± 1.2 points a game** on Classic and **10.3 ± 1.1** on New (RUN).
- Calls really move. After one Classic season a typical offense had shifted about half its play odds away from the written starting odds, and a defense about 40%, rising to 53–63% later (RUN).

**What doesn't.**
- **Players' own records changed nothing I could measure.** Taking them away cost **−0.4 ± 0.7 points a game**, which is no effect (RUN, 140 pairs, records three seasons deep).
- **Front offices almost never find anything about bodies or ratings.** In six summers, no weight or height was ever believed. Five ratings cleared the bar, one of them pointing the wrong way (RUN).
- **The defense doesn't know which question it is being asked.** It sees the offense's formation through the package only. The coverage and blitz ignore it (RUN).

**Why the pieces don't add up.**
- Plays are judged without the men who ran them. Men are judged without the plays they ran.
- Most cells are almost empty. The typical "call against play" cell holds 4 to 6 snaps for a whole league-season. One team's own version on New holds 2 (RUN).
- Several decisions are handed the truth rather than reading it. The defense is told the play after the snap, and hot routes are told the coverage.
- Some records are written and never read, the biggest being the record of ball carriers' moves by EPA.

**Classic or New.** New changes whose film counts, how ideas are tested and how hard defenses lean. It doesn't change what is recorded, the six situations, the players, or the front office. The repo's own eight-league test found New as shipped **1.7 ± 0.7 points a game worse** than Classic head to head, and level once offenses lean on film too and the matrix is off (repo's measurement, `docs/away/lanes/NM.md:9-19`).

---

## 2. Every learning system

"Data" is per season in my 8-team, 14-game leagues, about 850 snaps a team with the ball (RUN), unless it says otherwise. A 32-team league has four times the league film, and about the same per team. "Code" means no volume was counted.

| # | Name | Who learns | Decides | Sees | Can't see | Math | Data per season | Classic | New | File | Label |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Play call | Coach | The play | Play's EPA, overall and by situation; polish | Men on the field, formation faced, field, score | Shrunk average, then the chooser | League cell: 257 snaps a play, 16 a play in a situation | On | On | `adapt/staff.ts:209-245` | RUN |
| 2 | Reading today's game | Coach, both sides | Tilts 1 and 7 | Today's calls by the opponent | Today's results | Today's counts blended with 60 season snaps | 60 or so snaps a game | On | On | `adapt/ingame.ts:78-175` | READ |
| 3 | Check at the line | Offense staff | Keep or change the play | Men in the box, men deep | Everything else shown; its own past checks | Re-draws with the calls that fit the look | About 500–900 checks a league-season | On | On | `adapt/line.ts:65-118` | RUN |
| 4 | Flip | Offense staff | Mirror the play or not | Run or pass, wide or short side | Defense's shape | Chooser, 50/50 start | 320–490 snaps a cell | On | On | `adapt/flip.ts:72` | RUN |
| 5 | Side lean | Defense staff | Which side a run blitz leans | Opponent's side habits | The formation now | Share shrunk by 12 snaps, capped at 85% | Code | On | On | `adapt/side.ts:54-64` | READ |
| 6 | Package | Defense staff | Base, nickel or dime | Receiver count, distance | Backs, tight ends, its own call | Chooser | Median 18–302 a cell | On | On | `adapt/staff.ts:322-394` | RUN |
| 7 | Coverage and rush | Defense staff | The call | Opponent's play mix; call against play; situation | Formation, its package, men, score | Mix-weighted averages, then the chooser | Median 4–6 league snaps a cell; 2 a team on New | On | On, leans 3× harder | `adapt/staff.ts:322-394`, `learning/weigh.ts:26` | RUN |
| 8 | Reaction to a play | Defense staff | How fast defenders react | The real play's id | Look-alike plays | n ÷ (n + 40), ±35% reaction time | A standard play reads 0.64–0.73 on Classic | On, league count | On, own count | `adapt/staff.ts:403-462` | RUN |
| 9 | Scheme | Defense staff | Starting odds of coverages | What held the offenses it faced | Rush count, formation, its men | Moves 35% a summer | 33 calls | On | On | `adapt/scheme.ts:81-166` | READ |
| 10 | Play polish | Offense | How well a play is run | How often it ran it | Who ran it | +0.15 a year and 1.5 × its share of calls | Code | On | On | `adapt/learn.ts:134-153` | READ |
| 11 | Inventing, Classic | Offense staff | Which new plays to keep | 32 practice snaps | Real opponents' calls | Keep if 0.1 EPA better | 17 tried, 1–4 kept a summer | On | Off | `adapt/learn.ts:639-673` | RUN |
| 12 | Inventing, New | Offense staff | The same | About 160 fresh paired snaps against calls it met | Formation weaknesses | 0.1 better and 1.5 standard errors | 17 tried, 1–4 kept | Off | On | `learning/practice.ts:61-144` | RUN |
| 13 | Copying and dropping | Offense staff | The playbook | Each play's film | Most of whether its men suit it | 0.05 better than its middle play; worst cut past 20 | 0–8 copied a league-summer | On | On | `adapt/learn.ts:491-673` | RUN |
| 14 | Matrix and pattern finder | League | Defenses' starting values; some ideas | Practice of plays against calls | Real games, men | Additive model with doubt | 316–590 practice snaps a summer | Off | On | `learning/matrix.ts`, `learning/matrix/` | RUN |
| 15 | Trial games | Every staff | Opening-day film after a start or rule change | 24 or more trial games | Carriers, bodies | Counts as film | 24 games at least | Off | On | `learning/trial.ts:31-103` | READ |
| 16 | Fourth down | Offense staff | Go, kick or punt | Score, clock, field, distance | Its own kicker and punter, its men | Win chance shrunk with film | About 710–840 league snaps, median 3–6 a cell | On | On | `adapt/decisions.ts:100-260` | RUN |
| 17 | Extra points | Offense staff | Kick or go for two | Score, clock | Who is on the field | Chooser, in points | 238–315 tries | On | On | `adapt/decisions.ts:285-292` | PARTIAL |
| 18 | Laterals | Offense staff | Never, rarely or often | Score, clock | The carrier | Chooser, 4% off-rule | About 7,000 snaps, nearly all "off" | On | On | `adapt/decisions.ts:311` | PARTIAL |
| 19 | Expected points | League | The yardstick for 1–18 | Next score after each snap | Who is playing | Refit each year, half the old kept | Every snap | On | On | `adapt/epa.ts:87-93`, `adapt/ep_table.ts:95` | READ |
| 20 | Win chance and conversions | League | The yardstick for 16 | Margin, time, expected points | Team strength | Grid fit, needs 1,500 samples | Every snap | On | On | `adapt/wp.ts:60-180` | READ |
| 21 | In-play habits | Each player | 10 small choices | His tries and EPA | The opponent, situation, his team's play | Shrunk by 12 tries, lean capped at 2.5 | A few to a few hundred tries a man | On | On | `engine/config/learning.ts`, `engine/sim/learning.ts:14-107` | RUN |
| 22 | Ball-carrier moves | Each player | Juke, spin, truck and so on | Wins beyond the odds | Who he beat | Shrunk by 250 tries | Median 8–13 tries a man | On | On | `engine/sim/aiMoves.ts:191` | RUN |
| 23 | League lesson to players | League to players | Starting point for 21 and 22 | Same-position averages | Style, body | Adds 24 tries an option | All players | On | On, slider | `league/shared_film.ts:42-112` | READ |
| 24 | Player value | Every front office | Worth beyond ratings | Team EPA with and without him | Play, call, opponent, down | Residual, then ridge regression | 20–40 men a position; often under 12 | On | On | `usage/learn.ts:338`, `usage/model.ts:142` | RUN |
| 25 | Position worth | Every front office | How much a position matters | Swings and touches by position | Men who never leave the field | Needs 2 standard errors | One number a position | On | On | `usage/model.ts:142` | PARTIAL |
| 26 | Rotation | Every staff | How often a starter rests | EPA with him on and resting | Tiredness, play | Shrunk by 300, held to 40–97% | Code | On | On | `usage/model.ts:128` | READ |
| 27 | Depth charts | Every staff | Who starts where | Ratings, 24, his own film | Plays the team runs | Margin of 2 in summer, 4 in season | 1–11 changes a league-season | On | On | `usage/depth.ts:51`, `usage/inseason.ts:212` | RUN |
| 28 | Carrier weight taste | Each staff | Draft and signing value | EPA a carry by weight | Plays, blocking | Shrunk by 80, capped ±25% | All carries | On, counted twice | On, once | `adapt/prefs.ts:27-67` | READ |
| 29 | Rule-change practice | League | What traits a new rule rewards | Paired practice with traits nudged | Changed downs, clock or field | 2 errors twice, 4 together | 1,000 or more pairs when due | On | On | `league/trait_practice.ts:178-307` | PARTIAL |
| 30 | Rules lab | League | Starting taste in a new league | Stored lab results | This league's men | Prior, fades with film on New | None; worked out ahead | On, never expires | First season | `league/lab/index.ts:273`, `learning/change.ts:70` | PARTIAL |
| 31 | Coaching careers | League | Which ex-players coach, and their leanings | Three seasons of results | Why results happened | Taught .4, group .3, side .3 | One mark a season | On | On | `mind/coaching.ts:129-218` | READ |
| 32 | Kept promises | Players | Whether they re-sign | Starts promised against given | Everything else | Three-year memory | A few men | On | On | `mind/word.ts:157-205`, `mind/stay.ts:109` | PARTIAL |
| 33 | Screen opponent's memory | The computer you face | Its defense and plays today | This game's snaps | Last week, last game | Half-life 14 snaps | One game | On | On | `engine/sim/next/ad_learn.ts:75-206`, `engine/sim/next/ao_caller.ts:107-285` | PARTIAL |
| 34 | Your coach's film | Your coach | Extra film for suggestions and calls | Games you play | Your men's results | Keeps 60% a year, 5 years | Your games | On | On | `league/livefilm.ts:65-142` | READ |
| 35 | Scouting | You | What you know of prospects | Noisy looks | The truth | Estimate narrows with each look | Scouts' weeks | On | On | `franchise/scouting/estimate.ts:17` | READ |
| 36 | Learning a new position | Moved players | Fit at the new spot | His snaps there | How well he played | 600 snaps to learn | Your moved men only | On | On | `league/moved_snaps.ts:26-56` | READ |
| 37 | Defenses that evolve | Defense staff | New defensive designs | Practice and film | (off) | Like 11 and 12 | None | Off | Off | `adapt/defense_evo.ts:327` | PARTIAL |
| 38 | New's spare parts: personnel, borrowing, fading | Defense staff | Better film for 6 and 7 | Backs and tight ends; like calls; recent mix | (off) | Various | None | Off | Off | `learning/personnel.ts`, `borrow.ts`, `fade.ts` | READ |

---

## 3. How they connect

```mermaid
flowchart TD
  SNAP[Every simmed league snap] --> EP[19 Expected points]
  SNAP --> WP[20 Win chance]
  EP --> EPA[EPA of the snap]
  EPA --> FILM[Call film: plays, situations, call against play]
  EPA --> PREC[21 Player records]
  EPA --> USE[On/off film by man and slot]
  EPA --> DEC[Decision film: fourth, try, lateral, flip, package]
  EPA --> CARR[Carries by weight]
  SNAP --> MOVEW[22 Move wins beyond the odds]
  FILM --> PLAY[1 Play call]
  FILM --> COV[7 Coverage and rush]
  FILM --> CHK[3 Check at the line]
  FILM --> SCH[9 Scheme]
  FILM --> BOOK[11 to 13 Playbook]
  FILM --> FAM[8 Reaction speed]
  DEC --> FD[16 Fourth down]
  WP --> FD
  DEC --> FLIP[4 Flip]
  DEC --> PKG[6 Package]
  TODAY[2 Today's counts] --> PLAY
  TODAY --> COV
  SCH --> COV
  MAT[14 Matrix, New only] --> COV
  MAT --> BOOK
  TRIAL[15 Trial games, New only] --> FILM
  PLAY --> SNAP
  COV --> SNAP
  PKG --> SNAP
  FAM --> SNAP
  PREC --> SHARE[23 League lesson]
  MOVEW --> SHARE
  SHARE --> HABIT[Choices during a play]
  PREC --> HABIT
  HABIT --> SNAP
  USE --> VAL[24 and 25 Player and position value]
  TRAIT[29 Rule-change practice] --> VAL
  VAL --> CHART[26 and 27 Rotation and depth]
  VAL --> ROST[Draft, signings, trades]
  CARR --> TASTE[28 Weight taste]
  TASTE --> ROST
  ROST --> CHART
  CHART --> SNAP
```

**In words.** (READ)

- **One yardstick feeds everything.** Expected points turns a snap into EPA. If it is off, everything downstream is off in the same direction. Ball-carrier moves (22) and scouting (35) are the main exceptions.
- **Two loops touch only on the field.** The top loop is film to calls to snaps. The bottom loop is on/off film to player value to rosters to snaps. No arrow crosses between them off the field, apart from small exceptions listed in section 10.
- **The playbook loop is slow.** It turns once a summer. Calls turn once a week, and today's counts turn every snap.
- **The screen opponent (33) is off the map.** It feeds nothing back into the league.
- **Games you play reach the top loop only.** They don't reach player value, player records, expected points, win chance or fourth-down film (`league/myseason/played.ts:43-46`).

---

## 4. Full entry for each system

### The shared chooser (used by 1, 3, 4, 6, 7, 16, 17, 18)

- **Where:** `chooseWeights`, `adapt/choose.ts:58-69`; settings at `:43`. READ, and the effect RUN.
- **In one sentence:** each option starts at a written share, is multiplied by e^(trust × 10 × how far its EPA is behind the best), and is then mixed with a small slice of the written share alone.
- **Numbers:**
  - Trust is .5 to 2, drawn once per coach at random (`adapt/learn.ts:147`, `:198`).
  - The penalty is capped at e^6, so a very bad option is about 400 times less likely, not impossible.
  - The slice left to the rule is 8% × the coach's curiosity trait. Options the rule never picks share 4% (`choose.ts:83`).
  - An average is pulled toward a wider one by 60 snaps, or 20 for a situation.
- **Written or learned:** the starting odds and every setting are written. Only the averages are learned.
- **Does it work?** Yes, taken together. See section 1: about 10 points a game (RUN). That test sets trust to 0 for both the offense and the defense of a team, so it doesn't say which side earns it.

### 1. Play call

- **Where, who:** `playPriors`, `playWeights`, `callProgram`, `adapt/staff.ts:209-245`. Each offense staff. RUN.
- **Default:** on in both.
- **Decides:** one play from the book. Run or pass is not a separate decision.
- **Sees:** each play's EPA overall and in this situation, and how polished the play is.
- **Can't see:** who is on the field on either side, the defense's tendencies except through system 2, field position, score, and clock outside the end of a half.
- **Peeking:** none.
- **Records:** `Tape.plays` and `Tape.sits` (`league/match.ts:160-172`). They go into each staff's beliefs every summer: half the old film is kept, or 15% after a rule change (`adapt/learn.ts:135-136`). A play with fewer than 3 snaps of film left is forgotten.
- **Math:** a play's average is shrunk to the book's average by 60 snaps, its situation average to that by 20, then the chooser. Starting run share is .7, .6 or .3 for short, medium and long. A badly polished play starts at a quarter weight.
- **Fed by:** 2, 10, 11–13, 15, 19. **Feeds:** the snap, and through it everything.
- **Data:** a play gets a median of 191–286 league snaps a season. In one situation it gets 15–22 (RUN). Overall averages are usable. Situation averages are weak: one snap swings EPA by about 1.1 (repo's measurement, `docs/decisions/honest_practice.md:7`), so 16 snaps leave an error of about 0.28, larger than most real gaps between plays.
- **Works?** Offense alone was not separated in my test. In the repo's test on New, offenses told to lean three times harder won 1.8 ± 0.5 points a game (`docs/decisions/matchup_matrix.md:32`). That suggests Classic's offenses lean less than their film deserves.

### 2. Reading today's game

- **Where, who:** `tendencyNow`, `playEdges`, `playWeightsNow`, `mixNow`, `adapt/ingame.ts:78-175`. Both staffs. READ.
- **Default:** on in both (`ingame.ts:57`).
- **Decides:** nothing alone. It updates what the opponent is expected to do, which moves 1 and 7.
- **Sees:** each opponent play or call today, and the situation. **Can't see:** whether it worked today. A play gaining 15 yards every time moves the defense only because it is being called.
- **Peeking:** none. The offense does record the true call after each snap, which a real staff gets from photos.
- **Records:** one line a snap, thrown away after the game.
- **Math:** expected share = (60 × season share + times seen today) ÷ (60 + snaps today), then the same for the situation with 20.
- **Data:** about 60 snaps a team a game, so by halftime the season still counts for two thirds.
- **Works?** "Nothing measurable" on the field (repo's measurement, `docs/decisions/in_game_reads.md:60`).
- **Note:** it is switched off against a snap a person plays (`league/match.ts:1292-1293`). System 33 takes over there.

### 3. Check at the line

- **Where, who:** `shownLook`, `callsBehind`, `lookValues`, `checkTo`, `adapt/line.ts:65-118`; used at `league/match.ts:1398-1434`. Offense staff. RUN.
- **Default:** on in both.
- **Sees:** men in the box and men deep. **Can't see:** corner depth, leverage, who is where, or how its past checks went.
- **Peeking:** none. It uses the real package, which is fair because those men are standing there (`match.ts:1408`).
- **Records:** `check@<look>|stay` or `check` (`match.ts:1659`). **Nothing reads it.**
- **Math:** work out which calls could look like this, weight them by how often this defense makes them, value each play against that, then re-draw among plays from the same formation.
- **Data:** 8–13% of the snaps where film said anything about the look were changed, in six league-seasons (RUN).
- **Works?** No evidence that it does. Played both ways, checked snaps made 5.09 yards against 6.48 as first called, with an error large enough that it could be zero (repo's measurement, `docs/decisions/league_checks.md:60`). In leagues only the run blitz looks different from the rest (RUN: every other call showed 7 in the box and 2 deep, the run blitz 8 and 1).

### 4. Flip

- **Where, who:** `callFlip`, `adapt/flip.ts:72`. Offense staff. RUN for the data, READ for the rest.
- **Default:** on in both.
- **Sees:** run or pass, and whether the play's strong side faces the wide or short side. **Can't see:** the defense.
- **Records:** decision film `flip@…`, 12 cells.
- **Math:** the chooser from 50/50, no written football opinion.
- **Data:** 320–490 league snaps in the median cell, one of the best-fed decisions in the game.
- **Works?** Never measured on its own.

### 5. Side lean of a run blitz

- **Where, who:** `leanSide`, `adapt/side.ts:64`; used at `match.ts:1369`. Defense staff. READ.
- **Default:** on in both, but only on a run blitz.
- **Sees:** how often this opponent mirrors its calls in this run/pass and field-side group. It is also given the drawn strong side of the **real** play (section 6).
- **Records:** `Tape.sides`, this season only.
- **Math:** mirrored share shrunk toward 50% by 12 snaps, never more than 85% one way.
- **Works?** Never measured that I found.

### 6. Package

- **Where, who:** `callCounter`, `packageSituation`, `packageOptions`, `adapt/staff.ts:253-394`. Defense staff. RUN.
- **Default:** on in both.
- **Sees:** number of receivers and distance. **Can't see:** backs and tight ends, its own coverage choice, or its men.
- **Written part:** two or fewer receivers means base, three nickel, four or more dime, and short yardage base.
- **Records:** decision film `pkg@…`. Median cell: 18 to 302 league snaps (RUN).
- **Works?** Packages made no measurable difference in the repo's tests (`docs/decisions/matchup_matrix.md:50`).

### 7. Coverage and rush

- **Where, who:** `callCounter`, `adapt/staff.ts:322-394`. Defense staff. RUN.
- **Default:** on in both. On New it leans three times as hard, allows e^12, and wants 200 snaps before trusting a situation (`learning/weigh.ts:26`).
- **Decides:** one of 33 calls.
- **Sees:** the opponent's play mix (last season plus this one, and today), each call's average against each play, and each call's average in the situation.
- **Can't see:** the offense's formation or personnel, its own package, its own men, the field, the score, the clock.
- **Peeking:** none at call time.
- **Records:** `Tape.matchups` (call by play) and `Tape.defSits` (call by situation). Same fading as plays.
- **Math:** average the call's EPA over the plays this opponent runs, add a situation correction, feed the chooser. Starting odds are the coordinator's table × the staff's scheme, with at least 8% of the total for each call (`counterFloor`).
- **Fed by:** 2, 9, 14 on New, 15 on New.
- **Data:** the thinnest important film in the game. In Classic, 361–401 of the possible call-by-play cells were touched in a season, and the median touched cell held 4–6 snaps across the **whole league**. On New, where each staff uses its own games, the median faced cell held **2** (RUN). Averaging over the opponent's whole mix rescues some of this. Judging a call against one play does not work at these sizes.
- **Works?** Yes in total. On New, leaning harder wins defenses 1.6 ± 0.5 points a game (repo's measurement, `docs/decisions/matchup_matrix.md:32`). It fails at matching formations: I gave a defense full film showing that quarters stops slants from an empty set and a run blitz stops dives from a goal-line set. It called quarters 40.5% and the run blitz 37.7% **against both** (RUN).

### 8. Reaction to a play

- **Where, who:** `familiarity`, `familiarityLayerOf`, `adapt/staff.ts:403-462`; applied at `match.ts:1382`. Defense staff. RUN.
- **Default:** on in both, but counted differently.
- **Decides:** how fast defenders read, break and bite, from 35% slower to 35% faster.
- **Sees:** the exact play called. That is peeking.
- **Can't see:** likeness. A play that is one route different is brand new.
- **Math:** snaps known ÷ (snaps known + 40). The 15 standard plays start with 40 free, so they never fall below half (`:416`).
- **The Classic quirk:** Classic counts **league snaps divided by teams** (`:443`). In a 32-team league, a defense that faced a play 30 times gets credit for about one of them. Its own experience is almost invisible. New counts the snaps the defense itself faced, plus what its next opponent has shown.
- **Data (RUN):** standard plays averaged .64–.73 on Classic and .81–.87 on New. New plays sat at .25 after a season.
- **Works?** Being brand new is worth about 2 yards on a pass (repo's measurement, `docs/decisions/they_adjust.md:33`). This is a strong written bonus for novelty. It rewards inventing plays whether or not they are good ones.

### 9. Scheme

- **Where, who:** `filmTarget`, `facedMix`, `evolveSchemes`, `adapt/scheme.ts:81-166`; settings `:47`. Defense staff, each summer. READ.
- **Default:** on in both.
- **Decides:** multipliers on the starting odds of each coverage, from 0.3 to 3.
- **Sees:** how each coverage did against the offenses it faced. **Can't see:** rush count, formation, its own men.
- **Math:** move 35% toward the film's target. If worse than the middle defense and the copycat draw hits, blend in 40% of a top-four scheme. Add 8% random drift.
- **Works?** Never measured alone. In both my leagues eight schemes collapsed from four kinds to two in three years (RUN).
- **Note:** the same film moves the defense twice: here, and directly in 7.

### 10. Play polish (mastery)

- **Where, who:** `adapt/learn.ts:134-153`, used in `playPriors` and when the play is built (`match.ts` `programCall`). Each offense. READ.
- **Default:** on in both.
- **Decides:** how crisply a play runs, and its starting odds.
- **Math:** +.15 a year and +1.5 × its share of calls. Copied plays start at .35, invented ones at .5.
- **Records:** on the play in the team's book, kept while the play is.
- **Can't see:** whether the men who practiced it are still on the team.
- **Loop:** calling a play makes it better, which makes it called more. Good plays and lucky plays both benefit.

### 11. Inventing plays, Classic

- **Where, who:** `practiceTotal`, `adaptOffseason`, `adapt/learn.ts:456-673`; ideas from `ideaFrom`, `adapt/mutate.ts:152`. Offense staff. RUN for counts, READ for the rest.
- **Default:** on in Classic only.
- **Ideas:** a random edit or a cross of the coach's better plays. Up to 4 × curiosity a summer, twice that after a rule change.
- **Test:** 12 snaps to drop the hopeless (more than .5 behind), 32 in all, kept if .1 better than his best play of that kind.
- **Three weaknesses:**
  - The opponent is the engine's stock caller and **his own** defenders (`:456-472`), not the calls he meets.
  - The play to beat is practiced once, on the first idea's random seeds. Later ideas get other seeds (`:649-654`), so luck differs between the two.
  - The lucky score goes in the film as 32 real snaps.
- **Data:** 17 ideas tried league-wide and 1, 2 and 4 kept in three summers (RUN).
- **Works?** It keeps ideas that are no better 32–34% of the time (repo's measurement, `docs/decisions/honest_practice.md:25`). Scoring still climbs 23 points a game over ten seasons on Classic (`docs/away/lanes/NM.md:9-12`).

### 12. Inventing plays, New

- **Where, who:** `inventNew`, `learning/practice.ts:144`; settings `:61`. RUN for counts, READ for the rest.
- **Default:** on in New only.
- **Test:** 32 snaps to look, then about 160 fresh snaps where idea and yardstick share the same luck and the same opposing calls. Kept at .1 better **and** 1.5 standard errors. Given up halfway if behind.
- **Opposing calls:** the ones his offense really met from that personnel group.
- **Ideas:** up to half start from a confirmed matrix finding. I saw none confirmed in three summers.
- **Works?** It keeps no-better ideas 4% of the time. It also costs variety: about 38 different plays in a league after ten seasons against Classic's 55 (repo's measurement, `NM.md:14`).

### 13. Copying and dropping plays

- **Where, who:** `fits`, `adaptOffseason`, `adapt/learn.ts:491-673`. Offense staff. RUN for counts.
- **Default:** on in both. On New, a copy needs 6 snaps of the staff's own film (`learning/film.ts:46`).
- **Math:** up to 2 a summer if the play has at least 15 league snaps (or 0.2% of all snaps), beats his middle play of that kind by .05, and his random copycat trait says yes.
- **Fit:** enough backs and tight ends, and top-three receiver speed for deep plays. Nothing else about his men.
- **Drops:** the worst by film past 20 plays. Never the user's or this year's, and always at least 2 of each kind.
- **Too little data:** 15 snaps give an error near .28 EPA against a .05 margin. Copying mostly follows luck (GUESS, from those two numbers).

### 14. Matrix and pattern finder (New)

- **Where, who:** `matrixSummer`, `learning/matrix.ts:181`; `learning/matrix/pool.ts:19`, `find.ts`, `memory.ts`; settings `matrix/config.ts:94`. The league, for defenses. RUN for counts.
- **Default:** on in New, off in Classic.
- **Decides:** the starting value of a call against a play, and where some new ideas start. Offenses don't read it (`offense: false`).
- **Sees:** practice snaps of plays against calls with four pairs of teams. **Can't see:** real games, or who the men are beyond those four.
- **Math:** up to 3,000 practice snaps a summer. A play-by-call value is the sum of 13 small effects, such as run or pass, personnel and coverage, each pulled toward zero. A pattern is flagged at .1 EPA and 1.8 errors, then needs 200–600 fresh snaps.
- **Lasts:** keeps 80% a year. Findings stand 3 years.
- **Timing:** it is built only in summer, so a league's first season on New has none.
- **Data:** 590, 378 and 316 snaps in my three summers, 104–157 patterns weighed, **none confirmed** (RUN).
- **Works?** Not for winning: −0.5 ± 0.5 points a game for defenses that read it (repo's measurement, `docs/decisions/matchup_matrix.md:43`). The repo already recommends turning it off (#902).

### 15. Trial games (New)

- **Where, who:** `trialJobs`, `trialGame`, `learning/trial.ts:31-61`; `learning/change.ts:37-63`. Every staff. READ.
- **Default:** on in New only.
- **When:** before a new league's first game, and after a rule change or when a position's average man has moved 20 lb or 2.5 in.
- **Math:** at least 24 games and 2 a team, counted like league film. They don't count as plays faced, or as proof for copying.
- **Can't see:** carriers or bodies.
- **Works?** Yes: +2.9 points a game in a new league and +6.6 after a rule change (repo's measurement, `docs/decisions/new_learning.md:117`). One of the best-supported parts in the repo.

### 16. Fourth down

- **Where, who:** `fourthSituation`, `fourthDownView`, `callFourth`, `adapt/decisions.ts:100-237`. Offense staff. RUN.
- **Default:** on in both.
- **Sees:** score, clock, field position, distance, wind, and the league's conversion rate at that distance.
- **Can't see:** **its own kicker and punter**, its line, its back, or the defense.
  - The field goal chance is worked out with no kicker passed in (`:156`, `:210`).
  - At the 20, 30 and 38 the staff always used 94%, 81% and 60%. The real chances ran from 81%, 62% and 43% with a weak kicker to 99%, 96% and 84% with a strong one (RUN).
  - The written late-clock rule does use the kicker (`adapt/late.ts:98`), so two parts of one staff disagree about one kick.
- **Records:** `fourth@…` in EPA and `fourthWp@…` in win chance, in 5 field zones × 4 distances, plus "late and behind".
- **Math:** the chart's pick gets 96% to start. Each option's value is its win-chance change × 20, with film shrunk 20 tries toward the model. Before 1,500 win-chance samples exist, EPA is used.
- **Data:** 712–839 tries a league-season over 52–67 cells, median 3–6 (RUN). So the model decides, and the film rarely does.
- **Works?** Never measured that I found.

### 17. Extra points

- **Where:** `callTry`, `adapt/decisions.ts:292`. Offense staff. PARTIAL. On in both.
- **Sees:** score and clock. **Math:** the chooser on points a try. Kicks made .93 to .97 a try over 228–304 tries a league-season. Going for two made anything from .5 to 1.4 over 5–11 tries (RUN), far too few to learn from.

### 18. Laterals

- **Where:** `callLateral`, `adapt/decisions.ts:311`. Offense staff. PARTIAL. On in both.
- **Decides:** off, rare or often for the snap. The dial is off, but 4% of starting odds still go to the other two.
- **Data:** 91 to 760 of about 7,000 snaps a league-season had it on (RUN). EPA is credited to the setting, though most of those snaps had no lateral.

### 19. Expected points

- **Where, who:** `epAt`, `refitEp`, `adapt/epa.ts:47-93`; `epTable`, `adapt/ep_table.ts:95`; first-season start `league/ep_bootstrap.ts:22-125`. The league. READ.
- **Default:** on in both.
- **Math:** average next score by down, distance and field zone, shrunk toward the engine's table, half the old film kept each year. Starts again when the rules key changes. Plays 24 practice games when fewer than 500 samples exist.
- **Can't see:** team strength. A great offense's snaps raise everyone's table.
- **Matters because:** it is the unit for nearly everything else. Only league games feed it.

### 20. Win chance and conversion rates

- **Where, who:** `fitWp`, `adapt/wp.ts:157`; `convertChance`, `adapt/decisions.ts:138`. The league. READ.
- **Default:** on in both. Used only by fourth down and the kick and try rules.
- **Math:** picks the best of 17 spreads and 6 weights for expected points. Conversion chance starts at 70% less 5% a yard, shrunk by 20 tries.
- **Data:** about 7,000 snaps a season but only 56 games. Snaps in one game share one result, so the real sample is the games. The fitted spread jumped between 12 and 18 (RUN).

### 21. Players' in-play habits

- **Where, who:** list in `engine/config/learning.ts` (`DECISIONS`); math in `engine/sim/learning.ts:14-107`. Each player. RUN.
- **Default:** on in both.
- **Decides:** scramble or stay; throw away, hold or force; touch or bullet, short and deep; the back's lane; play the ball or the man; rush move; tackle style; receiver release. Laterals and the in-air ball play are listed but switched off.
- **Sees:** his tries and the EPA of the whole snap. **Can't see:** the opponent, situation, call, or anything about why the snap worked.
- **Records:** `LeagueWorld.tendencies`, a career sum. **It never fades, not even after a rule change** (`league/world.ts:744-750`). Gone when he leaves the league.
- **Math:** his average for each option is shrunk toward his own average by 12 tries. Each EPA point moves the odds by 4 log units, capped at 2.5. The engine's own pick starts near 91–95%.
- **Peeking:** the choices of a passer build on true positions (section 6).
- **Data, median tries a man a season (RUN, six league-seasons):** short throws 449–607, rush 192–222, release 176–245, lane 77–129, throwaway 45–59, deep throws 41–58, scramble 15–23, tackle 16–23, catch point 16–21.
- **Why it is weak:** the credit is the whole play. A tackler choosing to wrap gets the EPA of a 40-yard pass that came first.
- **Works?** **No sign of it.** I played 140 pairs of games where one team's men had no records and no league lesson, then swapped. Records were worth −0.4 ± 0.7 points a game (RUN). A real effect under about a point a game could hide in that.

### 22. Ball-carrier moves

- **Where, who:** `engine/sim/aiMoves.ts:191`, settings `engine/config/moves.ts:427`. Each carrier. RUN.
- **Default:** on in both.
- **Math:** a written, measured table gives each move's odds and payoff. His wins beyond those odds are added, shrunk by **250** tries.
- **Learning in name only:** 250 is far beyond what anyone gets. The median man had 8–13 tries a season, and the top tenth 86–113 (RUN). With 11 good tries a truck's value moved from .027 to .034 EPA. It took 250 to reach .114 (RUN).
- **The dead twin:** the older `move` record is still written for every carrier (`:309`) but read only on a path that is switched off (`:286`). Feeding it ±3 EPA over 500 tries changed nothing (RUN).
- **Good idea inside it:** wins beyond expectation is the fairest credit rule in the game.

### 23. League lesson to players

- **Where, who:** `lesson`, `withLeagueFilm`, `league/shared_film.ts:74-112`. All players at a position. READ.
- **Default:** on in both. New's Players slider scales it.
- **Math:** adds 24 pretend tries an option at the league's average for that position, once the league has 3 tries. That average is itself shrunk by 20.
- **Effect:** a man with a dozen tries is two thirds "the league". Differences between men shrink early and appear later.

### 24. Player value

- **Where, who:** film in `usage/record.ts:79`; `learnUsage`, `usage/learn.ts:338`; `usageModel`, `usage/model.ts:142`; settings `usage/config.ts:352-384`. Every front office shares one model, with each team's own men counted for more in places. RUN.
- **Default:** on in both.
- **Decides:** points added to or taken from a man's rating.
- **Sees:** team EPA on his snaps against the same team's snaps without him, touches, and his ratings, weight and height.
- **Can't see:** the play, call, opponent, down, or who else was out.
- **Peeking:** it reads true ratings.
- **Math, in order:**
  1. His own film against expectation, shrunk by 400 snaps, at most ±15 points.
  2. Weight in 20 lb steps and height in 2 in steps, each needing 12 men and 2.5 errors. At most ±40 and ±10.
  3. What is left, fitted to all ratings, height and weight together. Needs 12 men and 2.5 errors, more with few men. At most ±10.
  4. In the draft, at most ±7 in total.
- **Lasts:** 60% kept a year for men, 80% for the rows behind bodies and ratings.
- **Data:** the unit is a man, not a snap. Positions had 20–40 usable men at best. Quarterbacks, linemen and safeties often had under 12 and got no fit at all (RUN). Men who never leave the field have nobody to be compared with.
- **Found in six summers:** no weight, no height, five ratings. One said better route running **hurts** receivers (RUN). With many traits tested at 12 positions each year, a wrong one now and then is expected.
- **Works?** Never measured as points a game that I found. Small leagues make this harder than 32 teams would, so treat my count as a worst case.

### 25. Position worth and roster targets

- **Where:** `usage/model.ts:142`, settings `usage/config.ts` (`value`, `targets`). Every front office. PARTIAL. On in both.
- **Math:** how much results swing with men at a position, and how often it touches the ball, as a ratio up to 2.5. Needs 2 standard errors.
- **Result (RUN):** weights moved by −.38 to +.36. Some were steady: Classic's defensive tackles went −.11 then −.17. Others changed sign: New's receivers went +.05, +.14, −.03.
- **Can't see well:** positions that never rest, the same hole as 24.

### 26. Rotation

- **Where:** `learnedRotation`, `usage/model.ts:128`. Every staff. READ. On in both.
- **Math:** EPA with the starter on against resting, shrunk by 300 snaps. Moves his share by at most 1 log unit, held between 40% and 97%.
- **Can't see:** tiredness, which is the main real reason to rest a man. Tired snaps do have a cost (`engine/sim/next/wx_stamina.ts`), but the rotation never reads energy.

### 27. Depth charts

- **Where:** `teamMoves`, `usage/depth.ts:51`; `weekModel`, `inSeasonDepth`, `usage/inseason.ts:115-212`. Every staff. RUN for counts.
- **Default:** on in both.
- **Summer:** up to 2 position moves when at least 2 points better. A 35% chance of an experiment.
- **In season:** from week 3, one change a week at most, when 4 points better on 200 snaps, held 4 weeks. Undone if 8 worse.
- **Data:** 1–11 changes a league-season over 8 teams (RUN).
- **Can't see:** the plays the team runs.

### 28. Carrier weight taste

- **Where:** `prefsOf`, `leaguePrefs`, `adapt/prefs.ts:27-67`. Each staff. READ. On in both.
- **Math:** EPA a carry by weight step, shrunk by 80 carries, × 1.5 × trust, at most ±25% of draft value.
- **Duplicate:** 24 already learns what weight is worth. Classic applies both, New only 24 (`league/world.ts:349-354`).
- **Can't see:** the play, hole, or blocking. Heavy backs who get goal-line carries look worse or better for that reason.

### 29. Practice after a rule or physics change

- **Where:** `practicingTraits`, `league/trait_practice.ts:222`; `league/physics_change.ts:77`. The league. PARTIAL. On in both.
- **Math:** play the same snap twice with one trait nudged (rating +20, height +4 in, weight +30 lb). Believed when two runs each show 2 errors and together 4.
- **Good design:** the only place men are tested in pairs, with everything else held still.
- **Limits:** house rules and physics only. Changed downs, clock or field size don't start it. A standard league never gets it.

### 30. Rules lab

- **Where:** `labPrefs`, `league/lab/index.ts:273`. PARTIAL. On in both.
- **Does:** gives a new league starting tastes worked out ahead of time. New drops them after a season of film. **Classic reads them for good** (`learning/change.ts:70`).

### 31. Coaching careers

- **Where:** `mind/coaching.ts:129-218`, settings near `:54`. The league. READ. On in both.
- **Math:** a former player who coaches is marked over 3 seasons: 40% what his men gained, 30% his group, 30% his side, against the other teams. He needs .6 for a side job and .65 to run a team. Under .25 he is let go.
- **Feeds:** a hired coach brings 50% (side) or 35% (head) of his leanings into the staff's style. This is the only way a staff's trust, curiosity and run lean ever change.
- **Too little data:** three seasons of ranks are mostly roster strength.

### 32. Promises and re-signing

- **Where:** `mind/word.ts:157-205`, `mind/stay.ts:109-151`. PARTIAL. On in both.
- **Learned part:** whether you kept a promise of a starting job, remembered 3 years.
- **Written part:** everything else: years here, winning, job, money, personality.

### 33. The opponent on your screen

- **Where:** defense `engine/sim/next/ad_learn.ts:75-206` and `game/next/ad_plan.ts:52`; offense `engine/sim/next/ao_caller.ts:107-285` and `game/next/ao_calls.ts:87-109`. PARTIAL.
- **Default:** on for games you play, in both systems. Difficulty sets how fast it learns (`game/next/ad_level.ts:31-82`).
- **Sees:** your last 40 snaps, recent ones more (half-life 14), where throws landed, and pet plays. The offense side also sees **who is on the field**, through stars and weak defenders.
- **Math:** your tendencies blended with 8 snaps of "no idea". It can move at most 65% of its calls.
- **Mostly written:** which coverage beats which habit comes from tables, not from results.
- **Lasts:** one game. It starts the next one knowing nothing of you.
- **Peeking:** I saw none in the parts I read. Its look reads where your men stand.
- **Works?** Not measured by me.

### 34. Your coach's film of games you play

- **Where:** `league/livefilm.ts:65-142`. Your coach. READ. On in both.
- **Lasts:** 60% kept a year, up to 5 years. League film keeps 50%.
- **Other teams:** they get your plays too. A defense that faced you counts each snap double toward reactions, and your next opponent counts it once (`adapt/staff.ts:429`).
- **Left out:** player records, player value, expected points, win chance, fourth downs, carriers (`league/myseason/played.ts:43`).

### 35. Scouting

- **Where:** `fold`, `franchise/scouting/estimate.ts:17`. You. READ. On in both.
- **Math:** each look is a noisy reading. It is averaged in by how sure it is, and the range narrows.
- **Only for people.** Computer teams use the true value × a fixed random lean of about 8% that never shrinks (`franchise/draft/board.ts:47`, `franchise/draft/config.ts:73`).

### 36. Learning a new position

- **Where:** `learnMoved`, `league/moved_snaps.ts:56`; `franchise/fit/config.ts:206`. READ. On in both, for men **you** moved.
- **Math:** 600 snaps to be fully at home. Counts snaps, not results. Computer teams' moved men don't get it (`everyone` is off).

### 37. Defenses that evolve (off)

- **Where:** `adapt/defense_evo.ts:327`, `adapt/defense_learn.ts:96`, `adapt/defense_ideas.ts:49`. PARTIAL. Off in both for league games.
- **Would do:** give defenses what offenses have: their own book, ideas, practice and copying.
- **Works?** Tested in leagues, "they don't help" (repo's measurement, `docs/away/lanes/PD.md`).

### 38. New's spare parts (off)

- **Personnel** (`learning/personnel.ts:15-21`): package by backs, tight ends and receivers.
- **Borrowing** (`learning/borrow.ts:30-63`): a thin cell borrows from like plays and like calls.
- **Fading** (`learning/fade.ts:14-17`): last season's tendencies count as at most 50 snaps.
- READ. All off because none showed a gain in games (`docs/decisions/what_defenses_see.md:9-11`). Borrowing and fading did predict better off the field. In particular, fading nearly halved the error in guessing an opponent's next game.

### Plumbing that shapes all of them

- **Adaptation speed** (`adapt/speed.ts:30-62`): off, slow, normal and fast count new film 0, ½, 1 and 2 times, set apart for offense and defense. It also changes how fast old film fades. READ.
- **Coaches slider, New only** (`learning/film.ts:98`): 0 is a staff's own side, 1 its own games, 2 the league. It covers call film, decisions and carriers. It does **not** cover expected points, win chance, conversion rates, player value, rule practice or the player lesson. READ.
- **Classic's "own snaps count double"** applies only to a play's overall average, and only in summer (`adapt/learn.ts:304-311`). READ.
- **Misreading film:** in summer each play's average gets a small random error, about .1 EPA at 100 snaps (`adapt/learn.ts:308`). In season there is none. READ.
- **Playoffs:** simmed playoff games add to players' records but leave **no** film for staffs or front offices (`league/season.ts:412-431`). READ.
- **Storage:** full film is kept for 3 seasons, then slimmed (`league/film.ts:14`). READ.

---

## 5. Decisions that don't learn

"Could learn" is a judgment. The rest is READ unless marked.

| Decision | How it is made now | Where | Could learn from |
|---|---|---|---|
| **Which receiver to throw to** | Written read order from the play, then a worked-out chance of a catch | `engine/policies/heuristicQb.ts`, `engine/sim/progression.ts:26` | Results by receiver, route and coverage. The largest missing learner |
| Hot routes | 10% of blitzed passes: the deepest route becomes a slant | `adapt/audible.ts:42` | Results of hot routes, which aren't even recorded |
| Motion | 4% of snaps against man | `adapt/audible.ts:42` | The same |
| The better back gets the run | 50% when he is 3 points better | `adapt/audible.ts:42` | His results |
| End of a half: pace, kneel, spike, late kick | Written clock rules | `adapt/late.ts:67-171` | Win chance |
| Timeouts, ordinary tempo | Engine rules | `engine/series/clock.ts:255-280` | Win chance. PARTIAL |
| Onside kicks, kickoffs, punts | Engine rules | `engine/series/specialTeams.ts:165-336`, `league/match.ts:1803` | PARTIAL |
| Return paths | Written lanes and pursuit | `engine/sim/next/ki_return_ai.ts` | PARTIAL |
| Pass protection | Nearest free blocker, or written slides and jobs | `engine/sim/trenches.ts:136`, `engine/sim/next/ps_line.ts` | PARTIAL |
| Run fits, zone reads, spies | Written | `engine/sim/next/rf_fits.ts`, `cv_eyes.ts`, `mq_spy.ts` | PARTIAL |
| Disguise | None in league games | RUN: rate 0 | Offense reads |
| Staff personality | Random draw at birth, changed only by a hire | `adapt/learn.ts:198` | Its own results |
| Idea for a new play | Random edit or cross | `adapt/mutate.ts:60-152` | Where the book is weak |
| Growth and decline | Random, by age, work ethic, room to grow and a teacher. **Playing time doesn't matter** | `league/develop.ts:31-68` | Snaps and results |
| Teaching | Written leadership rule. Results don't matter | `mind/mentor.ts:55-120` | Whether past pupils improved |
| Draft need and order of worth | Written trade value × fixed random lean | `franchise/draft/board.ts:47-140` | How past picks turned out |
| Trades | Written price, fixed random misread, learned player points on top | `franchise/trade/evaluate.ts:99`, `value.ts:81` | Past trades |
| Team style in trades | Random draw; a version that reads real calls is off | `league/config.ts:202-206`, `league/called_scheme.ts:27` | Its calls |
| Free agents | True overall plus learned points | `league/offseason.ts:287-319` | |
| Practice squad | **True potential** | `league/offseason.ts:419` | |
| Contract price and length | Percentile at the position, age, random length | `franchise/contracts/contracts.ts:93-124` | Cost against production |
| Cap cuts | Written | `league/cap.ts:146` | |
| Retirement | Random by age and rating | `league/offseason.ts:76-90` | |
| Injuries | Random by hit, size, speed, age, traits. Past injuries don't raise it | `league/injury.ts:41` | |
| Weather | Random sky. Staffs see wind only on kicks | `league/match.ts:915-929` | Sky film, already recorded |
| Tiredness | Measured and it hurts, but no caller or rotation reads it | `game/next/wx_stamina.ts` | PARTIAL |

---

## 6. Peeking

Peeking means being handed the truth instead of reading or learning it. Not all of it is a bug. Some is a shortcut for skill.

| # | What is handed over | To whom | Where | Effect | Label |
|---|---|---|---|---|---|
| 1 | The real play, by id | Defense, at the snap | `league/match.ts:1382`, `adapt/staff.ts:440-460` | Reactions up to 35% faster or slower before anyone could have recognised the play | RUN |
| 2 | The real coverage and blitz | Hot routes and motion | `match.ts:1490`, `adapt/audible.ts:42` | With the same look shown, hot routes came on 10.4% of snaps against a real blitz and 0% against none. Motion came on 3.8% against man and 0% against zone | RUN |
| 3 | Who will really rush | Pass protection, at the snap | `engine/sim/trenches.ts:71-137` | Blockers are assigned only to men who are coming. A late blitz is held back from them (`engine/sim/next/ol_pickup.ts:78`) | READ |
| 4 | Every defender's true position now, and his true ratings | The computer's passer | `engine/policies/heuristicQb.ts:115-137` | He judges catches with perfect sight. Defenders see him 400 ms late (`engine/sim/observe.ts:29`) | READ |
| 5 | Run or pass | Zone defenders | `engine/policies/coverageDefense.ts:613` | Zones start their pass plan only on real passes | PARTIAL |
| 6 | Run or pass | Linebackers on play action | `coverageDefense.ts:556` | The bite is set by the play being a pass. Fair in spirit: they are being fooled, by a timer | PARTIAL |
| 7 | It is a run | A man told to press the passer | `coverageDefense.ts:636` | He runs straight at the spot from the snap | PARTIAL |
| 8 | The hole the run is aimed at | The choice of which safety comes up | `engine/sim/next/rf_fits.ts:103`, `:120` | With two deep, the one on the run's side comes up | READ |
| 9 | The play's drawn strong side | Side lean on a run blitz | `match.ts:1369` | Mostly visible in the formation, so mild | READ |
| 10 | True ratings and true potential | All computer front offices | `franchise/trade/value.ts:81-100`, `league/offseason.ts:319`, `:419` | Blurred by one fixed random lean in trades and the draft. Not blurred at all in free agency or practice squads | READ |
| 11 | Every game in the league, at once | Classic staffs | `adapt/learn.ts:360-364` | All film of everyone, with no scouting cost | READ |
| 12 | True leadership | Teaching | `mind/mentor.ts:88` | The outcome is the truth, so fair. People see an estimate | READ |
| 13 | The honest look of each call | Offense's check | `adapt/line.ts:81` | It knows exactly how each of the 33 calls lines up. Fair for a staff with film | READ |

**Checked and honest:** the check at the line, calls by both staffs, the in-game read, and the screen opponent's look. They use only what is shown or already happened.

**What #1 and #2 do to learning.** Peeking hides the need to learn. The defense never has to learn to recognise a play, and an offense's hot routes can't be wrong, so there is nothing to teach either of them.

---

## 7. Disconnects, duplicates, conflicts

### Disconnects: learned in one place, needed in another

1. **Formation never reaches the coverage call.** Sections 4.6 and 4.7. (RUN)
2. **The package and the coverage are chosen without each other.** (READ, `adapt/staff.ts:322-394`)
3. **Player value never reaches a play call.** A staff with a great back calls runs at the same odds until results move the average. (READ)
4. **Play film never reaches player value.** A back who only gets third-and-long runs looks bad. (READ)
5. **The result of a check never reaches the next check.** (RUN)
6. **A team's own kicker never reaches its fourth-down choice.** (RUN)
7. **Tiredness never reaches rotation or play calls.** (READ: no use of it in `adapt/` or `usage/`)
8. **Weather is filmed and no staff reads it.** (`Tape.skies`, `match.ts:177`) (READ)
9. **Games you play never reach player value, player records, expected points, win chance or fourth-down film.** (`league/myseason/played.ts:43`) (READ)
10. **Simmed playoff games leave no film,** though players still learn from them. (`league/season.ts:412-431`) (READ)
11. **A player's record doesn't know who he beat,** and the screen opponent's knowledge of you ends with the game. (READ)
12. **The tracking numbers never reach any decision.** Separation, time to throw and pressure are recorded for every snap, and expected completions are even worked out from them (`league/nfldata/models.ts`). They feed pages, not football. (PARTIAL)
13. **The matrix isn't read by offenses,** and the "answers" it finds are kept but not used. (READ)
14. **Moving to a new team loses nothing and teaches nothing.** A man's habits come with him unchanged, and his new team's polish of its plays doesn't care that he is new. (READ)

### Duplicates: one thing learned twice

1. **What a ball carrier's weight is worth:** carrier taste (28) and player value (24). Counted twice on Classic.
2. **Which coverage works:** the scheme (9) and the call film (7), from the same snaps.
3. **What a call does to a play:** call film, the matrix, the screen opponent's written tables, and the switched-off landing and borrowing parts.
4. **Opponent tendencies:** season mix, today's counts, the side record, and the screen opponent's own memory.
5. **Carrier moves:** `move` by EPA and `moveWon` by wins. Only the second is read.
6. **Win chance:** three separate models. Fourth down uses `adapt/wp.ts`, the stats pages `league/nfldata/models.ts`, and highlight grades `league/warehouse/grade.ts`. (PARTIAL for the last two)
7. **Two full memories:** each league that has used New keeps a Classic and a New brain, and the idle one keeps studying (`learning/state.ts:96`).
8. **Inventing:** two complete practice systems, 11 and 12.
9. **What a position is worth:** position worth (25), the rules lab (30), and written position weights in trades.

### Conflicts: two systems pulling one decision in opposite ways

1. **Novelty against skill.** Playing a play often makes it crisper (10) and makes defenses faster against it (8). Each is written by hand, so the balance between them was set by choice, not found.
2. **Floor against film on defense.** Every call keeps 8% of the prior, and New then leans three times harder. One setting keeps bad calls alive and the other kills them.
3. **Fourth down against the clock.** One part uses the kicker, the other doesn't.
4. **Player value against fit.** Learned points are added to overall, so a man can be priced up for a trait his team's plays don't use.
5. **League lesson against own record.** The Players slider up means "learn from everyone", which makes players more alike, not better learners.
6. **Copying against surprise.** Copying spreads a play. On Classic that makes it familiar to every defense at once, since familiarity counts league snaps.

### Learning in name only

- **Ball-carrier moves (22):** the 250-try doubt decides. (RUN)
- **Fourth-down film (16):** a median of 3–6 tries against 20 tries of model. (RUN)
- **Ratings, weight and height (24):** the bar is almost never met in small leagues. (RUN)
- **Extra points (17):** 5–11 two-point tries a season. (RUN)
- **Call against play, one cell (7):** 2 to 6 snaps against 60 of doubt. Only the total over many cells moves. (RUN)
- **The screen opponent (33):** it learns your habits, but what to do about them is a written table. (PARTIAL)

---

## 8. Dead weight and things never built

### Built, but off

| Part | Where | Why it is off |
|---|---|---|
| Defenses that evolve; designed defenses; defensive ideas in leagues | `adapt/defense_evo_config.ts:89`, `defense_learn.ts`, `defense_ideas.ts:50` | Tested, didn't help |
| Heat map of throws | `adapt/landing.ts:18` | Serves defensive ideas, which are off |
| Personnel, borrowing, fading | `learning/config.ts:55-59` | No gain shown |
| Offenses lean harder | `learning/weigh.ts:26` | Waiting on J (#914). Measured as a gain |
| Offenses read the matrix | `learning/matrix/config.ts:94` | Not shown |
| A team's style read from its real calls, for trades | `league/called_scheme.ts:27` | Off |
| Players' laterals; the in-air pick or swat choice | `engine/config/yac.ts:251`, `engine/sim/next/du_ai.ts` | Dials at 0 or off |
| Moved-position learning for computer teams | `league/moved_snaps.ts:26` | `everyone` is off |
| Disguise in league games | RUN: rate 0 | |

### Built and running, but not read by any decision

| Part | Where |
|---|---|
| `check@…` film | written `match.ts:1659` |
| `move` record (carrier moves by EPA) | written `engine/sim/aiMoves.ts:309`, read only on the off path `:286` |
| `Tape.skies` (weather) | `match.ts:177`, reports only |
| `Tape.moves` (moves by size and tackler) | `match.ts:188`, pages only |
| A matrix finding's `answer` | `learning/matrix/run.ts:93` |
| Measured worth of each attribute ("adjusted overall") | `league/adjusted/`, for the commissioner's view; a test keeps staffs away from it |
| What-if throws | `learning/matrix/what_if.ts`, used only by a test |
| The play log itself, as far as staffs are concerned | `league/playlog.ts` |

**The in-air play record, `ballPlay`, is worse than unread:** even with its switch on, `du_ai.ts` writes it and never looks at it. (READ)

### Planned, never built

- **Random forest.** Tried on real snaps, no better than the additive model, so never built into the game (`docs/decisions/matchup_matrix.md:49`). The additive model took its place.
- **Learning which receiver to throw to,** and the other unwired player decisions listed in `docs/player-learning.md`. (PARTIAL)
- **Staff learning from weather, tiredness or tracking data.** Recorded, with no reader.

### Comments and docs that don't match the code

- `docs/player-learning.md` describes the carrier's move record as steering his moves. It doesn't any more. (RUN)
- `engine/config/learning.ts` says "wired today" for `move`, for the same reason. (RUN)
- `adapt/ingame.ts:39-43` says the in-game read is "off (as shipped)". The default further down is on (`:57`). (READ)
- `adapt/choose.ts` and the map say exploring means nothing is forgotten. Film under 3 snaps is dropped (`adapt/learn.ts:137`). (READ)

---

## 9. Data

### Per snap: the play log (`PLAY_COLUMNS`, `league/playlog.ts`)

"Replay" means it is there so a snap can be drawn again. "Pages" means stats, film room or stories. **No coach, player or front office reads any row of this log in a simmed league.** The screen opponent reads the current game's log. (READ for the columns; PARTIAL for who reads them)

| Columns | What they hold | Read by |
|---|---|---|
| `game`, `n`, `kind`, `quarter`, `clock`, `offense` | Which snap, and when | Replay, pages |
| `scoreOff`, `scoreDef`, `down`, `distance`, `yardsToGoal`, `spotX` | The situation | Replay, pages, screen opponent |
| `seed`, `layerSeed`, `layer`, `ctx`, `check`, `inputs`, `ticks` | What is needed to play it again. `ctx` holds polish and familiarity. `layer` holds weather, tiredness and audibles in one blob | Replay |
| `program`, `origin`, `family` | The play, where the team got it, its concept family | Pages, stories |
| `call` | Package, coverage, extra rushers | Pages, screen opponent |
| `unitO`, `unitD` | All 22 men by spot | Pages |
| `outcome`, `yards`, `epa` | The result | Pages, screen opponent |
| `carrier` | First man with the ball | Pages |
| `kicker`, `kickYds`, `returnYds` | Kicks | Pages |
| `target` | The intended receiver | Pages, screen opponent |
| `tt`, `pressBy`, `hitBy` | Time to throw, first pressure, hit on the throw | Pages, highlight grades (`pressBy`) |
| `air`, `sep`, `covBy` | Depth of the throw, gap, nearest defender | Pages |
| `pdBy`, `ffBy` | Pass broken up, fumble forced | Pages, highlight grades |
| `ybc`, `contact` | Yards before contact, and whether there was any | Pages |
| `missBy`, `tklBy` | First missed tackle, tackler | Pages, highlight grades |
| `moves` | Number of rows in the move table | Pages |

**Move table** (`MOVE_COLUMNS`), one row a carrier move: `play`, `ms`, `carrier`, `move`, `defender`, `outcome`, `tackled`, `after`. Pages only.

**Input table** (`INPUT_COLUMNS`), a person's controls: `play`, `tick`, `type`, `x`, `y`, `s`, `t`, `e`. Replay only.

### Per game

- **Log header** (`DimGame`): `seed`, `home`, `away`, `season`, `week`, `engine` (rule overrides), `familiarity`, `ingame`, `lineCheck`, `late`, `checks` (each check, the first call and the look), `schema`, `engineVersion`, `sky`, `final`. Replay and pages.
- **Player as he was that day** (`DimPlayer`): `id`, `ratings`, `body`, `tendencies`.
- **Result kept in the season** (`GameLine`): `id`, `week`, teams, `score`, `ot`, `plays`. Standings.

### Per season: the film that staffs do read (`Tape`, `league/match.ts:160-222`)

Each line is a few sums, chiefly snaps and EPA. Once added up, the snaps can't be separated again.

| Film | Key | Read by |
|---|---|---|
| `plays` | play | 1, 8, 11, 13 |
| `teams` | team, play | 7 (opponent mix), 9, 10 |
| `sits` | play, situation | 1 |
| `defense` | call | 9, pages |
| `matchups` | call, play | 2, 3, 7, 9 |
| `defSits` | call, situation | 7 |
| `carriers` | position, weight | 28 |
| `decisions` | fourth, try, lateral, flip, package, check | 4, 6, 16–18. Check isn't read |
| `ep`, `epBy` | situation, next score | 19 |
| `wp` | margin, time, expected points | 20 |
| `sides` | team, side | 5 |
| `usage.p`, `.side`, `.rot`, `.t` | man and slot, side, rotation, touches | 24–27 |
| `own` (New) | each team's own copy of the call film | 1, 7, 8, 12 |
| `moves` | move, size, tackler | Pages |
| `skies` | weather, run or pass | Reports |
| `defDesigns`, `landings` | design; where throws landed | Off |
| `live` | who faced what in games you played | 8 |

Beside the film, a season keeps `records`, `players` (stat lines), `playoffs`, `injuries`, `out`, `learned` (player decisions), `charts`, `depth`, `word` and `ep` (`league/season.ts:196-232`).

### Between seasons

| Kept | Lasts |
|---|---|
| Each staff's beliefs: `beliefs`, `defense`, `decisions`, `bodies` | Half a year's weight each year; 15% after a rule change |
| `style`, `book`, polish | Until changed |
| `usage` | 60% a year for men, 80% for body and rating rows |
| `tendencies` (player decisions) | Full career, never fades |
| `history` with full film | 3 seasons, then plays, who ran them, and weather only |
| `ep`, `wp` samples | Half each year |
| `taught`, `coaches`, `coaching`, `ledger` | Years, by their own rules |
| Live film | 60% a year, 5 years |
| `adaptNew` | New's own copy of all staff beliefs |

### What is missing

- **Formation as its own column,** and the men by role (backs, tight ends, receivers) on both sides. It can be worked out from `program` and `unitO`.
- **The look the defense showed.** Only checks keep it.
- **Hot routes, motion and the better-back swap.** They sit inside `layer` and aren't labelled.
- **What the passer saw:** every receiver's openness, the order he read them, whom he passed up. Without it, choosing a receiver can't be learned.
- **Where a throw went across the field,** and where a run crossed the line.
- **Who blocked whom, and who won.** Linemen leave no trace except pressure.
- **Each man's energy at the snap.** Only in `layer`.
- **Weather on the snap.** Only on the game.
- **Timeouts left.**
- **The odds a decision had.** Without the chance each option was given, past choices can't be fairly compared later.
- **Player decisions per snap.** They are added straight to career totals, so they can't be tied back to opponent or situation.

---

## 10. Errors in docs/learning_map.md

| # | The claim | What is true | Where |
|---|---|---|---|
| 1 | "The two never meet": plays and players | Nearly. Exceptions: the better-back swap, the late kick's kicker, a receiver-speed check when copying, and star and weak-defender tables in games you play | `adapt/audible.ts:42`, `adapt/late.ts:98`, `adapt/learn.ts:491`, `engine/sim/next/ao_caller.ts:151-178` |
| 2 | Section 2's table: hot routes and motion are blind to "nothing" | They see the coverage and rush count only. They are blind to down, distance, score, and whether it ever worked | `adapt/audible.ts:42` |
| 3 | Section 5: reaction goes by "how many times it has met" the play | True on New. Classic uses league snaps ÷ teams, and standard plays start with 40 free | `adapt/staff.ts:416`, `:440-445` |
| 4 | "His own count double" | Only in summer, and only for a play's overall average. Not for situations, calls against plays, decisions or carriers, and not during the season | `adapt/learn.ts:291`, `:304-319`, `:360-364` |
| 5 | "Either way, old film counts half each year, or 15% after a rule change" | Staff film only. Player records never fade. Player value keeps 60% and 80%. Your own games' film keeps 60% | `league/world.ts:744-750`, `usage/config.ts:354-357`, `league/livefilm.ts:117` |
| 6 | Section 9: fourth down "is the one call that sees field position, score and clock" | Extra points and laterals see score and clock. Flip sees the ball's spot across the field | `adapt/decisions.ts:292`, `:311`, `adapt/flip.ts:72` |
| 7 | Section 9: fourth down ignores "who is on the field" | It also ignores its own kicker and punter, which matters more | `adapt/decisions.ts:156`, `:210` |
| 8 | Section 13: players learn "from his own record of each option" | Not ball-carrier moves. They use wins beyond the odds with 250 tries of doubt. The in-air play never reads its record | `engine/sim/aiMoves.ts:191`, `:286`; `engine/sim/next/du_ai.ts:146` |
| 9 | Section 13 lists the lot as working | Lateral and in-air choices are off | `engine/config/yac.ts:251` |
| 10 | Section 11: "every rating, height and weight at once" | Weight and height steps are learned first and apart. The joint fit then works on what is left | `usage/learn.ts:213-338`, `usage/config.ts:358-374` |
| 11 | Section 11: "an effect of at least 2.5 times its own error" | 2.5 is the least. I saw 2.65 to 2.81 at positions with 20–40 men | RUN; `usage/learn.ts:338` |
| 12 | Section 11 leaves out how much each position is worth, and roster targets | Both are learned and feed the draft and signings | `usage/model.ts:142`, `league/world.ts:433`, `:461` |
| 13 | "About 8% of calls are made by the rule alone, so nothing is ever forgotten" | It is 8% × the coach's curiosity. Film under 3 snaps is dropped | `adapt/choose.ts:58-69`, `adapt/learn.ts:137` |
| 14 | "Left and right do exist in one place: each defense's season heat map" | That map is off and records nothing. Side does exist in the side record, flip film and the back's lane | `adapt/landing.ts:18`, `match.ts:211` |
| 15 | Section 7: Classic's test is 32 snaps | There is a 12-snap cut first, and the play to beat was practiced on different luck from all but the first idea | `adapt/learn.ts:639-673` |
| 16 | Section 8: copies up to two a summer if the film is good enough | Only if the coach's random copycat trait also says yes | `adapt/learn.ts:557-673` |
| 17 | The Coaches slider sets whose film counts | Not for expected points, win chance, conversion rates, player value, rule practice or the player lesson | `learning/film.ts:98`, `league/world.ts:278`, `:590` |
| 18 | Omission: played games and playoffs | The map doesn't say that played games skip half the learning or that simmed playoffs leave no film | `league/myseason/played.ts:43`, `league/season.ts:412-431` |
| 19 | The map leaves out the opponent you face on screen | It is a separate learner with its own memory and tables | `engine/sim/next/ad_learn.ts:75` |

**Claims I checked and found true.**
- Coverage ignores the formation. My numbers differ from the map's (37.7% run blitz against its 11.5%) because my defense had more film. The point is the same: identical odds against both.
- All 15 starting plays share one formation.
- Every call but the run blitz shows the same look.
- About 160 fresh snaps on New. Reactions of 35% either way. Scheme moves a third a year.

### "Not on this page yet", row by row

| Row | Its note | Verdict |
|---|---|---|
| Reading the game at hand | Both sides blend in today's calls | True. Off against snaps you play. Counts calls, not results |
| How fast each side adapts | One number a side scales most learning | True. Also changes how fast film fades |
| Practice after a rule change | Traits moved up or down | True for house rules and physics. Not for downs, clock or field size |
| Whole defenses that evolve | Built, off | True in both systems |
| Defensive ideas aimed at weak spots | "Built; the ideas are off" | Off in leagues. **On in games you play,** between drives (`game/next/ad_ideas.ts:39`) |
| Draft boards | Trade value, need, role, noise | True, and learned player points go on top. The noise is fixed and never shrinks |
| Trades | Written rules on top of player value | True. Team styles are a random draw |
| Contracts | Years, winning, job, money | True, plus whether you kept your word |
| Growth and decline | By age and potential | Also work ethic and a teacher. Not playing time |
| Coaching careers | Judged on results | True, and 40% is what the men he taught gained |

---

## 11. What I didn't cover, and what I'm not sure of

### Covered
- **Read through or nearly:** `src/league/adapt/` except the files below; `src/league/learning/` and `matrix/`; `src/league/usage/`; the game loop, season, world and offseason files in `src/league/`; `shared_film.ts`, `livefilm.ts`, `develop.ts`; `engine/src/config/learning.ts`, `engine/src/sim/learning.ts`.
- **Read in part:** the defense design files in `adapt/`; `src/league/mind/`; `lab/`, `adjusted/`, `trait_practice.ts`, `physics_change.ts`; `src/franchise/` trade, draft, fit, scouting and contracts; `src/game/next/`; engine files named in this report.

### Not covered
- `src/client/` beyond a few searches, so I don't know how well the screens describe any of this.
- `src/league/writer/`, `insight/`, `filmroom/`, `store/` and most of `warehouse/` and `nfldata/`. I checked what they read, not how.
- `gauntlet/`, `challenge/`, `reddit`, `worker/`, and the tests.
- Most engine physics. There may be more peeking in `engine/src/sim/next/`. I searched it and didn't read every file.
- Contracts and cap code in detail.

### Readings I chose
- "Data per season" is from 8 teams and 14 games with full quarters. Per-team numbers carry over to 32 teams. League totals should be four times larger, and position fits (24) should clear their bar more often there. I didn't run 32 teams.
- I counted systems 37 and 38 though they are off, because they are built.
- I used "repo's measurement" for results I read and didn't repeat.

### Not sure of
- **The film test** (+9.5 and +10.3) turns off trust for both sides of the ball at once. It doesn't say how much is offense or defense. Errors treat games as independent, in one aged league with three seeds, so the true error is larger.
- **The player-record test** (−0.4 ± 0.7) used one league and records only three seasons old. Veterans of ten seasons might show more.
- **No fitted rating is proven false.** That better route running hurts is probably luck or a hidden cause. GUESS.
- **Screen opponent** effects weren't measured.

---

## 12. The ten findings that matter most for a redesign

1. **Nothing connects a play, a call and the men.** Three separate sets of averages describe one snap. Any question with two of the three in it ("heavy backs on dives", "this corner against that route") can't be asked. This is the limit every other fix runs into. (READ)
2. **Snaps are added up before anyone learns from them.** Staffs see sums by a few fixed keys. The play log has nearly every column a better learner would need, and no staff reads it. (READ)
3. **Coach film is worth about 10 points a game.** It is the part that works, so it is the part a redesign can break. Any replacement should beat it in the same kind of test. (RUN)
4. **The defense can't see the formation when it picks a coverage.** It knew the answer and gave the same odds against an empty set and a goal-line set. As books fill with new formations, offenses gain from this each year. That may be part of why scoring climbs. (RUN; the last sentence is a GUESS)
5. **Cells are too thin for the questions asked of them.** Median 2–6 snaps for a call against a play, 3–6 for a fourth-down spot, 15–22 for a play in a situation, where one snap swings about 1.1 EPA. More keys without sharing between like plays would make it worse. (RUN)
6. **Player records do nothing measurable.** Whole-play credit, no context, 250 tries of doubt on moves, and a lesson that makes men alike. The machinery is large and the effect is about zero. (RUN)
7. **Player value rarely finds anything, and can't judge the men who matter most.** Quarterbacks and linemen rarely leave the field, so there is no "without him". On/off comparison is the wrong tool for them. (RUN)
8. **The most important choice on a pass isn't learned.** Which receiver to throw to is written, made with perfect sight, and leaves no record of the options passed up. (READ)
9. **Peeking stands in for learning in four places:** reaction to the play, hot routes, pass protection and the passer's eyes. Removing it will change the balance of every league, so plan for that before, not after. (RUN for the first two, READ for the others)
10. **Parallel systems keep dividing the evidence.** Classic and New, league and screen opponent, two carrier records, three win-chance models. Games you play, and playoffs, teach only some of them. Every fix must now be made more than once. (READ)

**Just below the line:** fourth down ignoring its kicker is the cheapest clear mistake to fix. Player records not fading after a rule change is the next.

---

## 13. Ideas

*Opinion, not findings. None of this was tested.*

- **Learn from rows, not sums.** One row a snap, with before-the-snap columns only for decisions. Keep the sums as a cache.
- **One estimate of a snap's worth,** from play, look, call, situation and both units, with like plays and like men sharing evidence. The matrix's additive model is a good start, since it already shares. What it lacks is real games and the men.
- **Let coaches differ in how they use it,** not in having separate brains: trust, curiosity, whose games they watched.
- **Show looks, then learn to read them.** Replace each peek with a read that can be wrong and can improve. Recognition by likeness could replace "this exact play id".
- **Credit players for their own part.** Wins beyond the odds already does this for moves. Do the same for tackles, releases, rushes and throws.
- **Judge linemen and passers by rep results,** not by on/off.
- **Record the odds of every choice.** It makes later comparisons fair, and costs one number.
- **Keep two tests as gates.** Half the league with a part and half without, then swapped, is already used here and works well. Run it on every part that survives, and on a league where nothing should be found.
- **Keep these as they are, until something beats them:** the shared chooser, New's honest practice, trial games, and paired trait practice. Each has evidence or a sound design behind it.
- **Cheap first steps:** pass the kicker to fourth down, log formation and shown look, read or remove `check@` and `move`, and fade player records after a rule change.
