# Learning review: fable

How learning works in Breaking Football today, as built. One of two independent reviews. Study only: no code, test, setting or existing doc was changed.

Labels on every claim: **RUN** (I ran code and saw it), **READ** (I read the whole path), **PARTIAL** (I read some of it: usually the file's own notes, its settings and its entry point), **GUESS**. Paths are from the repo root; `adapt/…`, `learning/…`, `usage/…`, `mind/…` are short for `src/league/…`.

## 0. Stamp

- **Model:** Claude Fable 5.2 (`claude-fable-5-2`).
- **Date:** 2027-01-01.
- **Commit:** `5c3868ad39d6829196b4389105fd741e9a70759a`.
- **Time and runs:** one sitting, roughly an hour and a half. Four throwaway scripts outside the repo, five runs: three seasons of an 8-team league on Classic, three on New, one full 32-team season on Classic (5.3 minutes), a practice-noise test, and three full-length games.
- **How much is what (by claim, estimated):** RUN about 10%, READ about 40%, PARTIAL about 45%, GUESS under 5%. The engine's in-play code, the usage model's arithmetic, the defense-evolution code and the front office are mostly PARTIAL. Section 11 lists what I did not open.

## 1. The whole system on one page

**One score.** Every scrimmage snap is scored in expected points added (EPA): what the down, distance and field position were worth after the snap, less before. The table of what a situation is worth is itself fitted from the league's own snaps each summer.

**One record shape.** Almost everything that learns keeps the same thing: a count of tries and a sum of EPA for an option (a play, a coverage, a fourth-down choice, a tackle style). This pair is called a belief.

**One formula, used twice.** Coaches and players pick the same way. Start from a written rule's odds. Pull each option's average EPA toward a wider average when it has few tries. Lean toward the better options. Keep a floor so nothing is forgotten. Coaches do it in `adapt/choose.ts`; players in `engine/src/sim/learning.ts`.

**Three groups that never talk.**
1. **Staffs** learn which *plays and calls* work. They never see who is on the field.
2. **Players** learn which of their own *in-play habits* work (juke or truck, wrap or big hit). They never see who they did it against.
3. **Front offices** learn what *kinds of men* are worth, by a regression over ratings, height and weight. They never see the play or the call.

**Two systems side by side.** Classic is the default. New is a switch per league with two sliders (Coaches, Players). On New the league keeps *both* memories and studies every season twice.

**What is truly different between the two:**
- Classic: every staff studies the whole league's film, so all 32 defenses hold the *same* film of what beats what (RUN: identical to the number). New: each staff studies its own games, by the Coaches slider.
- Classic judges a new play on 32 practice snaps, which is mostly luck (RUN: a play "beats" an exact copy of itself about 30% of the time). New judges it on about 160 fresh paired snaps.
- New adds a summer "matrix" (plays tried against calls in practice) that only defenses read.

**Much of the decision-making is written, not learned:** the run/pass starting odds, the end of a half, timeouts and tempo, hot routes and motion, kicks, the quarterback's choice of receiver, blocking, growth and decline, injuries, how AI teams misjudge players, trades, contracts.

**Much of what is "learned" is told.** Defenders react faster to the exact play that was called. Hot routes and motion read the real defensive call. Every staff knows every play's exact name and every defense's exact call, snap by snap. Rule changes are learned from paired replays of the same snap with men's ratings nudged, which no coach could run.

**Data is thin where it is cut finest.** A full season films about 33,000 snaps (RUN). Fifteen starting plays share them, one play taking 36%. There are 33 defensive calls. Half the call-against-play cells have 20 snaps or fewer. Fourth down has 68 situation cells with a median of 12 tries. A quarterback scrambles 14 times a season.

**The per-snap play log (all 22 men, ratings, size, the play, the call, the result) exists and is read by no learner.** Staffs learn only from season totals.

## 2. Every learning system

"Classic" and "New" say whether it is on by default in each. A league is Classic unless `extra.sandbox.learning.system` is `new` (`learning/config.ts:55`, `:101`). Data per season is for the full 32-team league, from one RUN season unless marked.

| # | Name | Who learns | Decides | Sees | Can't see | Math | Data per season | Classic | New | File | Label |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Expected points table | League | What a situation is worth; every EPA | Down, distance box (3), 10-yard field box, next score | Score, clock, who is playing | Mean next score per box, pulled to the engine's table by 40 snaps; old film ×0.5 a year | 33k samples over ~100 boxes | On | On | `adapt/epa.ts:33`, `adapt/ep_table.ts:41` | READ + RUN (counts) |
| 2 | Win probability | League | Values fourth-down options | Margin, time left, EP | Teams, timeouts beyond a fixed bump | Normal curve; two numbers picked from a grid by best fit; needs 1,500 samples | 33k samples in ~800 bins | On | On | `adapt/wp.ts:60` | PARTIAL |
| 3 | The chooser | Every staff | Turns film into odds for any call | Rule's odds, each option's belief | Anything not in the key | odds × e^(trust × 10 × gap to best), gap capped at 6; 8% of calls by the rule alone | n/a | On | On | `adapt/choose.ts:43`, `:58` | READ + RUN |
| 4 | Film study | Staff | What each staff believes | Season totals by play, situation, call, call×play | The men; formation; field; score | Add season's sums to last year's ×0.5 (×0.15 after a rule change); forget under 3 snaps | 33k snaps | League-wide film | Own film by slider | `adapt/learn.ts:232`, `learning/film.ts:152` | READ + RUN |
| 5 | Play call | Staff (offense) | Which play; run or pass falls out | Down/distance box (6), each play's belief, mastery, today's calls | Who is on the field, field position, score, clock | Chooser; play pulled to book mean by 60 snaps, to its situation by 20 | ~1,040 calls a team | On | On | `adapt/staff.ts:209`, `:230` | READ |
| 6 | Reading today's game | Staff (both sides) | Shifts expected calls / expected plays | Exact plays and calls of this game so far | Results of today's snaps | Today's counts blended with season shares (60 and 20 snaps) | ~120 snaps a game | On | On | `adapt/ingame.ts:57`, `:78` | READ |
| 7 | Check at the line | Staff (offense) | Switch to another play, same formation | Men in the box, men deep; its film of plays vs calls | The real call; disguise (none is shown) | Re-draw with look-weighted values; never to a worse-rated play | 31k looks, 15 look cells, median 86 | On | On | `adapt/line.ts:52`, `:118` | READ |
| 8 | Flipping a play | Staff (offense) | Mirror the call or not | Run/pass × strength to field, boundary, middle | Defense, men | Chooser, 50/50 prior | 30k, 12 cells | On | On | `adapt/flip.ts:72` | READ |
| 9 | Side lean | Staff (defense) | Which side the run-blitz safety rolls to | Opponent's keep/flip record | Everything else | Mirror share pulled to 50% by 12 snaps, capped at 85% | Opponent's snaps so far | On | On | `adapt/flip.ts:97`, `adapt/side.ts:32` | READ |
| 10 | Defensive package | Staff (defense) | Base, nickel or dime | Wide receiver count × distance | Backs, tight ends | Chooser over a written map | 34k, 9 cells | On | On (same) | `adapt/staff.ts:322-331` | READ |
| 11 | Coverage and blitz | Staff (defense) | One of 33 calls | Opponent's play mix; each call's film vs each play and in the down/distance box | **Formation**, men, field, score | Chooser; matchup pulled to call mean by 20 snaps | 466 call×play cells, median 20 snaps | On | On, ×3 pull, 200-snap situations | `adapt/staff.ts:322`, `learning/weigh.ts:26` | READ + RUN |
| 12 | Familiarity | Staff (defense) | How fast defenders react | Snaps of the **exact called play** it has studied | n/a (it is told) | x/(x+40); reactions ±35% | All league snaps ÷ teams | League share | Own snaps | `adapt/staff.ts:416`, `:440` | READ |
| 13 | Scheme | Staff (defense) | Starting odds per coverage | Plays it faced; film by coverage | Blitz count, formation, own men | Moves 35% toward target a summer; may copy a top-4 defense; ±8% drift | One step a year | On | On | `adapt/scheme.ts:47`, `:135` | READ |
| 14 | Mastery | Staff (offense) | How cleanly a play is run | Its share of the team's snaps | Results | +0.15 a year + 1.5 × share, to 1 | 1 step a year | On | On | `adapt/learn.ts:603` | READ |
| 15 | Inventing (Classic) | Staff (offense) | Keep a new play or not | 32 practice snaps vs own men, engine's default defense | Defenses it will meet | Keep if ≥ best same-kind play + 0.1 EPA | 69 ideas tried league-wide, 11 kept | On | Replaced | `adapt/learn.ts:456`, `:640-670` | READ + RUN |
| 16 | Honest practice (New) | Staff (offense) | Keep a new play or not | Calls its offense met with that personnel; paired snaps | n/a | First look 32 paired snaps; then 160 fresh; keep if ahead by 0.1 and 1.5 standard errors | 3 of 51 ideas kept (8 teams, 3 years) | Off | On | `learning/practice.ts:61`, `:144` | READ + RUN |
| 17 | Copying and dropping | Staff (offense) | Add another team's play; cut the worst | Film of the play; backs/TE count; WR speed | Fit beyond that | Needs proof (≥15 snaps or 0.2% of league snaps), beat its median by 0.05, a copycat dice roll; max 2; drop past 20 | 0 copied in year 1 (RUN) | On | On, own film | `adapt/learn.ts:612-630`, `:491`, `:677` | READ |
| 18 | Matchup matrix and pattern finder | League, read by staffs | What a thin matchup starts from; seeds ideas | Practice snaps of any play vs any call | Real game context | Additive pooled estimate of 13 parts; flag, then confirm on fresh snaps | Up to 3,000 practice snaps | Off | On (defenses only) | `learning/matrix.ts:181`, `learning/matrix/config.ts:94` | PARTIAL + RUN |
| 19 | Trial games | League (New) | Film before a new or changed league's first game | Full games replayed with and without the change | n/a | 24 games, each snap twice from one seed | 24 games | Off | On | `learning/trial.ts`, `learning/trial_config.ts:11` | PARTIAL |
| 20 | Fourth down | Staff | Go, punt or kick | Field zone × distance × late-and-behind; win-probability view | Who is on the field | Chooser; film of ΔWP pulled to the model's by 20 | 3,619 calls, 68 cells, median 12 | On | On | `adapt/decisions.ts:237` | READ |
| 21 | The try | Staff | Kick or go for two | The rule's own pick, late or not | Opponent, men | Chooser on points scored | 1,343, 5 cells | On | On | `adapt/decisions.ts:292` | READ |
| 22 | Lateral rate | Staff | How often carriers lateral | Late-and-behind or not | Everything else | Chooser over off / rare / often | 34k, 6 cells | On | On | `adapt/decisions.ts:311` | READ |
| 23 | Opponent's tendencies | Staff (defense) | What it expects him to run | Exact play counts: last season + this season | n/a | Plain sum | His ~1,040 snaps | On | On (fade part off) | `adapt/learn.ts:422`, `src/league/season.ts:59` | READ |
| 24 | In-play choices | Player | 12 habits (see 4.24) | His own tries and EPA per option, plus a league lesson | Opponent, situation, teammates | Option mean pulled to his own mean by 12 tries; log-odds +4 per EPA, capped ±2.5 | QB short throws 591; scrambles 14; tackles 30; catch-point 17 | On | On | `engine/src/config/learning.ts`, `engine/src/sim/learning.ts` | PARTIAL + RUN |
| 25 | League lesson for players | Player, from league | Where each habit starts | Everyone's record at his position | Who they were | Adds 24 tries at the league's average | All players pooled | On (fixed) | On (Players slider) | `src/league/shared_film.ts:42`, `learning/players.ts:10` | READ |
| 26 | What a man is worth | Front office | Depth chart, draft, free agency, re-signing, trades | On/off EPA, ratings, height, weight, by position | Play, call, opponent | Own production pulled by 400 snaps; bins and ridge regression by men; ≥12 men, ≥2.5 standard errors | 929 man-rows | On | On | `usage/learn.ts`, `usage/model.ts`, `usage/config.ts:352` | PARTIAL + RUN (counts) |
| 27 | Depth chart and rotation | Staff | Who starts, position moves, rest share | #26 plus each man's snaps at the slot | Which plays the team runs | Margins (2 points offseason, 4 in season); 35% yearly chance of a trial | Weekly from week 3 | On | On | `usage/depth.ts`, `usage/inseason.ts`, `usage/config.ts:368-377` | PARTIAL |
| 28 | Carrier body preference | Staff | Draft and free-agent value of a ball carrier's weight | EPA per carry by position and 10-lb bin | Everything else | Bin mean pulled to position mean by 80 carries; ±25% | 23 bins | On | Off when #26's one-worth is on | `adapt/prefs.ts:22`, `src/league/world.ts:349-354` | READ |
| 29 | Rule and physics practice | League | What a house rule or physics change pays for, into #26 | Paired replays with every attribute nudged | Changes to downs, clock, field | Two runs must agree; 4 standard errors together | 1,000 × 2 snaps first year | On (only with house rules) | On | `src/league/trait_practice.ts`, `usage/config.ts:378` | PARTIAL |
| 30 | Adjusted overall | Commissioner only | Nothing (a report) | Paired nudged replays | n/a | Mean EPA difference per point | Once measured, every summer | Off until first measured | Same | `src/league/adjusted/measure.ts` | PARTIAL |
| 31 | Coaching careers | League | Who runs a side or a team; what style he brings | Points taught, group quality, side's results vs other teams | Play calls | Ranked against other teams; staff moves part-way to his average style | Yearly | On | On | `mind/coaching.ts:53` | PARTIAL |
| 32 | Passing it down | Player | Extra growth for young men | Teacher's leadership, years, rating | Results on the field | A share of the pupil's own yearly growth | Yearly | On | On | `mind/mentor.ts` | PARTIAL |
| 33 | Learning a new position | Player | Fit at a position he was moved to | His snaps there | Results | 600 snaps to learn | His snaps | On (moved-by-person men only) | Same | `src/league/moved_snaps.ts:26`, `src/franchise/fit/` | PARTIAL |
| 34 | Your coach learns from you | Your staff | Its play and call beliefs | Snaps you played | n/a | Same film; ×0.6 a year, 5 years | Your games | On | On | `src/league/livefilm.ts:29` | PARTIAL |
| 35 | They adjust to you | Opposing staffs | Familiarity with your plays | Snaps you played: faced ×2, scouted ×1 | n/a | Adds to #12's count | Your games | On | On (reduced) | `adapt/staff.ts:429`, `adapt/learn.ts:412` | READ |
| 36 | Smarter defense / offense on the game screen | Opponent, within one game | Its call against your habits | Your finished snaps this game | Your call for this snap | Engine's own reader; starts every game at zero | One game | On | On | `engine/src/sim/next/ad_learn.ts`, `ao_caller.ts`, `src/game/next/ad_plan.ts` | PARTIAL |
| 37 | Defenses drawn up from weak spots | Staff (defense) | Own defensive designs | Where throws landed | n/a | Practice, keep if fewer points | n/a | **Off** | **Off** | `adapt/defense_learn.ts`, `defense_ideas.ts:49`, `landing.ts:18` | PARTIAL |
| 38 | Whole defenses that evolve | Staff (defense) | A book of defenses | Plays faced by kind and situation | n/a | Mirrors #15 and #17 | n/a | **Off** | **Off** | `adapt/defense_evo.ts`, `defense_evo_config.ts:88`, `learning/defenses.ts:23` | PARTIAL |
| 39 | Personnel, borrow, fade | Staff (defense, New) | Package by backs/TE/WR; thin matchups borrow; last year fades | see 4.39 | | | | n/a | **Off** ("not shown to help") | `learning/personnel.ts`, `borrow.ts:30`, `fade.ts:14` | READ |
| 40 | Your word and reputation | Players, about teams | What a man asks to stay or sign | Promises kept and broken, men moved on early | Football | Counted, remembered 3 summers | Rare | On | On | `mind/word.ts`, `mind/stay.ts` | PARTIAL |
| 41 | Scouting knowledge | The person only | What you know of a prospect | Stats, testing, reports | Truth | Precision-weighted update per report | Draft room | On | On | `src/franchise/scouting/estimate.ts`, `src/franchise/draft/known.ts` | PARTIAL |
| 42 | Adaptation speed | League setting | Scales most of the above per side | n/a | n/a | Off 0, Slow 0.5, Normal 1, Fast 2 | n/a | Normal | Normal | `adapt/speed.ts:30` | READ |

## 3. How they connect

```mermaid
flowchart TD
  SNAP[Every league snap] --> TAPE[Season film: totals by play, call, call x play, situation, carrier body, decision]
  SNAP --> EPS[Next-score samples] --> EP[Expected points table]
  SNAP --> WPS[Win samples] --> WP[Win probability]
  EP --> EPA[EPA of each snap] --> TAPE
  EPA --> PREC[Each player's own record]
  EPA --> USE[Who-played-where film]
  SNAP -. only if a host asks .-> LOG[Play log: one row a snap, 22 men]
  LOG -.-> NOBODY[Read by no learner: film room, reports, replays]

  TAPE --> STUDY[Film study, weekly and each summer]
  STUDY --> BEL[Staff beliefs: plays, calls, decisions]
  BEL --> CH{The chooser}
  RULES[Written rules: run/pass odds, coordinator odds, go chart] --> CH
  STYLE[Coach style: trust, run lean, curiosity, copycat, scheme] --> CH
  CH --> PLAY[Play call] --> CHECK[Check at the line] --> FLIP[Flip]
  CH --> PKG[Package] --> COV[Coverage and blitz]
  CH --> FOURTH[Fourth down, try, lateral rate]
  WP --> FOURTH
  MIX[Opponent's play mix] --> COV
  TODAY[Today's plays and calls] --> PLAY
  TODAY --> COV
  BEL --> FAM[Familiarity: reaction speed]
  REALPLAY[The real called play] ==> FAM
  REALCALL[The real defensive call] ==> HOT[Hot routes and motion: fixed chances]
  CLOCK[Written clock rules] --> PLAY

  BEL --> SUMMER[Summer: copy, invent, drop, scheme]
  SUMMER --> BOOK[Playbook] --> PLAY
  MATRIX[New only: practice matrix] --> COV
  MATRIX --> SUMMER
  STYLE <--> COACH[Coaching careers]

  PREC --> LESSON[League lesson by position] --> HABITS[In-play habits]
  PREC --> HABITS
  USE --> WORTH[What a man is worth]
  PRACT[Rule and physics practice] --> WORTH
  TAPE --> BODY[Carrier body preference] --> DRAFT
  WORTH --> DEPTH[Depth chart, rotation]
  WORTH --> DRAFT[Draft, free agency, re-signing, trades]
  NOISE[Fixed seeded misread per team and player] --> DRAFT
  DEPTH --> SNAP
  DRAFT --> SNAP
  HABITS --> SNAP
```

**In words.**
- Every snap feeds four things: the season film (totals), the expected-points samples, each player's own record, and the who-played-where film. A fifth, the play log, is written only when a host asks and is read by no learner.
- Staff beliefs come only from the season film. They are refreshed once a week in season (`src/league/season.ts:110`, `adapt/learn.ts:360`) and folded once a summer (`adapt/learn.ts:232`).
- The chooser mixes a written rule, a coach's style and those beliefs into every call. The play call, the check, the flip, the package, the coverage, fourth down, the try and the lateral rate all pass through it.
- Two arrows skip learning: the real play goes straight to the defense's reaction speed, and the real defensive call goes straight to hot routes and motion.
- The playbook changes once a summer. The matrix (New) feeds defenses' starting values and half of New's ideas.
- Players' habits come from their own record plus a league lesson. Nothing connects them to the staff.
- A man's worth comes from the who-played-where film and from rule practice. It drives the depth chart and every roster move. Nothing connects it to the playbook.

## 4. Full entry for each system

Short entries where the table says it all. "Enough data?" is my judgment from the RUN counts.

### 4.1 Expected points table (league)
- **Where:** `adapt/epa.ts:33` (settings), `:47` (reader), `:93` (yearly refit), `adapt/ep_table.ts:41` (one table per game). READ.
- **Decides:** nothing directly. It prices every snap, so it steers everything.
- **Sees:** down, distance in three boxes (≤3, ≤7, more), field in 10-yard steps, the next score. **Can't see:** score, clock, teams.
- **Records:** `[samples, points]` per box on the film (`Tape.ep`, `Tape.epBy`), folded into `AdaptState.ep`. Old samples ×0.5 a year. With "one expected points" on (default), film under other rules is **dropped**, not faded (`adapt/learn.ts:566-567`).
- **Starting values:** the engine's written table, worth 40 snaps a box. A new or changed league plays 24 quick games first if it has under 500 samples (`adapt/ep_table.ts:41`).
- **Written or learned:** learned, on a written prior.
- **Feeds:** every EPA; the quarterback's own target values in league games (`ep_table.ts` file note). PARTIAL on the quarterback side.
- **Data:** 33k samples, 100 boxes (RUN). Enough.
- **Works?** Never measured by me.

### 4.2 Win probability (league)
- **Where:** `adapt/wp.ts:60`, refit at `adapt/learn.ts:568`. PARTIAL.
- **Math:** chance = Φ((margin + weight × EP) / (spread × √share of game left)). Spread and weight are picked from fixed lists by best fit. Not ready under 1,500 samples (`wp.ts:74`); then fourth down falls back to EPA.
- **Feeds:** fourth down only. No play call, tempo or timeout reads it.
- **Data:** ready after one 8-team season (RUN).

### 4.3 The chooser (every staff call)
- **Where:** `adapt/choose.ts:43`, `:58`. READ.
- **Math:** weight = rule's odds × e^(trust × 10 × (value − best value)), the exponent never below −6. Then 8% × the coach's `explore` of every call is made by the rule alone. Options the rule never picks share 4% of the prior.
- **RUN:** with equal priors and trust 1, a 0.1 EPA gap gives 71/29; 0.3 gives 92/8; 1.0 gives 96/4 (the floor).
- **Learning in name only?** Partly. Trust is drawn between 0.5 and 2 (`adapt/learn.ts:147`). At ×10 per point, any gap past about 0.3 EPA ends at the floor, so *how much* better barely matters once the film has an opinion. With thin cells that opinion is often noise.

### 4.4 Film study (staff)
- **Where:** `adapt/learn.ts:232` (`studyFilm`), `:299` (`studied`), `:360` (in season); New: `learning/film.ts:152`. READ.
- **Records, per staff:** `beliefs` (per play, and per play in each of 6 down/distance boxes), `defense` (per call, per call × play, per call in a box), `decisions`, `bodies`. Stored in `LeagueWorld.adapt.staffs` (and `adaptNew.staffs`). Lasts: halves yearly; forgotten under 3 snaps; film of plays nobody runs is deleted (`learn.ts:343`).
- **Classic, as run:** all staffs' `defense` film was identical, 283 of 283 entries; situation beliefs identical, 78 of 78. Only whole-play beliefs differ: a staff's own snaps count double and each staff misreads a play's EPA by a seeded error of about 0.1/√(snaps/100) (`learn.ts:307-310`). **RUN.**
- **New, as run:** staffs' films differ (91 and 90 entries, 10 identical). **RUN.** Slider: 0 = own side only; 1 = both sides of own games; 2 = the whole league (`film.ts:98`).
- **Peeking:** see 6.
- **Feeds:** everything in the chooser; scheme; copying; familiarity.

### 4.5 Play call (offense)
- **Where:** `adapt/staff.ts:209` (rule's odds), `:230` (weights), `:245`; wired at `src/league/match.ts:1305`. READ.
- **Written part:** run chance by distance band from the engine's caller, ± the coach's run lean (capped at 0.2); pass odds by depth; each × (0.25 + 0.75 × mastery).
- **Learned part:** each play's EPA, overall and in the box.
- **Can't see but matters:** his own quarterback, line or receivers; the defense's quality; field position (a play is valued the same at midfield and at the 3); score and clock, except the written clock rules listed in section 5.
- **Data:** 15 plays share 33k snaps, but 6 boxes × a book of 15 to 20 gives cells with a median of 91 snaps league-wide (RUN). Fine on Classic (shared film). On New at slider 1 a team has about 2,000 snaps of its own games a year, so cells are 15 times thinner. GUESS on whether that is enough; never measured here.

### 4.6 Reading today's game (both sides)
- **Where:** `adapt/ingame.ts:78`, `:149`, `:175`; wired at `match.ts:1292-1349`. READ.
- **What it is:** a count of what the other side has called *today*, blended into the season's shares. It changes which calls are *expected*. The values still come from season film.
- **Doesn't see:** how today's snaps turned out. A play that has been stuffed five times today is not valued lower until next week's film.
- **Peeking:** the "film" holds the exact play id and the exact coverage and rusher count of every snap (`ingame.ts:25`).

### 4.7 Check at the line (offense)
- **Where:** `adapt/line.ts:65`, `:81`, `:118`; wired at `match.ts:1398-1436`. READ.
- **Honest part:** it reads only where defenders stand (`box-deep` counts) and works out which calls line up that way.
- **Limits:** the defense never answers a check. After a check, defenders' reaction speed is reset to the *new* play (`match.ts:1431`). Same formation only.
- **Works?** The decision index reports 6.83 yards on checked snaps against 5.40 as first called (`docs/decisions/README.md`, switch_on_2 line). Not re-measured.

### 4.8 Flip, and 4.9 side lean
- `adapt/flip.ts:72`: learned keep/flip by run or pass × where the strength points. READ.
- `adapt/flip.ts:97`, `adapt/side.ts:32`: the defense leans only its run-blitz box safety, from the offense's mirror share. READ. It is handed the real call's kind and drawn side (see 6).

### 4.10 Package, and 4.11 coverage and blitz (defense)
- **Where:** `adapt/staff.ts:322-394`; wired at `match.ts:1349`. READ.
- **Package:** written map by wide receivers (0 to 2 base, 3 nickel, 4 dime; short yardage base: `engine/src/config/plays.ts:113-115`); film per package in `WRs × distance`.
- **Call:** 11 coverages × 0, 1 or 2 extra rushers = 33 calls (RUN). Value = expected EPA allowed against the opponent's play mix, plus how the call does in this down/distance box.
- **Can't see:** the formation in front of it. It is handed the offense's whole play layer (`staff.ts:324`) and reads only the receiver count from it.
- **Data (RUN, full season):** 466 call×play cells, median 20 snaps, 123 with 60 or more. Calls range from 4,720 snaps (run blitz, no extra rusher) to 22 (quarters, two rushers). With a 20-snap pull, half the cells are half prior.
- **New:** pull ×3, cap 12, situations need 200 snaps (`learning/weigh.ts:26`); thin matchups start from the matrix (`learning/matchup.ts`).

### 4.12 Familiarity (defense reaction speed)
- **Where:** `adapt/staff.ts:416`, `:440`, `:453`; applied at `match.ts:1382`. READ.
- **Math:** x = snaps of the play the staff has studied (+40 if it is one of the 15 starting plays, + snaps watched in games a person played). Familiarity = x/(x+40). Reaction delays × (1 + 0.35 × (1 − 2f)); above 0.5, extra anticipation.
- **Classic:** x is the *league's* snaps of the play ÷ number of teams (`staff.ts:443`). A defense that never met the play knows it as well as one that met it weekly.
- **New:** x is its own snaps (`TeamStaff.seen`), plus what the next opponent has run (`film.ts:195`).
- **It is the one place the play's identity reaches the defense, and it is told, not read.**

### 4.13 Scheme (defense)
- **Where:** `adapt/scheme.ts:81`, `:135`; called from `src/league/world.ts:506-509`. READ.
- **Starts as:** one of five named schemes drawn from the seed (`adapt/staff.ts:151-157`).
- **Each summer:** target from film (by coverage only: blitz counts pooled, `scheme.ts:89`) against the plays it faced; a below-median defense may blend in 40% of a top-4 defense's scheme; ±8% random drift; moves 35% of the way.
- **Note:** on Classic the film is the league's shared film, so only the faced mix differs by team.

### 4.14 Mastery
`adapt/learn.ts:603`. Practice 0.15 a year plus 1.5 × the play's share of the team's snaps. Copied plays start at 0.35, invented at 0.5. Not tied to results. Affects passes (route timing); "a run is never run badly for being new" (`docs/decisions/README.md`, play_knowledge). READ for the update, PARTIAL for the effect.

### 4.15 Inventing, Classic
- **Where:** `adapt/learn.ts:634-670`, practice at `:456-471`, ideas from `adapt/mutate.ts:41`. READ.
- **Ideas:** a random edit (1 to 3) or cross of one of the better half of his own plays. Not aimed at anything. Count = 4 × curiosity (0.2 to 1), doubled after a rule change.
- **Test:** 32 snaps, his offense against his own defense, the engine's default coordinator calling (`learn.ts:466`). A quick cut drops clear losers after 12.
- **Yardstick:** his best play of that kind, practiced once, on the *first* idea's seed (`learn.ts:651-654`). Later ideas are compared with it across different snaps.
- **RUN:** the same play practiced on 60 different seeds: standard deviation 0.21 EPA (a pass) and 0.16 (a run). A play "beat" an identical copy on another seed by the 0.1 margin in 8 of 30 and 10 of 30 pairs. So an idea no better than the yardstick is kept roughly 3 times in 10. In the leagues run, 24% (8 teams, 3 years) and 16% (32 teams, 1 year) of ideas were kept.
- **Then:** the lucky practice score is stored as 32 snaps of real film for the play (`learn.ts:672`), so it starts out looking good.

### 4.16 Honest practice, New
- **Where:** `learning/practice.ts:61`, `:135`, `:144`. READ.
- Defense calls drawn from what his offense actually met with that personnel; yardstick and idea on the same snaps; 32-snap first look, then 160 fresh snaps that alone decide (ahead by 0.1 and by 1.5 standard errors). Only the fresh snaps become film. Half the ideas start from plays the matrix flagged.
- **RUN:** 3 of 51 ideas kept in an 8-team league over 3 summers.
- **Cost:** a simmed year on New took about twice as long as on Classic in the tiny league (RUN: 22 s against 11 s a year, matrix and second memory included).

### 4.17 Copying and dropping
`adapt/learn.ts:612-630`, `:491`, `:677-684`. READ. Fit is only: enough tight ends and backs, and for a deep pass, top-3 receiver speed within 4 points of the league's median. There is also a dice roll against the coach's copycat (`:624`). Drops the worst by film past 20 plays, never a kind's last two, never a user's play.

### 4.18 Matchup matrix and pattern finder (New)
- **Where:** `learning/matrix.ts:181`, `matrix/config.ts:94`, `matrix/find.ts`, `matrix/pool.ts`, `matrix/memory.ts:41`. PARTIAL (read config, driver, finder, memory; not the pool or run loop).
- **What:** each summer up to 3,000 practice snaps: every play against the calls, four fixed pairs of teams. The estimate for a matchup is a sum of 13 parts (kind of play, personnel, the play, coverage, rushers and their pairings), each pulled to zero by its own "doubt" in snaps.
- **Pattern finder:** any one or two plain facts about a play, with at most one about the call, that stands out by 0.1 EPA and 1.8 standard errors (3 with a call) is tried again on 200 to 600 fresh snaps.
- **Who reads:** defenses, as the starting value for thin matchups, worth 60 snaps (`learning/matchup.ts`). Offenses do not (`offense: false`). A staff may read only rows for plays it knows (`memory.ts:41`).
- **Discount written in:** practice is believed 45% for a play's worth, 90% for a matchup edge, 65% for a call (`config.ts:98`).
- **RUN:** in the 8-team league the third summer played 296 snaps and confirmed no pattern.

### 4.19 Trial games and change (New)
`learning/trial.ts`, `trial_film.ts`, `change.ts`. PARTIAL (file notes only). 24 games, 2 a team, each snap replayed once more as the game was before the change.

### 4.20 Fourth down, 4.21 the try, 4.22 lateral rate
`adapt/decisions.ts:237`, `:292`, `:311`. READ.
- Fourth down: the engine's go chart (× the coach's `risk`, which nobody has unless a sandbox dial or a carried coach sets it) is the prior. Values are change in win probability from a written outcome model (conversion chance learned per distance band, punt and kick from config), then film of what came of each call, pulled by 20.
- **Data (RUN):** 3,619 fourth downs a season in 68 cells, median 12. The written model decides most cells.
- Lateral rate: three options; the league's dial (0 by default) is the rule, so "rare" and "often" only come from the 4% novel share.

### 4.23 Opponent's tendencies
`adapt/learn.ts:422`, `:436`; `src/league/season.ts:59-64`. READ. Last season's play counts plus this season's, whole. Last year's 1,000 snaps outweigh this year's first 100 (the New "fade" part that fixes this is off).

### 4.24 In-play choices (players)
- **Where:** `engine/src/config/learning.ts` (the list), `engine/src/sim/learning.ts` (the reader), credit at `src/league/match.ts:1671-1674`, carried in `LeagueWorld.tendencies` (`src/league/world.ts:745`). PARTIAL: I read the list, the reader and the credit line, not each decision's own code.
- **The 13 records (12 switched on):** carrier's move (none, juke, spin, stiff-arm, truck, hurdle); how those moves went against their odds; scramble; throw away / hold / force; touch or bullet, short and deep; the back's lane; lateral; ball or man at the catch; pass-rush move; tackle style; receiver's release; and a defender's pick-or-swat, which is **off** (`engine/src/config/next/du.ts:176`; no such record after a full season, RUN).
- **Credit:** the whole snap's EPA goes to every decision made on it (negated for defenders). A tackle style is credited for a snap it had nothing to do with.
- **Lasts:** a career. **It never fades**, not yearly and not after a rule change (`world.ts:745`: it only adds).
- **Data (RUN, one full season, median per player):** QB short throws 591; receiver's release 234; rush move 196; back's lane 141; throwaway 53; deep style 48; tackle 30; carrier move 26; catch-point 17; scramble 14; lateral 3. With a 12-try pull and 4 log-units per EPA, the frequent ones can learn; scramble, catch-point, lateral and most tacklers cannot within a season.
- **Works?** `docs/player-learning.md` reports records on against off at +0.84 to +1.37 points a game over 40 games, and says 40 games swing about a point on the draw alone. Not shown to be more than noise. Not re-measured.
- **A person's own carries, throws and tackles write nothing** (`docs/player-learning.md`; not traced in code).

### 4.25 League lesson
`src/league/shared_film.ts:42`, `:74`. READ. Before each week every player's record gets 24 extra tries per option at the league's average for his position (options the league tried at least 3 times). On New the Players slider scales the 24 (`learning/players.ts:10`). On Classic there is no slider.

### 4.26 What a man is worth, and 4.27 depth chart and rotation
- **Where:** `usage/record.ts` (filming), `usage/learn.ts` (folding), `usage/model.ts` (reading), `usage/depth.ts`, `usage/inseason.ts`, settings `usage/config.ts:352-383`. PARTIAL: I read the settings and file notes in full, not the arithmetic.
- **Parts:** (a) a man's own production: his side's EPA with him on the field against without, pulled to his ratings by 400 snaps, worth up to ±15 overall points; (b) weight bins (20 lb) and (c) height bins (2 in), counted in men, not snaps: under 12 men or within 2.5 standard errors of zero says nothing; (d) a ridge regression of what is left on every rating plus height and weight at once, same bars; (e) position value from how much a better man swings EPA and how often the ball goes there; (f) rotation shares from starter-on against starter-resting.
- **One worth** (on): all of it is added to his overall in the draft and free agency, capped at 7 points on a draft board.
- **Depth chart:** rebuilt each summer and weekly from week 3; at most 2 position moves a summer, 1 change a week; a 35% yearly chance to try someone somewhere new.
- **Can't see:** the plays his team runs, the coverage, the opponent. It cannot learn "a heavy back helps on dives".
- **Data:** 929 man-rows after one season (RUN). The config's own note says the 2.5 bar is "unmeasured (measurements were at 2)" (`usage/config.ts:360`).
- **Written numbers inside:** starting position weights and rotation shares (`src/league/config.ts:156`), touch rates, every cap.

### 4.28 Carrier body preference
`adapt/prefs.ts:22`, `:35`. READ. A second, older record of the same thing as 4.26(b), for ball carriers only, in 10-lb bins. On Classic it is still handed to the draft and free agency beside one-worth, "so a carrier's weight counts twice" (the code's own comment, `src/league/world.ts:351-354`).

### 4.29 Rule and physics practice
`src/league/trait_practice.ts`, `src/league/physics_change.ts`. PARTIAL (file notes, settings). Runs only when the league has house rules or changed physics. Pairs of replays of one snap with every attribute nudged up or down by a coin, scored with and without the rule. A trait counts when two separate runs agree and stand 4 standard errors clear. It does not see changes to downs, the clock or the field.

### 4.30 Adjusted overall
`src/league/adjusted/measure.ts`. PARTIAL. The same paired-replay idea, for every attribute at every position, for the commissioner's eyes. A test forbids any staff code from importing it. Measured, not learned.

### 4.31 Coaching careers, 4.32 passing it down
`mind/coaching.ts`, `mind/mentor.ts`. PARTIAL. Position coaches are ranked on what they taught and how their group and side did; the best take over a side, then a team, and the staff's style moves part of the way to the average style of the staffs they worked on. This is the only way `risk`, `explore`, `mutation` and `drift` get a value in a normal league. Teaching adds a share of a young man's own growth; it does not read results.

### 4.33 to 4.36 Where a person is involved
- **Moved men** learn a new position over 600 snaps; simmed snaps count only for men the person moved (`src/league/moved_snaps.ts:26`, `everyone: false`). PARTIAL.
- **Your coach** folds the snaps you play into his film (`src/league/livefilm.ts:29`). PARTIAL.
- **Their defenses** count snaps they faced from you double and snaps their next opponent showed once (`adapt/staff.ts:429`), on top of league film. READ.
- **On the game screen** a second, separate reader (the engine's Smarter defense and Smarter offense) learns your habits within one game and starts each game knowing nothing (`src/game/scout_report.ts` file note). In simmed league games the league's own in-game read (4.6) is used instead (`match.ts:1288-1293`). PARTIAL.

### 4.37 to 4.39 Built and off
See section 8.

### 4.40 Your word, 4.41 scouting knowledge
PARTIAL, file notes only. Both change later decisions from past events, neither touches a snap.

## 5. Decisions that don't learn

Each could learn, and doesn't. "Written" = a fixed rule or number; "chance" = a fixed probability; "seeded" = a random draw.

**Offense**
- **Run or pass starting odds** by distance. Written (`adapt/staff.ts:209-212`). Film moves them only through individual plays.
- **Hot route** (10% of blitzed passes), **motion** (4% against man looks), **the better back** (50% when 3 points better). Chance (`adapt/audible.ts:42-48`). No film is kept of them.
- **End of half:** two-minute drill, milking the clock, last play, kneel, spike, kick now. Written; the code says "Told, not found, and said so" (`adapt/late.ts:6`).
- **Timeouts and tempo.** Written engine clock rule (`match.ts:1205-1222`).
- **Formation and personnel.** Come with the play; never chosen for the opponent.
- **Which idea to try.** Seeded random edit (`adapt/mutate.ts`). Not aimed at a weakness (Classic).
- **Mastery gain.** Written.

**Defense**
- **Coverage starting odds and blitz chance.** Written coordinator table × a seeded scheme.
- **Disguise, alignment, who covers whom inside a call.** Written engine rules. PARTIAL.
- **Answering a check or an audible.** Nothing.
- **Reaction speed.** A written curve on a count (4.12).

**Players**
- **The quarterback's choice of receiver and his reads.** An expected-points model over each option's catch and interception odds, with no record (`engine/src/policies/heuristicQb.ts`; listed as "Next, 1" in `docs/player-learning.md`). PARTIAL.
- **Blocking assignments, pursuit angles, zone drops, route running.** Written. PARTIAL.
- **Growth and decline.** Seeded by age, potential and work ethic (`src/league/develop.ts`, `src/league/config.ts:316-323`).
- **Injuries.** Chance from contact, mass, speed, age, traits (`src/league/config.ts:122-142`).
- **Fatigue and weather effects.** Written layers (`match.ts:1469-1474`). Staffs never adjust calls to weather: the sky film (`Tape.skies`) is "kept for every season; nothing reads it yet but reports" (`match.ts:177`).

**Kicking and returns**
- Field goal, punt, onside kick, whether a kick is returned, return play. Written or chance (`match.ts:1803-1817`). Only the *choice* to kick on fourth down learns (4.20).

**Front office**
- **How a team misjudges a player.** A fixed seeded error per team and player, for current level and for potential, that never shrinks however long he plays (`src/franchise/trade/models.ts:82-93`).
- **Draft board.** The trade value model × 8% seeded noise (`src/franchise/draft/board.ts:46-47`), plus need by written marks. Learns only through 4.26's points.
- **A team's "scheme" for trade value.** A draw from the seed with no link to what it calls (`models.ts:69-72`); the counted version is off (`src/league/config.ts:206`, `calledSchemes`).
- **Trade accept/decline.** Written anti-exploit rules (`src/franchise/trade/evaluate.ts`). One proposal a team a summer.
- **Contracts, re-signing asks, cuts, free agency rounds.** Written (`mind/stay.ts`, `src/league/offseason.ts:287`). PARTIAL.
- **Retirement.** Chance by age and rating (`src/league/config.ts:324`).
- **Coaching hires.** Written ranking rule.

**League**
- **Coach style** (trust, curiosity, copycat, run lean). Seeded at birth (`adapt/learn.ts:198`); changes only when a former player takes the job.
- **Every pull, cap and floor** in sections 2 and 4.

## 6. Peeking

Places where the truth is handed in, not read or learned. Ordered by how much they shape results (my judgment).

1. **The defense's reaction speed is keyed to the real called play.** `match.ts:1382` passes `playId` to `familiarityLayer`; after a check at the line it is re-keyed to the new play (`match.ts:1431`). READ. (Known.)
2. **Defenders are told run or pass after the snap.** Engine defenders branch on `state.call.type` and on whether the pass has a fake (`engine/src/policies/coverageDefense.ts:556-569`, `:613`, `:636`; also `engine/src/sim/next/mq_spy.ts:50`, `mn_adjust.ts:22`, `mn_press.ts:131`). A linebacker "bites" only because the code knows it is a play-action pass. PARTIAL. (Known in outline.)
3. **Hot routes and motion read the real defensive call.** `match.ts:1490` hands `call: dcall`; `adapt/audible.ts:93` reads coverage and rusher count. READ. (Known. The fix the map names, #940 and #941, is not in this commit; I did not open those PRs.)
4. **Film carries exact labels.** Every staff's film is keyed by the exact play id and by the exact coverage and number of extra rushers (`match.ts:1637-1641`). A real coach sees alignment and movement and has to infer the call. On Classic this covers every game in the league. READ.
5. **The defense knows the opponent's exact play frequencies** (`src/league/season.ts:62`), and within a game each side gets the other's exact play or call the moment a snap ends (`adapt/ingame.ts:25`). READ.
6. **On Classic every defense knows a play it has never faced** as well as the teams that have (4.12). READ.
7. **Counterfactual replays.** Rule and physics practice, trial games, the matrix and New's honest practice all replay the *same seeded snap* with one thing changed (`trait_practice.ts` file note; `learning/trial.ts` file note; `learning/practice.ts:126`). No coach can rerun a snap with the same luck. This is how rule changes are "learned". PARTIAL.
8. **The matrix is one table for the whole league,** played by four fixed pairs of teams, using the league's true average mastery and familiarity for each play (`learning/matrix.ts:115`). A staff may read only rows for plays it knows. READ.
9. **AI players choose with the engine's true odds.** The carrier weighs "each move's odds on this man, the two men's real weights, his height, his ratings" (`engine/src/sim/aiMoves.ts:6-9`); the quarterback computes each option's catch chance with the real contest model and the defenders' real ratings (`engine/src/policies/heuristicQb.ts`, imports `contestOdds`). PARTIAL.
10. **AI front offices start from true ratings and true potential.** Value = truth + a fixed error (`src/franchise/trade/models.ts:82-93`; `src/franchise/trade/value.ts` file note). The person gets scouting knowledge instead (`src/franchise/draft/known.ts`). The usage regression reads true ratings, height and weight for every man. PARTIAL.
11. **The side lean is handed the real call's kind and drawn side.** `match.ts:1369` passes `side.sit` (built from the called play's run-or-pass kind, `match.ts:1338`) and `strong`. The defense still has to guess the flip. READ. Small.
12. **The coverage call is handed the offense's whole play layer** (`adapt/staff.ts:322-325`) and chooses to read only receiver counts from it. Not a peek today; one line from being one. READ.
13. **Each player starts from every other player's results** at his position, league-wide, every week (4.25). READ.
14. **Noise exists in only one place:** a staff's misreading of a play's overall EPA (`adapt/learn.ts:308`). Calls, matchups, situations, decisions and bodies are read exactly.

**Checked and not a peek:** the check at the line reads alignment only (`adapt/line.ts:65`; `match.ts:1401-1408`). The game-screen Smarter defense and offense take finished snaps only (file notes; PARTIAL). A "turned" defensive design reads the offense as it lines up (`match.ts:1163`).

## 7. Disconnects, duplicates, conflicts

**Disconnects**
1. **Plays and men never meet.** No call is valued by who runs it or who defends it; no man is valued by the plays he is used on. READ (4.5, 4.11, 4.26).
2. **The defense's call is blind to formation,** while the offense's check reads the defense's alignment. READ.
3. **The play log is read by no learner.** It has the 22 men, ratings and size, the play, the call, target, air yards, separation, pressure, yards before contact, EPA (`src/league/playlog.ts:94-185`). It is written only when a host asks (`src/league/runner.ts:82`). No file under `adapt`, `learning`, `usage` or `mind` reads its rows. READ (by search).
4. **Today's results don't reach today's calls.** In-game reads count calls, not outcomes; film is refreshed weekly. READ.
5. **Simmed playoff games leave no staff film** (only games a person played are added: `src/league/season.ts:405`, `:431`), though players' records do take them (`:417`). READ.
6. **The long-run sim plays without player learning.** `src/league/longrun/run.ts:73` passes no player records to the season (`undefined`), while the app's own paths do (`src/league/world.ts:493`, `src/league/runner.ts:82`). Any verdict from `sims/league.ts` is about a league where habits never reach the field. READ.
7. **Players' records ignore rule changes and age.** They never fade (4.24), while staff film drops to 15%.
8. **Win probability stops at fourth down.** Play calls, tempo and timeouts are blind to score and clock outside the written rules.
9. **The matrix reaches defenses only;** offenses don't read it (`matrix/config.ts:98`, `offense: false`).
10. **Move film is recorded and unused.** `Tape.moves` (attempts and wins by move, carrier body and tackler position) is read only by the almanac's notes (`src/league/almanac.ts:214`).
11. **A person's games** hand staffs film without carriers or decisions (`learning/film.ts:84`, `callsOnly`), and write no player records for the men he controls.
12. **What a coach learned stays with the team, not the coach.** Film and books belong to the team; a hired coach brings only style numbers.

**Duplicates**
1. **What a body is worth:** carrier prefs (4.28), weight bins, height bins, the regression's height and weight terms (4.26), rule practice (4.29), adjusted overall (4.30). Six readings of one question.
2. **What beats what:** the staff's `defense` film, the offense's separate copy `callFilm` (`adapt/staff.ts:104-108`), the matrix, the borrow part, the scheme's film target, defense-evolution's film, and the engine's written play × coverage table for quick games (`engine/src/config/next/ao.ts`, per the decisions index).
3. **How well a defense knows a play:** `beliefs[play][0] ÷ teams`, `known`, `seen`, `watched` (`adapt/staff.ts:96-103`). Four counters.
4. **What the opponent will do:** season mix, in-game read, side record, the (off) fade, the game screen's Smarter defense, the scout report.
5. **Two whole memories.** On New, `adapt` and `adaptNew` both study every season (`src/league/world.ts:511-516`).
6. **Scheme and film learn the same thing.** The scheme is the prior on coverages; the film is the value of coverages. Both move toward what held, from the same film.
7. **Kinds of play:** `adapt/family.ts`, `adapt/play_kinds.ts`, the matrix's facts, the engine's `AdKind`. Four sortings.
8. **Scouting:** the Kalman knowledge model (person) and the fixed-error `ScoutModel` (AI).
9. **Fourth down:** go chart, EPA film (`fourth`), win-probability film (`fourthWp`).
10. **Inventing:** Classic's and New's, plus the same again for defenses (off).

**Conflicts**
1. **A carrier's weight counts twice on Classic** (4.28).
2. **Scheme and film push the same way at once** (duplicate 6), so a coverage that held is boosted in both prior and value.
3. **Clock rules multiply learned weights** (`match.ts:1320-1325`): late in a half the written factor overrides what film says.
4. **The in-game read and the check stack.** The offense re-weights for today's calls, then the check re-weights again with the same film.
5. **Classic's lucky inventions get a head start twice:** a flattering practice score stored as film (4.15), and low familiarity that makes any new play work at first (4.12). Film then has to unlearn both.
6. **Familiarity punishes what film rewards.** The more a play is run, the faster defenses react; its EPA already includes that. The chooser cannot tell "a bad play" from "a known play".
7. **Shared film makes Classic defenses clones** (RUN), while schemes and coach styles exist to make them differ.

## 8. Dead weight and things never built

**Built, off by default**
- Defenses drawn up from where throws land: `adapt/defense_learn.ts`, `adapt/defense_ideas.ts:50`, with landing film `adapt/landing.ts:18`.
- Whole defenses that evolve: `adapt/defense_evo.ts` (420 lines), `defense_evo_config.ts:89`, 23 base defenses `adapt/defense_base.ts`; New's version `learning/defenses.ts:23` (off in `learning/config.ts:58`).
- New's personnel, borrow and fade parts (`learning/config.ts:57`): "didn't show that they help".
- Offenses leaning harder (`learning/weigh.ts:26`, `offense: false`); offenses reading the matrix (`matrix/config.ts:98`).
- Defenders choosing pick or swat by expected points (`engine/src/config/next/du.ts:176`), with its `ballPlay` record.
- Counted team style for trades (`calledSchemes`, absent = off).
- Simmed snaps teaching every moved man (`moved_snaps.ts:26`).
- Who changed scheme, kept for notes (`adapt/scheme.ts:47`, `keepMoves: false`).
- The sandbox "everything" switch (`learning/config.ts:56`).

**Built, never read by the game**
- `learning/matrix/what_if.ts` ("what if he had thrown it to somebody else"): imported only by `test/league/learning/matrix.test.ts:30`. READ (by search).
- The matrix's `gains` table when `offense` is off.
- On Classic, nothing else; on New, the whole Classic memory is kept and updated only as a way back.

**Recorded, never used for a decision**
- `Tape.skies` (weather), `Tape.moves`, `Tape.defense` beyond the matrix's call shares, the play log (section 7).
- The yards, successes, touchdowns and turnovers in every film line: staff beliefs read only snaps and EPA (positions 0 and 5 of the six, e.g. `adapt/learn.ts:310`, `learning/film.ts:60`). Fourth-down conversions read successes (`adapt/decisions.ts:267`).

**Learning in name only**
- Lateral rate: three options, the rule says "off"; the film can only ever nudge a 4% share.
- Fourth down and the try in most cells: medians of 12 and 32 tries against a 20-try pull and a written model.
- Coach `risk`, `explore`, `mutation`, `drift`: multipliers nobody has by default.
- Anything the chooser touches once a gap passes about 0.3 EPA (4.3).

**Planned, not built**
- **A random-forest or lasso pattern finder.** The plan allows one "only if it beats simple pooling" (`docs/away/learning_plan.md:155`); a forest was tried in measurement and "did no better … so there is none" (`learning/matrix/config.ts:86`; `docs/decisions/matchup_matrix.md:49`). No forest code is in the repo. READ.
- **The quarterback's read and target learning**, more rush moves, release against press, who blocks whom (`docs/player-learning.md`, "Next").
- **Schemes and schools** as detected groups (`docs/decisions/README.md`, look_package_scheme: "not built").
- **A scouting year** (`src/franchise/draft/known.ts:3`).
- **Bodies under a changed rulebook** (downs, clock): "tried, not built" (`docs/decisions/new_learning.md:123`).
- **Per-snap columns** for formation, throw left/right and where a run crossed the line (the map's own list).
- The map's PRs #902, #914, #940, #941: not in this commit; not opened.

## 9. Data

**Per snap, onto the season film** (`Tape`, `src/league/match.ts:160-236`). Each line is six numbers: snaps, yards, successes, touchdowns, turnovers, EPA (hundredths).

| Film | Key | Written at | Read by |
|---|---|---|---|
| `plays` | play id | `match.ts:1637` | Play beliefs, copying, lore, matrix shares |
| `sits` | play @ one of 6 boxes | `:1640` | Play beliefs by situation |
| `matchups` | call \| play | `:1639` | Coverage values, checks, in-game reads, scheme |
| `defSits` | call @ box | `:1641` | Coverage values by situation |
| `defense` | call | `:1638` | Matrix call shares; reports |
| `teams` | team, play | `:1642` | Opponent mix; own-snaps weight |
| `carriers` | position : weight bin | `:1668` | Carrier body preference |
| `decisions` | decision @ situation \| option | `:1645`, `:1580`, `:1746` | Fourth down, try, package, flip, lateral, check |
| `ep`, `epBy` | down \| distance box \| field box | PARTIAL | Expected points |
| `wp` | margin, time, EP bin | `:1589` | Win probability |
| `sides` | team, situation \| keep or flip | PARTIAL | Side lean |
| `usage` | man × slot, side, rotation | `:1670` | What a man is worth, rotation |
| `own` | by rules, by team, with/without ball | `learning/film.ts:57` | New only: own film |
| `moves` | move \| carrier body \| tackler position | `:262` | **Reports only** |
| `skies` | sky \| run or pass | `:1643` | **Reports only** |
| `landings`, `faced`, `defDesigns` | spot; situation × kind; design | `:1657-1663` | Only with the off systems |
| `live` | who ran, who faced | PARTIAL | Watched familiarity |

**Per snap, onto each player** (`GameResult.learned`, `match.ts:1674`): decision, option, +1 try, + the snap's EPA.

**Per snap, play log** (only when asked; `src/league/playlog.ts:94-185`): game, play number, kind, quarter, clock, offense, both scores, down, distance, yards to goal, spot across, seeds, program, origin, family, mastery-and-familiarity context, call, extra layers, both units of 11 (each man with ratings, body and his record), outcome, yards, EPA, carrier, ticks, inputs, check, kicker, kick and return yards, target, time to throw, who pressured, who hit, air yards, separation, covered by, pass defended by, forced fumble by, yards before contact, contact, missed by, tackled by, moves. Plus tables of moves and inputs. **Read by:** film room, reels, insight pages, replays, the writer, the NFL Data view. **Not by any learner.**

**Per game** (`GameResult`, `match.ts:119`): score, box, run/pass calls, film, injuries, snaps per man, `learned`, kicking lines, sky.

**Per season** (`LeagueSeason`, `src/league/season.ts:196`): the summed film, `learned`, weekly charts and depth changes, records, speed and learning stamps.

**Kept between seasons** (`LeagueWorld`, `src/league/world.ts:82-137`): `adapt` (staffs, lore, opponent mixes, EP, WP, rules key), `adaptNew` (the same plus matrix table, matrix film, trial), `tendencies`, `usage`, `traits`, `physicsTraits`, `ep` start, `coaching`, `coaches`, `taught`, `adjusted`, `history`. History keeps full film for 3 seasons (`src/league/film.ts:14`), then a slim line per play. `Tape.own`, `wp`, `sides`, `landings`, `faced`, `epBy` are dropped from history (RUN for `own`; READ for the rest from the type's notes).

**Missing for what the learners try to do**
- The formation, as its own field, on the film the defense learns from.
- Who was on the field, on any film a play or call learns from.
- Field position, score and clock on play and call film.
- Where the ball went (across and deep) and where a run hit, per snap. Landing film exists, by defense and by square, only when switched on.
- What the defense *showed* against what it *called*.
- For player records: the opponent, the situation, and whether the decision mattered to the result.
- Spread. Beliefs hold a count and a sum, no sum of squares, so nothing on the staff side can ask "is this gap real?" (the matrix and usage do keep it).

**How much there is (RUN, one 32-team Classic season, seed 11):** 33,165 film snaps; 121 a game over three test games; 15 plays, the top one 11,808 snaps; 33 calls; 466 call×play cells (median 20, 38 with 200+); 98 play-in-situation cells (median 91); 209 call-in-situation cells (median 35). A team has about 1,040 snaps on each side of the ball.

## 10. Errors in docs/learning_map.md

| # | The map says | What is true | Where |
|---|---|---|---|
| 1 | Familiarity "sees how many times it has met the exact play" (section 5) | On Classic it is the whole league's snaps of the play divided by the number of teams, plus 40 for a starting play. A defense that never met it knows it equally. Only New counts its own meetings. | `adapt/staff.ts:440-444` |
| 2 | Classic: "His own count double" (Whose film counts) | Only for a play's overall belief. Situation beliefs and all defensive film are the league's, identical for every staff (RUN: 78/78 and 283/283 identical). | `adapt/learn.ts:307-312`, `:288-293` |
| 3 | "Either way, old film counts half each year, or 15% after a rule change" | True for staff beliefs only. Expected-points film under other rules is dropped outright; the matrix keeps 0.8; usage keeps 0.6 (per man 0.8); rule practice 0.8; your live film 0.6; players' own records never fade. | `adapt/learn.ts:566-567`; `matrix/config.ts:95`; `usage/config.ts:354`, `:358`, `:378`; `livefilm.ts:29`; `world.ts:745` |
| 4 | "Styles differ by coach: how far he trusts film, how much he explores, his run lean" | A coach is born with run lean, trust, curiosity, copycat and a scheme. `explore` is absent (= 1 for everyone) unless a sandbox dial or a carried coach sets it. | `adapt/learn.ts:198-208`, `adapt/staff.ts:74-81` |
| 5 | The lean is "odds × e^(trust × 10 × how much worse)" with a floor of "about 8%" | Also capped: the exponent never goes below −6 (−12 on New's defenses), and options the rule never picks share 4% of the prior. | `adapt/choose.ts:43`, `:65` |
| 6 | The better back "is the one place a rating touches a call" | Copying a deep pass also reads receiver speed (a roster decision, but it decides what can be called). | `adapt/learn.ts:496` |
| 7 | Copies "if the play has enough film and beats his middle play … by 0.05" | Also a dice roll against the coach's copycat, a legality check, and on New a lower proof (6 snaps) while he sees only his own games. | `adapt/learn.ts:624`, `:618`; `learning/film.ts:46`, `:229` |
| 8 | Section 2: hot routes and motion are the peek | True, and the list is longer: see section 6, items 1, 2, 4 to 13. The map's "Blind to: Nothing" rows name two of them. | section 6 |
| 9 | Section 13 "Covers: … and more"; learns "from his own record" | The credit is the whole snap's EPA for every decision on it; and records never fade. One listed decision (pick or swat) is off. | `match.ts:1671-1674`; `world.ts:745`; `engine/src/config/next/du.ts:176` |
| 10 | "One chooser makes the calls" (one-minute version, 5) | Not the end of a half, timeouts, tempo, hot routes, motion, the carrier swap, kneel and spike, or the kicks themselves. Players use a second, separate formula. | section 5; `engine/src/sim/learning.ts` |
| 11 | "Not on this page yet": trades are "written rules on top of player value" | And player value itself starts from the true rating plus a fixed seeded error that never learns. | `src/franchise/trade/models.ts:82-93` |
| 12 | "If one model replaced this: what the play log holds for each snap" | Correct about the columns. Missing: the log is optional (written only when a host asks) and nothing that learns reads it today. | `src/league/runner.ts:82`; section 7 |

**Checked and correct** (READ unless marked): the six situation boxes; 60 and 20 snap pulls; New's ×3 and 200; the package map; section 4's formation blindness (I did not rerun its 68.9% test); the 15 starting plays share one formation (`adapt/program.ts:143`); the scheme's 35% and its blind spots; Classic's 32-snap test and 0.1 bar; New's 160 fresh snaps and "up to half" from the matrix; drop past 20; the 12-men and 2.5 bars; the carrier weight counting twice on Classic; the Coaches slider's three stops; all ten "Not on this page yet" rows exist where it says, and the two "off" rows are off.

## 11. What I didn't cover or am not sure of

**Not opened at all**
- `src/client/**` (screens). `reddit/`, `platform/`, `worker/`, `tools/`, `demo/`.
- `src/league/gauntlet`, `challenge`, `lab`, `sandbox`, `writer`, `insight`, `warehouse`, `store`, `filmroom`, `nfldata`, `myseason` (except one file note), `longrun` (except `run.ts`).
- Most of `engine/src/sim` and `engine/src/policies`: I searched them for peeking and read file notes, not the logic. The in-play peeking list (section 6, items 2 and 9) is therefore probably short.
- `src/franchise` beyond the trade model, draft board notes, scouting notes and fit notes.
- The PRs the map names (#902, #914, #940, #941) and any other branch. The other reviewer's work: not looked for.

**Opened in part (PARTIAL above)**
- `usage/learn.ts` and `usage/model.ts` arithmetic; `mind/*`; `trait_practice.ts`; `adjusted/*`; `defense_*`; `learning/matrix/pool.ts`, `run.ts`; `learning/trial*.ts`, `change.ts`; `adapt/wp.ts` past its settings; `adapt/late.ts` past its notes; `match.ts` outside the calling section (lines 1156-1760 read closely, the rest searched).
- How the game screen's played games differ from simmed ones beyond the file notes.

**Not sure of**
- Whether New's own-film cells are too thin at slider 1 (4.5). GUESS; needs a run.
- Whether player learning does anything beyond noise. The repo's own numbers don't settle it.
- My RUNs are one seed each. The practice-noise test used one team's two best plays. Treat sizes as rough.
- Snaps per season: 33,165 is film snaps (plays the caller chose); kneels, spikes and clock-forced plays are left off film by design.

**Readings I took without asking**
- "Learning" includes one-time fitting from the league's own results (EP, WP) and records that change later asks (your word).
- "Modes: simmed, watched, played" was covered from `match.ts`'s override rules and file notes, not by playing a game.
- The draft PR follows CLAUDE.md's format; it is not merged, per the brief.

## 12. The ten findings that matter most for a redesign

1. **Three learners that never meet** (staff: plays and calls; players: habits; front office: men). The design goal J has stated, "what is this play worth against this call with these men", is exactly the question no current table can hold. Every other gap follows from this.
2. **The one table already exists and nothing learns from it.** The play log has a row a snap with 22 men, the play, the call and the result. Learners read season totals instead. A redesign can start from the log without new recording, apart from formation, throw location and run gap.
3. **Peeking is wider than the two known cases.** Reaction speed by called play, run-or-pass told to defenders, exact-label film for all, counterfactual same-seed replays, true odds inside players' heads, true ratings in front offices. A rule for what anyone may see has to be decided before any model is trained, or the model will learn to use the leaks.
4. **On Classic all defenses share one brain.** Identical film (RUN). Differences between defenses come from a seeded scheme and a trust number. The Coaches slider on New fixes this and divides the data by 15 or more.
5. **Data is thinnest exactly where decisions are cut finest.** Half the call×play cells have ≤20 snaps; fourth-down cells a median of 12; scrambles 14 a year. One play takes 36% of all snaps. Any new learner needs pooling by what a play *is*, not by its name, or it starves the same way.
6. **Classic's playbook evolution is mostly luck** (RUN: ~30% false keeps; 16 to 24% of ideas kept), and the lucky score is then stored as film. New's honest practice is the sound version; a simmed year on New took about twice as long in the tiny league.
7. **Most of the decision is written before film speaks,** and the chooser saturates: past a 0.3 EPA gap it is at the floor. Run/pass odds, coordinator odds, clock, tempo, hot routes, quarterback reads, kicks and the whole front-office base value are rules or dice.
8. **The same question is learned several times over:** six readings of body worth, seven of what-beats-what, four counters of familiarity, two full memories on New. This is the "can't hold it in my head" problem in concrete form, and a list of what one model would retire.
9. **Player learning credits the whole snap to every habit, never fades, and is missing from the long-run sim.** Its measured effect is inside the noise of its own test. The quarterback's choice of receiver, the biggest in-play decision, does not learn at all.
10. **No staff belief carries its own uncertainty.** Count and sum only. The chooser cannot tell 20 lucky snaps from 2,000 solid ones except through fixed pulls. The usage model and the matrix already keep spread and use standard-error bars; the staff side does not.

## 13. Ideas (opinion, one page at most)

These are opinions, not findings.

- **Decide the sight rules first.** Write down, per role, what may be seen: alignment and personnel before the snap; what happened after it; never the other side's call for this snap. Then make familiarity, hot routes and defender reads go through that gate. The sight slider J described fits here as one setting over the same gate.
- **Start the tiny matrix from the play log, not from a new recorder.** Slants and dive against quarters and goal line can be cut straight out of existing rows, with the 22 men attached. Add three columns when needed: formation, throw spot, run gap.
- **Pool by facts, not ids.** The matrix's 13-part additive estimate and the pattern finder are already a small, understood version of "one model on one table", with spread and a confirm-on-fresh-snaps step. It is closer to the target than the chooser is. A forest can be compared against it on held-out rows, as was done once; keep whichever J can explain.
- **Carry uncertainty everywhere.** Add a sum of squares to beliefs, or replace beliefs with model predictions plus an error. Let the lean depend on gap ÷ error, not gap alone.
- **One body-worth reading.** Keep the measured one (paired replays) as the check and one learned one; retire carrier prefs first, since it double counts today.
- **Fix the cheap things before the rebuild:** pass player records into the long-run sim so verdicts cover them; stop storing practice scores as film on Classic, or shorten their weight; let simmed playoff games count as film.
- **Keep a written-rules list on purpose.** The end of a half and kicks are fine as rules. Say so in one place, so "does it learn?" has a one-line answer per decision.
- **Budget data before features.** At about 1,040 snaps a team a side, own-film learning supports perhaps 20 to 50 well-estimated quantities a team a year. Anything finer must borrow from the league or from practice, and practice is a peek unless both sides get the same right.
