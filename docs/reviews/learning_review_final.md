# Learning review: final

The third review. Two reviewers, Opus (PR #945) and Fable (PR #944), each studied how learning works in Breaking Football. This report checks both against the code and fills the holes they shared. It describes what is built. It does not say what to build.

## 0. Stamp

| | |
|---|---|
| Model | Claude Opus 5.6 (`claude-opus-5-6`), third reviewer |
| Date | January 1, 2027 |
| Code read | `5c3868ad39d6829196b4389105fd741e9a70759a` |
| Third source | Your "What changed today" page, last updated 1:00 PM ET, three hours before this commit. Used for leads, then checked against the code or repo notes |
| Reports read, in full | Opus `ff047a2dcf80a7aa8f6de166f71d30c7254b7a7f`, Fable `5bfa048b2ca9a191e8672fdca711e76b051e16ec` |
| Runs | 13 league-seasons. Classic, 8 teams: seed 1 (1 season), 2 (3), 3 (3), 4 (1). Classic, 32 teams: seed 101 (2). New, 8 teams: seed 2 (3). Plus 192 retested play ideas and small probes. Fifteen-minute quarters |
| Paired games | 1,200 pairs, 2,400 games. Player habits on and off: 900 pairs in three Classic leagues. Offense film on and off: 150. Defense film on and off: 150, same league |
| How much is what (my estimate, by claim) | RUN about 20%, READ about 55%, REPORTED about 20%, GUESS about 5% |

**One caution.** I am the same model as one of the two reviewers. That is a reason to trust the code lines and the runs here, not my agreement with that report.

**Labels.** RUN: I ran it. READ: I read the whole path. REPORTED: from a report or the repo's own notes, not checked by me; I say which. GUESS: a guess. A label covers the sentences before it in the same paragraph or row. "±" is one standard error. Under about two of them, a result could be luck.

**Words.**
- **EPA**: how many expected points one snap added or cost.
- **Film**: running totals of snaps and EPA under some heading, such as "slants" or "quarters against slants". It is never video.
- **Cell**: one such heading.
- **Staff**: one team's computer coaches.
- **Call**: a coverage plus 0, 1 or 2 extra rushers. There are 33.
- **Situation**: one of six boxes: early or late down, by short, medium or long to go.
- **Chooser**: the formula that turns averages into odds. It starts from a written rule's odds, leans toward what has paid, and leaves 8% of calls to the rule.
- **Trust**: how hard a coach leans on film, drawn at birth from 0.5 to 2.
- **Classic** and **New**: the two learning systems. Every league is Classic unless you switch it.
- **Play log**: one row for every snap, with all 22 men.

**Paths.** `adapt/`, `learning/`, `usage/` and `mind/` are folders in `src/league/`. Bare `match.ts`, `season.ts`, `world.ts` and `offseason.ts` are in `src/league/`. `engine/` is `engine/src/`.

---

## 1. The whole system on one page

**Every snap gets one score, and four groups learn from it separately.**

1. **Staffs** learn which plays and calls work. They never see who was on the field.
2. **Front offices** learn what men are worth, by comparing a team with and without each man. They never see the play.
3. **Players** learn which of their own habits work, such as wrap or big hit. They never see who they did it against.
4. **The opponent on your screen** learns your habits today and forgets them at the whistle.

None of the four passes what it learned to another. (READ)

**How much of a call is learned?** About half.
- A Classic league opens its first season with no film, so every call is the written rule.
- By the end of that season film has moved 42–49% of an offense's odds and 35–47% of a defense's. It then stays there. It does not build year on year.
- On New, defenses move about 60%.
- One play goes from 10% of a team's calls to about a third. (RUN)

**What is known to work.**
- Staff film is worth about 10 points a game to the team that has it (REPORTED, Opus: 9.5 ± 1.2 on Classic, 10.3 ± 1.1 on New).
- **Nearly all of that is the offense.** Taking away only the offense's film cost 8.8 ± 0.9 points a game. Taking away only the defense's call film cost 0.2 ± 0.8, which is no effect I could measure. (RUN, one 8-team Classic league, 150 pairs each)
- New's trial games before a first season, and its stricter test of new plays (REPORTED, repo).

**What is shakier than it looks.**
- **Classic's new plays are mostly luck.** I retested 39 plays that Classic's test kept. The test said they gained 0.27 EPA a snap. They really gained nothing (−0.01). Twenty of the 39 were no better than the play they had to beat. (RUN)
- **A man's own on/off number moves him a lot, and repeats weakly.** It shifts a rotating lineman or receiver by a median of 8 rating points, up to 15. The same man's number correlates only 0.20–0.24 from one season to the next. (RUN)
- **Player habits:** they do help, by about 1.3 ± 0.3 points a game. Opus's smaller test missed it. (RUN, 900 pairs, three leagues)

**What surprised me most.** A game you open on the game screen teaches the league much less than the same game simmed, even if you only watch it. Player habits, player value, fourth downs and expected points all lose that game, for both teams. (RUN)

---

## 2. One picture

Solid arrows are used today. Dotted arrows lead somewhere that no decision reads.

```mermaid
flowchart TD
  S[A simmed league snap] --> E[EPA score]
  E --> A1[(Season film: plays, calls, situations)]
  E --> A2[(Decision film: 4th down, try, package, flip, lateral)]
  E --> A3[(On/off film of every man)]
  E --> A4[(Player habit records)]
  E --> A5[(Carries by weight)]
  S --> A6[(Carrier wins beyond the odds)]
  S --> A7[(Play log, one row a snap)]
  S --> A8[(Next score, and who won)]

  A1 --> B1[Play call]
  A1 --> B2[Coverage and rush]
  A1 --> B3[Check at the line]
  A1 --> B4[Scheme, playbook]
  A1 --> B5[Reaction speed]
  A2 --> B6[4th down, try, package, flip]
  A3 --> B7[Depth, rotation, draft, signing, trades]
  A5 --> B7
  A4 --> B8[Habits during a play]
  A6 --> B9[Juke, truck, spin]
  A8 --> E
  A8 --> B6

  P[Game you play or watch] --> A1
  P --> A7
  A7 -->|only your own games| Y[Your coach's film]
  Y --> B1
  A7 -.-> N1[Pages and replays]
  A2 -.->|result of checks| N2[Nobody]
  A4 -.->|carrier moves by EPA| N2
  S -.->|weather film| N2

  T[The real play called] ==>|told, not read| B5
  U[The real coverage] ==>|told, not read| H[Hot routes, motion]
```

Where it lives: season film is in `LeagueSeason.tape`. Between seasons, staff beliefs are in `LeagueWorld.adapt` (New's are in `adaptNew`), habits in `tendencies`, and on/off film in `usage` (`world.ts:82-137`). (READ)

---

## 3. The life of one snap

**A slant from an empty set, against quarters with no extra rusher.** Second and 6 at midfield, a simmed league game.

One fact first. All 15 starting plays use the same men: three receivers, a tight end and a back. Empty exists only if you draw it or a summer invents it. After three seasons, the one league I checked had three groupings, none of them empty. (RUN)

**1. Before the call**
- **Who decides:** nobody. The clock rules, a written set, pick tempo and timeouts.
- **Recorded:** nothing.
- (READ, `match.ts:1205-1222`)

**2. The offense calls the slant**
- **Who:** the offense staff, through the chooser.
- **Sees:** the slant's average overall and in "early, medium", how polished it is, and what this defense has called today.
- **Blind to:** its own quarterback, the corner across from him, score, field position. The set is empty, but nothing tells the chooser that empty matters.
- **Wrongly told:** nothing. On Classic it does know how the slant did in every league game, including those it never saw.
- (READ, `adapt/staff.ts:209-245`, `match.ts:1305`)

**3. It may flip the play**
- **Who:** the offense staff. Starts at 50/50, then learns by run or pass and by wide or short side.
- **Blind to:** the defense.
- (READ, `adapt/flip.ts:72`)

**4. The defense picks its men**
- **Sees:** how many wide receivers, and the distance. Five or four receivers start at dime, three at nickel.
- **Blind to:** that there is no back.
- (READ, `adapt/staff.ts:322-331`)

**5. The defense calls quarters**
- **Sees:** everything this offense tends to run, each call's average against each of those plays, and each call in this situation.
- **Blind to:** the empty set. I gave one defense three different groupings, 300 draws each, and it made exactly the same calls against all three. (RUN)
- Quarters against this slant is one cell. In a 32-team season the middle cell holds 18 snaps for the whole league. On New a team's own copy holds about 2. (RUN)

**6. The offense may check out of it**
- **Sees:** men in the box and men deep. It uses the same film to guess the call.
- Quarters looks like most other calls, so it usually stays.
- **Recorded:** the result, under `check@…`. **Nobody ever reads it.**
- (READ, `adapt/line.ts:65-118`, `match.ts:1398-1436`, `:1659`)

**7. Hot routes and motion**
- **Who:** a fixed dice roll.
- **Wrongly told:** the real coverage and rush count. Here there is no blitz and no man coverage, so nothing happens. It "knew" not to.
- When one does happen, its result is filed under the play as called. The slant would get the credit or blame.
- (READ, `adapt/audible.ts:93-115`, `match.ts:1490`, `:1637`)

**8. The snap: how fast defenders react**
- **Wrongly told:** that this is exactly this slant. If they know it well they react up to 35% faster. If it is new, up to 35% slower.
- On Classic, all eight defenses in my league knew a given play equally well (0.86 or 0.87), however often each had faced it. (RUN)
- (READ, `match.ts:1382`, `adapt/staff.ts:403-462`)

**9. The play**
- **The line** is told who is really rushing, except late blitzers. (READ, `engine/sim/trenches.ts:71-137`, `engine/sim/next/ol_pickup.ts`)
- **The quarterback** sees every defender's true position and rating and works out real catch odds. He is not learning. The receivers he passes up are not written down. (READ, `engine/policies/heuristicQb.ts:113-137`)
- **Zone defenders** are told it is a pass, so nobody in zone plays the run first. They see the ball and men 400 ms late. (READ, `engine/policies/coverageDefense.ts:613`)
- **Men use their habits:** the receiver's release, the rushers' first moves, bullet or touch, ball or man at the catch, and the tackler's style. Each leans on his own record plus his position's average.

**10. The whistle: what is written down**
- The snap's EPA, added to: this slant; this slant in this situation; quarters against this slant; quarters in this situation; the package; the flip; the lateral setting; the carrier's weight; every man's on/off line.
- The same EPA is added to **every habit used on the snap**. A tackler's wrap is charged for the catch that came first. (READ, `match.ts:1634-1676`)
- The next score, and who wins, are added later.
- The play log gets a full row if the host asked for one. It has no column for "empty", for the look shown, or for the passed-up receivers.

**11. Later in the game**
- Both staffs count that a slant was called and that quarters was called. Neither counts how it went. (READ, `adapt/ingame.ts:78-175`)

**12. Next week**
- Classic: all 32 staffs add this snap in full.
- New, slider at 1.0: only these two teams add it.
- Both teams' men carry their updated habits into the next game.
- From week 3, the staff may change one starter.

**13. Next season**
- Half of it is left: 50% in staff film, 60% in men's on/off film, 80% in the rows behind body and rating values.
- 100% is left in players' habits. Those never fade.
- It helps decide whether the slant is kept, copied or dropped, and nudges quarters in the scheme.
- (READ, `adapt/learn.ts:135`, `usage/config.ts:352-357`, `world.ts:745`)

**If it was a playoff game:** only the players' habits survive. Staffs and front offices never see it.
**If you played or watched it on screen:** the staffs' play and call film survives. The players' habits and on/off film do not.

---

## 4. Master table

Twelve columns don't fit on a phone, so the table is cut into three, with the same row numbers. Rows 1–40 are running somewhere. Rows 41–44 are off.

### 4a. Who learns, and what it decides

| # | Name | Who learns | Decides | Classic | New |
|---|---|---|---|---|---|
| 1 | Expected points | League | What a spot is worth, so every EPA. Also the computer passer's and carrier's values | On | On |
| 2 | Win chance | League | Fourth down only | On | On |
| 3 | Play call | Offense staff | The play; run or pass falls out | On | On |
| 4 | Today's calls | Both staffs | Tilts 3 and 9 | On | On |
| 5 | Check at the line | Offense staff | Keep or change the play | On | On |
| 6 | Flip | Offense staff | Mirror the play | On | On |
| 7 | Side lean | Defense staff | Side of a run blitz | On | On |
| 8 | Package | Defense staff | Base, nickel, dime | On | On |
| 9 | Coverage and rush | Defense staff | One of 33 calls | On | On, leans 3× |
| 10 | Reaction speed | Defense staff | How fast men react | League's count | Own count |
| 11 | Scheme | Defense staff | Starting odds of coverages | On | On |
| 12 | Opponent's mix | Defense staff | What 9 prepares for | On | On |
| 13 | Fourth down | Offense staff | Go, kick, punt | On | On |
| 14 | Extra points | Offense staff | Kick or two | On | On |
| 15 | Lateral setting | Offense staff | Off, rare, often | On | On |
| 16 | Play polish | Offense | How cleanly a pass is run | On | On |
| 17 | New plays, old test | Offense staff | Which ideas to keep | On | Off |
| 18 | New plays, strict test | Offense staff | The same | Off | On |
| 19 | Copy and drop | Offense staff | The rest of the book | On | On |
| 20 | Matrix | League | Where 9 starts; some ideas for 18 | Off | On |
| 21 | Trial games | Every staff | Film before a new or changed league | Off | On |
| 22 | In-play habits | Each player | About 10 small choices | On | On |
| 23 | Carrier moves | Each player | Juke, spin, truck… | On | On |
| 24 | Position lesson | Players, from league | Where 22 and 23 start | On | On, slider |
| 25 | New position | Moved men | How well he fits there | On | On |
| 26 | Teaching | Young men | Extra growth | On | On |
| 27 | A man's own film | Front office | Up to ±15 rating points | On | On |
| 28 | Body and rating fit | Front office | Points by weight, height, rating | On | On |
| 29 | Position worth | Front office | What a position is worth | On | On |
| 30 | Rotation | Staff | How much a starter rests | On | On |
| 31 | Depth chart | Staff | Who starts, and where | On | On |
| 32 | Carrier weight taste | Staff | Draft and signing value | On | Off once 27–28 have film |
| 33 | Rule practice | League | What a house rule rewards | On | On |
| 34 | Rules lab | League | A new league's first tastes | For good | First season |
| 35 | Coaching careers | League | Who coaches, and his leanings | On | On |
| 36 | Promises | Players | Whether they re-sign | On | On |
| 37 | Your coach's film | Your staff | Your calls in sims; suggestions | On | On |
| 38 | They watched you | Other defenses | Reaction speed to your plays | On | On |
| 39 | Screen opponent | That opponent | Its calls against you today | On | On |
| 40 | Scouting | You | What you know of a prospect | On | On |
| 41 | Defenses that evolve | Defense staff | New defenses | Off | Off |
| 42 | Personnel, borrow, fade | Defense staff | Better 8, 9 and 12 | – | Off |
| 43 | Offense leans 3×, reads matrix | Offense staff | Sharper 3 | – | Off |
| 44 | Pick or swat | Each defender | The ball in the air | Off | Off |

### 4b. What it sees

| # | Sees | Blind to | Wrongly told |
|---|---|---|---|
| 1 | Down, distance, field, next score | Teams, score, clock | – |
| 2 | Margin, time, 1 | Team strength | – |
| 3 | Play average, overall and by situation; polish | Men, formation, field, score, clock | – |
| 4 | Calls made today | Whether they worked | The exact call, after the snap |
| 5 | Box count, deep count | Its own past checks | How each call lines up |
| 6 | Run/pass, field side | The defense | – |
| 7 | Opponent's flips | The set | The play's kind and drawn side |
| 8 | Receiver count, distance | Backs, tight ends, its own coverage | – |
| 9 | Opponent's mix; call against play; situation | **Formation**, men, field, score | Handed the whole play, reads only receivers |
| 10 | Snaps studied of this play | Look-alike plays | **The real play** |
| 11 | Coverages against what it faced | Rush count, set, its men | – |
| 12 | Exact counts, last season plus this | – | Exact names |
| 13 | Score, clock, spot, distance | **Its kicker and punter**, its men | – |
| 14 | Score, late or not | Men | – |
| 15 | Late and behind, or not | The carrier | – |
| 16 | How often it ran the play | Who ran it, results | – |
| 17 | 32 snaps against his own defenders | Real opponents | Stock calls |
| 18 | Calls it met, about 160 fresh snaps | Its weak spots | Same-luck replays |
| 19 | Play average; backs, tight ends, speed | The rest of his men | – |
| 20 | Practice of plays against calls | Real games | Same-luck replays |
| 21 | Whole trial games | Carriers, bodies | Same-luck replays |
| 22 | His tries and the whole snap's EPA | Opponent, situation, his part in it | – |
| 23 | Wins beyond the odds | Who he beat | True odds and ratings |
| 24 | Everyone at his position | Who they are | Everyone's results, weekly |
| 25 | Snaps there | How he did | – |
| 26 | Teacher's leadership | Whether pupils improved | True leadership |
| 27 | Team EPA with and without him | Play, call, opponent, who else was off | True ratings |
| 28 | What 27 leaves over | The same | True ratings |
| 29 | Swings and touches by position | Men who never rest | – |
| 30 | Starter on against resting | Tiredness | – |
| 31 | Ratings, 27, 28 | Plays the team runs | True ratings |
| 32 | EPA a carry by weight | Play, blocking | – |
| 33 | Paired replays | Downs, clock, field changes | Same-luck replays |
| 34 | Stored results | This league | – |
| 35 | Three seasons of results | Why | – |
| 36 | Kept or broken | Football | – |
| 37 | Your snaps | Your men | – |
| 38 | Plays you ran | Results | The real play |
| 39 | Your finished snaps today | Last week | – |
| 40 | Public stats, testing, ten interviews a year | The truth | – |

### 4c. Does it learn, on how much, and does it help?

"Per team" is a season with the ball in a 32-team league unless it says otherwise. An 8-team, 14-game season gives a team about 20% less.

| # | Written or learned | Data per team per season | Proven to help? | File | Label |
|---|---|---|---|---|---|
| 1 | Learned on a written table | 1,057 snaps, pooled by the league | Not tested alone | `adapt/epa.ts:33-93`, `adapt/ep_table.ts` | READ |
| 2 | Two numbers fitted | 17 games, pooled | Not tested | `adapt/wp.ts:60-157` | REPORTED, both |
| 3 | About half and half | 1,057 calls; 45 on its middle play | **+8.8 ± 0.9 points a game** | `adapt/staff.ts:209-245` | RUN |
| 4 | Counting | About 62 a game | No effect found (repo) | `adapt/ingame.ts:57-175` | READ |
| 5 | Learned film, written look | About 1,000 looks | Three repo tests: 5.10 v 5.01, 5.09 v 6.48, 6.83 v 5.40 yards. Not settled | `adapt/line.ts:65-118` | READ |
| 6 | Learned from 50/50 | 1,000 | Not tested | `adapt/flip.ts:72` | READ |
| 7 | Learned | Opponent's games | Not tested | `adapt/side.ts:54-64` | READ |
| 8 | Written map, learned tilt | 1,103 | No difference (repo) | `adapt/staff.ts:322-331` | READ |
| 9 | 35–47% learned; about 60% on New | 1,103 faced; middle call-against-play cell 18 league-wide | **+0.2 ± 0.8 on Classic: none shown.** Leaning 3× on New: +1.6 ± 0.5 (repo) | `adapt/staff.ts:322-394`, `learning/weigh.ts:26` | RUN |
| 10 | Written curve on a count | See section 3, step 8 | New to them is worth about 2 yards on a pass (repo) | `adapt/staff.ts:403-462` | RUN |
| 11 | Learned, one step a year | 1 step | Not tested | `adapt/scheme.ts:81-166` | READ |
| 12 | Counting | 1,057 | Part of 9 | `adapt/learn.ts:422-440` | READ |
| 13 | Model mostly | 126 tries; middle cell 11 league-wide | Not tested | `adapt/decisions.ts:100-237` | READ |
| 14 | Rule mostly | 44 | Not tested | `adapt/decisions.ts:292` | READ |
| 15 | Rule, 4% off it | 1,103, nearly all "off" | Not tested | `adapt/decisions.ts:311` | READ |
| 16 | Written | 1 step | Not tested | `adapt/learn.ts:134-153`, `:603` | READ |
| 17 | Learned, by luck | 2–3 ideas | Kept plays no better than the old one: 20 of 39 | `adapt/learn.ts:456-672` | RUN |
| 18 | Learned | 2–3 ideas, 3–5% kept | Keeps 4% of the no-better ones (repo) | `learning/practice.ts:61-144` | READ |
| 19 | Learned plus a dice roll | At most 2 copies | Not tested | `adapt/learn.ts:491-498`, `:612-684` | READ |
| 20 | Learned in practice | Up to 3,000 practice snaps a league | −0.5 ± 0.5 points (repo) | `learning/matrix.ts:181`, `learning/matrix/config.ts:94-98` | READ |
| 21 | Film from trials | At least 2 games | +2.9 ± 0.5 new league, +6.6 ± 1.5 rule change (repo) | `learning/trial.ts:31-86` | READ |
| 22 | Learned | See section 9 | **+1.3 ± 0.3 points,** rows 22–24 together | `engine/config/learning.ts`, `engine/sim/learning.ts` | RUN |
| 23 | Learned in name, mostly | 388 tries; middle man 14, against 250 of doubt | Inside 22's test | `engine/sim/aiMoves.ts:184-218` | READ |
| 24 | Learned | All players pooled | Inside 22's test | `src/league/shared_film.ts:42-112` | READ |
| 25 | A snap count | His snaps | Not tested | `src/league/moved_snaps.ts:26-56` | READ |
| 26 | Written | Yearly | Not tested | `mind/mentor.ts:55-120` | READ |
| 27 | Learned | 200 or more snaps a man | Not tested; repeats 0.20–0.24 a year | `usage/model.ts:220`, `usage/config.ts:355` | RUN |
| 28 | Learned, high bar | 40–75 men a position, league-wide | Not tested; almost nothing clears the bar | `usage/learn.ts:213-338`, `usage/config.ts:358-366` | RUN |
| 29 | Learned on a written weight | One number | Not tested | `usage/model.ts:142` | RUN |
| 30 | Learned | Starter's rest snaps | Not tested | `usage/model.ts:128` | REPORTED, both |
| 31 | Learned plus margins | Weekly from week 3 | Not tested | `usage/depth.ts:51`, `usage/inseason.ts:115-212` | READ |
| 32 | Learned | 800 or so carries and catches | Not tested | `adapt/prefs.ts:27-67`, `world.ts:349-354` | READ |
| 33 | Learned in pairs | 1,000 pairs, twice | Only with house rules or new physics | `src/league/trait_practice.ts:178-307` | READ |
| 34 | Stored | None | Not tested | `learning/change.ts:70` | READ |
| 35 | Marks out of ranks | 1 mark a year | Not tested | `mind/coaching.ts:129-218` | READ |
| 36 | A three-year memory | A few men | Not tested | `mind/word.ts`, `mind/stay.ts:109-151` | READ |
| 37 | Learned | Your games | Not tested | `src/league/livefilm.ts:65-142` | READ |
| 38 | Counting | Your games | Not tested | `adapt/staff.ts:423-437`, `adapt/learn.ts:412` | READ |
| 39 | Habits learned, answers written | One game | Not tested | `engine/sim/next/ad_learn.ts:75-206`, `engine/sim/next/ao_caller.ts` | READ |
| 40 | Learned | Draft room only; interviews tell of character, and can be wrong | – | `src/franchise/draft/known.ts:1-22`, `src/franchise/mind/interviews.ts:25` | READ |
| 41 | – | – | Tested: no help (repo) | `adapt/defense_evo.ts` | REPORTED, both |
| 42 | – | – | −0.43 ± 0.27, −0.33 ± 0.25 points allowed for borrow and fade; personnel +0.08 ± 0.32 (repo) | `learning/borrow.ts`, `fade.ts`, `personnel.ts` | READ |
| 43 | – | – | Lean: +1.8 ± 0.5 points (repo) | `learning/weigh.ts:26` | READ |
| 44 | – | – | Its record is never read, even switched on | `engine/sim/next/du_ai.ts` | READ |

---

## 5. Decisions that don't learn at all, and what decides them

READ unless marked. "Dice" means a fixed or random chance.

**Calling**

| Decision | What decides it | Where |
|---|---|---|
| Starting run or pass odds, and starting coverage odds | A written table by distance, tilted by a coach's birth traits | `adapt/staff.ts:209-212`, `:284-303` |
| Hot route | Dice: 10% against a blitz. Always a slant for the deepest route | `adapt/audible.ts:45` |
| Motion | Dice: 4% against man looks | `adapt/audible.ts:46` |
| Giving the run to the better back | Dice: 50% when he is 3 points better | `adapt/audible.ts:47` |
| Two-minute drill, kneel, spike, late kick | Written clock rules, multiplied onto the learned odds | `adapt/late.ts:67-175`, `match.ts:1320-1325` |
| Timeouts and tempo | Written | `match.ts:1205-1222` |
| Which formation or men to send | Comes with the play. Nobody chooses it | `adapt/staff.ts:245` |
| Which new play to try | Random edit or cross of the better half of his book | `adapt/mutate.ts:60-152` |
| A coach's traits | Random at birth. Change only when a former player joins the staff | `adapt/learn.ts:198-208` |
| Answering a check | Nothing | `match.ts:1398-1436` |

**On the field**

| Decision | What decides it | Where |
|---|---|---|
| **Which receiver to throw to** | True positions, ratings and catch odds, priced in points | `engine/policies/heuristicQb.ts:113-260` |
| Who blocks whom | The real rushers, nearest free man or written slides | `engine/sim/trenches.ts:71-137` |
| Who fills which gap | Each man's gap is set at the snap. Linebackers and safeties follow on a timer | `engine/sim/next/rf_fits.ts:80-112`, `:172-215` |
| Spying a fast quarterback | Dice, tilted by his true speed | `engine/sim/next/mq_spy.ts:28-56` |
| Zone drops, press, rubs | Written | `engine/policies/coverageDefense.ts` |
| Kicks, kickoffs, returns | Written, or dice | `match.ts:1803-1817` (REPORTED, both) |
| A lateral | Dial at 0, plus the small share row 15 allows | `engine/config/yac.ts:160` |

**Building a team**

| Decision | What decides it | Where |
|---|---|---|
| Base value in a draft or trade | True rating plus a misread fixed for that team and that man. It never shrinks | `src/franchise/trade/models.ts:82-93`, `src/franchise/draft/board.ts:46` |
| Draft needs and role | Written multipliers | `src/franchise/draft/board.ts`, `src/franchise/trade/value.ts` |
| Free agents | **True rating, no misread,** plus learned points | `offseason.ts:319` |
| Practice squad | **True potential** | `offseason.ts:419` |
| Saying yes to a trade | Written rules | `src/franchise/trade/evaluate.ts` |
| A team's "style" in trades | **Two answers.** When you trade with a team, it is read from what the team really calls. When computer teams trade with each other, it is a random draw | `src/league/trade_rules.ts:47-49`; `src/franchise/trade/models.ts:69-72`, `world.ts:456` |
| Contract price and length | Percentile, age, and a random length | `src/franchise/contracts/contracts.ts:93-124` |
| Growth and decline | Random by age, potential, work ethic, teacher. Playing time doesn't matter | `src/league/develop.ts:31-68` |
| Retirement, injuries | Dice by age, rating and contact | `offseason.ts:76-90`, `src/league/injury.ts` |

**Partly learned, mostly written:** fourth down, extra points, and what the screen opponent does once it has spotted a habit.

---

## 6. Who is told what they shouldn't know

Ranked by effect on results. Only the first has a measured size, so the order below it is my judgment (GUESS). What is told is READ.

| Rank | Who | What he is told | Effect | Where |
|---|---|---|---|---|
| 1 | Every defender | Exactly which play was called, as reaction speed | A never-seen pass gains about 2 yards more than one at even (REPORTED, `docs/decisions/they_adjust.md:33`) | `match.ts:1382`, `:1431` |
| 2 | The whole defense | Run or pass, at the snap | Linemen take gaps at once. Linebackers and safeties start a timer that is never wrong. Blitzers have no delay. Zone men start pass drops only on passes | `engine/sim/trenches.ts:185`, `:291`; `engine/sim/next/rf_fits.ts:93-94`; `engine/policies/coverageDefense.ts:613`, `:636` |
| 3 | The computer's passer | Where every defender really is, and how good he is | Perfect sight against men who see him 400 ms late | `engine/policies/heuristicQb.ts:113-137`, `engine/config/defense.ts:460` |
| 4 | Pass blockers | Who is really rushing. Late blitzers are held back from them | Few free rushers by mistake | `engine/sim/trenches.ts:71-137` |
| 5 | Computer front offices | True ratings and potential | Blurred in the draft and trades. Not blurred in free agency or on practice squads | `offseason.ts:319`, `:419` |
| 6 | Ball carriers | True odds of each move on this man | They pick the best-priced move, every time | `engine/sim/aiMoves.ts:184-215` |
| 7 | Classic staffs | Every game in the league, in full | All 8 defenses held identical film: 622 of 622 entries (RUN) | `adapt/learn.ts:290-296`, `:360` |
| 8 | Play-testing | The same snap with the same luck, twice | Only in practice: rule practice, trial games, the matrix, New's play test | `learning/practice.ts:126`, `src/league/trait_practice.ts` |
| 9 | Safeties on a run | Which side the run is aimed at, when choosing who comes up | One man's job | `engine/sim/next/rf_fits.ts:103`, `:120` |
| 10 | Hot routes and motion | The real coverage and rush | 10% of blitzed passes, 4% of man snaps. Worth +0.64 yards on a blitzed pass, by the code's own note | `adapt/audible.ts:38-46`, `match.ts:1490` |
| 11 | Zone defenders | Exactly which receiver the computer passer is reading, late | Helps the defense | `engine/sim/next/cv_eyes.ts:35-57` |
| 12 | Play-action | The bite happens because the code knows it is a fake | They are fooled on a timer | `engine/policies/coverageDefense.ts:552-561` |
| 13 | All staffs | The exact name of every play and call, after the snap | A real staff would have to work it out | `match.ts:1634-1641` |
| 14 | Side lean | The play's kind and drawn side | Run blitz only | `match.ts:1369` |
| 15 | Spy choice | The passer's true speed, on real passes only | Small | `engine/sim/next/mq_spy.ts:28-56` |

**Looked at and honest:**
- The check at the line uses only where men stand, plus the package it can count.
- The coverage call is handed the whole play, but reads only its receiver count.
- The screen opponent reads finished snaps. Its answers come from your throws as you threw them.
- Fourth down uses only score, clock and field.

---

## 7. The same thing learned more than once

| Question | Who answers it | Which one wins |
|---|---|---|
| What is a ball carrier's weight worth? | Carrier taste (32); weight fit, height fit and rating fit (28); rule practice (33); rules lab (34) | Classic adds taste and fit together, so weight counts twice (the code says so, `world.ts:351-354`). New keeps the fit |
| Which coverage works? | Coverage film (9) and scheme (11), from the same snaps | Both, multiplied. Scheme sets the start, film the lean |
| What does this call do to this play? | Call film; the offense's own copy; matrix on New; written tables on the game screen | Film, once it has more than 20 snaps (60 on New). On your screen, the tables |
| What will he call next? | Season mix, today's counts, flip record, screen opponent, your scout report | The season, until about 60 snaps of today. On snaps you play, only the screen opponent |
| How well do they know this play? | League snaps ÷ teams; `known`; `seen`; `watched` | `seen` on New, else `known`, else the league share. `watched` is added to any of them (`adapt/staff.ts:440-443`) |
| How good is a move? | `move` by EPA and `moveWon` by wins beyond the odds | `moveWon` only. `move` is written and never read (`engine/sim/aiMoves.ts:284-286`, `:308`) |
| Is a new play good? | Classic's test, New's test, then real film | The test decides if it gets in. Film decides after |
| Should I go on fourth down? | Go chart, EPA film, win-chance model, win-chance film | The model, in most cells. EPA film is used only before the model is ready |
| How much is a position worth? | Written weights, position worth (29), rules lab, draft needs | Multiplied together |
| How good is this man? | True rating, his own film (27), the fit (28), a fixed misread | Added together |
| Do I know this prospect? | Your scouting estimate; the computer's fixed misread | Separate. Yours narrows, theirs never does |
| Everything, twice | Once a league has used New, it keeps both memories and studies every season on both | Whichever system is switched on |

(READ)

---

## 8. What is learned but never reaches the decision that needs it

READ unless marked.

1. **The set in front of the defense** never reaches the coverage call. (RUN)
2. **The men** never reach a play call. **The plays** never reach a man's value.
3. **The package and the coverage** are picked without each other.
4. **Whether checking helped** is filed and never read.
5. **Whether a hot route, a motion or the better back helped** isn't filed at all. The called play gets the credit.
6. **How today's plays went** doesn't reach today's calls.
7. **A team's own kicker** never reaches its normal fourth-down choice. The late-clock rule does use him, so one staff can rate one kick two ways (`adapt/decisions.ts:156`, `adapt/late.ts:98`).
8. **Win chance** stops at fourth down. It reaches no play call, tempo, timeout or extra point.
9. **Tiredness** reaches the field but not rotation or calls. **Weather** is filmed and no decision reads it.
10. **Simmed playoff games** reach player habits only. Even those don't reach the next round: the records are loaded once, before round one (`season.ts:384`).
11. **Games on your screen** never reach player habits, on/off film, decisions, carriers, expected points or win chance. See the table below.
12. **Player habits** never reach the long-run sim's field. It records them and never uses them (`src/league/longrun/run.ts:73`). Only the offline long-run reports are affected. The "Has football settled?" page in the app reads your real seasons.
13. **The matrix's best answer** to a play is stored and unused. Offenses can't read the matrix.
14. **What a coach learned** stays with the team when he leaves. Only his leanings travel.
15. **How sure an average is** reaches nobody on a staff. Film is a count and a sum, so a staff can't tell a steady +0.1 from a wild one. Front offices and the matrix do keep the spread.

### What each kind of game teaches

| | Simmed | Simmed playoffs | Opened on the game screen |
|---|---|---|---|
| Plays, calls, matchups, situations | Yes | **No** | Yes |
| Opponent's mix, flip record | Yes | **No** | Yes |
| Fourth down, try, package, flip, lateral | Yes | **No** | **No** |
| Player habits | Yes | Yes, for next season | **No, for either team** |
| On/off film, rotation, touches | Yes | **No** | **No** |
| Carriers by weight | Yes | **No** | **No** |
| Expected points, win chance | Yes | **No** | **No** |
| Defenses know your plays | By film | No | Counted double by who faced you, once by your next opponent |
| Screen opponent | No | No | Within that game |

(RUN for the right column: one game, both ways. READ for the rest: `season.ts:398-431`, `src/league/myseason/played.ts:43-51`, `:78-85`.)

- It makes no difference whether you play, watch, or press Sim inside that screen. The whole game goes back through the same narrow door (`src/client/franchise/league_run.ts:108`).
- Snaps you only watched also count double to the defense that faced them.
- An exhibition teaches only your own coach.

### Where the screens say something that isn't so

| Screen | What it says | What is true |
|---|---|---|
| Learning, New at 1.0 | Coaches learn from "Both sides of every game they played. From other games, only scouting of their next opponent" | They also get league-wide expected points, win chance, player values, and the matrix (`learning/words.ts:44`) |
| Learning, sliders | "A player's own tries always count in full" | Tries in a game opened on the game screen are dropped |
| Learning, Classic | "Every coach studies every game in the league" | Not simmed playoff games |
| A play's page | Defenses "learn it from the league's games" | True on Classic. On New each learns from its own games (`src/client/league/play_standing.ts:36`) |
| Coach's suggestion | "+0.21 EPA a snap… 48 snaps" | Not 48 of your snaps. It is league film, with old film shrunk, your own counted double and a small random misread. A new play's practice snaps are in it too (`src/game/coach_suggest.ts:68-72`) |
| Try a rule first | "once in your league as it is" | Neither side has staffs, film, books or player habits. Both use the engine's stock callers (`src/league/rule_trial.ts:157-158`). The page does warn that coaches haven't adapted |

The wording is READ. On the last row I also checked the trial's setup: no staffs, no habits, no film. (RUN)

---

## 9. Every column we have

### Per snap: the play log

The log is optional. A headless sim doesn't write it. The app writes it when its plays store works, and always for a game on the game screen. Old ones can be rebuilt by replaying. (READ)

**One learner does read it:** your coach's film is built from the log of games you play (`src/league/livefilm.ts:65-87`). It reads the columns in bold. Nothing else that learns reads any row.

| Columns | What they hold | Read by |
|---|---|---|
| `game`, `n`, **`kind`**, `quarter`, `clock`, **`offense`** | Which snap | **Your coach**, pages, replay |
| `scoreOff`, `scoreDef`, `yardsToGoal`, `spotX` | The state of the game | Pages, replay |
| **`down`**, **`distance`** | The situation | **Your coach**, pages, replay |
| `seed`, `layerSeed`, `layer`, `ctx`, `check`, `inputs`, `ticks` | What a replay needs. `ctx` holds polish and reaction speed. `layer` hides weather, tiredness and audibles | Replay |
| **`program`**, `origin`, `family` | The play and where it came from | **Your coach**, pages |
| **`call`** | Package, coverage, rushers | **Your coach**, pages |
| `unitO`, `unitD` | All 22 men, with ratings and size that day | Pages, injuries in some games you play |
| `outcome`, `yards`, **`epa`** | The result | **Your coach**, pages |
| `carrier`, `target` | Who had it, who it was meant for | Pages |
| `kicker`, `kickYds`, `returnYds` | Kicks | Pages |
| `tt`, `pressBy`, `hitBy` | Time to throw, pressure, hit | Pages |
| `air`, `sep`, `covBy`, `pdBy` | Depth, separation, nearest man, break-up | Pages |
| `ybc`, `contact`, `missBy`, `tklBy`, `ffBy` | Contact, misses, tackler, fumble | Pages |
| `moves` | How many carrier moves | Pages |

Two side tables. **Moves:** play, time, carrier, defender, move, outcome, tackled, after. **Your inputs:** play, tick, type and its numbers. Pages and replays only.

### Per game

- **Result:** score, box, run and pass calls, film, injuries, snaps per man, habits, kicks, sky.
- **Log header:** seed, teams, week, rules, sky, and each check with the look it read.

### Per season: the film

Each line holds snaps, yards, successes, touchdowns, turnovers and EPA. **Staffs read only snaps and EPA.** Fourth down also reads successes.

| Film | Filed by | Read by (row) |
|---|---|---|
| `plays` | Play | 3, 10, 17–19 |
| `sits` | Play, situation | 3 |
| `matchups` | Call, play | 4, 5, 9, 11 |
| `defSits` | Call, situation | 9 |
| `defense` | Call | 20, pages. Not the scheme, which adds up `matchups` |
| `teams` | Team, play | 11, 12, 16, own-snaps weight in 3 |
| `decisions` | Decision, situation, choice | 6, 8, 13–15. **`check` unread** |
| `carriers` | Position, 10 lb step | 32 |
| `usage` | Man and slot, side, rotation, touches | 27–31 |
| `ep`, `epBy`; `wp` | Spot; margin and time | 1; 2 |
| `sides` | Team, flip | 7 |
| `own` (New) | The call film, by team | 3, 9, 10, 18 |
| `live` | Who ran what at whom on your screen | 38 |
| `moves`, `skies` | Carrier moves; weather | **Pages only** |
| `landings`, `faced`, `defDesigns` | Throws, kinds of play, designs | Only row 41, which is off, and any defense you draw |

### How thin it is, on the same footing

(RUN. 8 teams: 14 games, Classic, seeds 1–4, seasons 1–3. 32 teams: 17 games, Classic, seed 101, season 1.)

| | 8-team league | 32-team league |
|---|---|---|
| Snaps with the ball, per team | 850–870 | 1,057 |
| Snaps with the ball, league | 6,800–7,000 | 33,832 |
| Call against play: cells used, middle cell | 376–428, 4–7 snaps | 475, 18 snaps |
| Play in a situation: middle cell | 11–21 | 79 |
| Call in a situation: middle cell | 8 | 31 |
| Fourth downs, per team | 105–110 | 126 |
| Fourth down: cells, middle cell | 50–55, 4–6 | 75, 11 |
| One team's own copy on New: call against play | 2 | Not run |

Opus's "4 to 6" and Fable's "20" are the same fact in two league sizes. **On Classic a bigger league gives every staff more film. On New at 1.0 it doesn't:** a team sees about 2,100 snaps of its own games, both sides, in any size of league.

**Habit tries, the middle man, one 32-team season (RUN):** short throws 632, release 286, rush move 222, runner's lane 135, throwaway 73, deep throws 70, scramble 28, tackle 25, catch point 22, carrier moves that met a man 14, lateral 3. The doubt is 12 tries for each, except carrier moves, where it is 250.

One snap swings EPA by about 1.1 to 1.4 (REPORTED, repo). So 18 snaps leave an error near 0.3 EPA.

### What lasts between seasons

| Kept | How much a year |
|---|---|
| Staff film | 50%; 15% after a rule change; under 3 snaps is dropped |
| Expected points | 50%; dropped outright if the rules change |
| A man's on/off film | 60% |
| Rows behind body and rating fits | 80% |
| Matrix, rule practice | 80% |
| Your coach's film | 60%, five years |
| Player habits | **100%, for a career, even after a rule change** |
| Full season film | Three seasons, then a slim line |

(READ: `adapt/learn.ts:135-137`, `:563-568`; `usage/config.ts:354-378`; `src/league/livefilm.ts:29`; `world.ts:745`; `learning/matrix/config.ts:95`)

### What is missing

- The set and the men, as their own columns. They can be worked out from `program` and `unitO`.
- The look the defense showed, except on a check.
- Hot routes, motion, and the better-back swap, as labels.
- Every receiver's openness, and who the passer skipped.
- Where a throw went across the field. Where a run crossed the line.
- Who blocked whom, and who won.
- Each man's energy. Timeouts left.
- The odds each choice had when it was made.
- Habit choices by snap. They go straight into career totals.

---

## 10. What is proven to work, proven not to, and never tested

### Works

| Part | Evidence | Label |
|---|---|---|
| Staff film, both sides | +9.5 ± 1.2 points a game on Classic, +10.3 ± 1.1 on New; 192 games each, one aged 8-team league each | REPORTED, Opus |
| Offense film alone | **+8.8 ± 0.9.** Classic, 8 teams, seed 2, after 3 seasons, 150 pairs. One team's play film emptied, then the other's | RUN |
| Trial games | +2.9 ± 0.5 in a new league, +6.6 ± 1.5 after a rule change; four leagues each | REPORTED, `docs/decisions/new_learning.md:117` |
| New's play test | Keeps 4% of no-better ideas, against Classic's 32–34% | REPORTED, `docs/decisions/honest_practice.md:25` |
| Defenses leaning 3× on New | +1.6 ± 0.5 points | REPORTED, `docs/decisions/matchup_matrix.md:32` |
| Offenses leaning 3× (off) | +1.8 ± 0.5 points | REPORTED, same |
| Player habits and the position lesson, together | **+1.3 ± 0.3** over 900 pairs: 8 teams seed 3, +1.4 ± 0.4 (400); 8 teams seed 2, +1.3 ± 0.6 (200); 32 teams seed 101, +1.3 ± 0.5 (300). Same seed, one team's records removed, then the other's | RUN |
| Coaches slider at 2.0 on New, against Classic | +2.2 ± 0.4 points, eight pairs of 12-team leagues. At 1.0 the same test gives −1.3 ± 0.5. At 1.5, about level | REPORTED, `docs/away/lanes/PB.md:66-90` |

### Doesn't do its job

| Part | Evidence | Label |
|---|---|---|
| Classic's test of new plays | 192 random ideas, 8 teams. 39 kept. Claimed +0.27 EPA, real −0.01 on 640 fresh paired snaps each (error about 0.06 a play). 20 of 39 no better than the yardstick, 9 clearly worse. An **exact copy** of the yardstick passed 67 of 192 times, 35% ± 3% | RUN |
| The matrix | −0.5 ± 0.5 points for defenses that read it. Whole leagues scored 2.8 ± 2.3 more with it, when the aim was less | REPORTED, `docs/decisions/matchup_matrix.md:43`, `docs/away/lanes/PL.md:54` |
| New at Coaches 1.0, against Classic teams | −1.7 ± 0.7 points a game; −1.3 ± 0.5 in a second test | REPORTED, `docs/away/lanes/NM.md:19`, `docs/away/lanes/PB.md:68` |
| Body and rating fits | In 12 league-summers the largest was 1.9 rating points. Five of ten 8-team summers found nothing. Two 32-team summers found small things, such as 1.7 points for 6-foot ends | RUN |

Ideas are judged half-polished, which is how the game judges them. Kept plays improve with polish, and film later drops the bad ones. So poor entry does not mean the book gets worse over ten years.

### No effect shown either way

| Part | Evidence | Label |
|---|---|---|
| Check at the line | 5.10 v 5.01 yards (189 snaps), 5.09 v 6.48 (151), 6.83 v 5.40 (105), checked against as first called. Each gap is under two errors, and they point different ways | REPORTED, `docs/decisions/league_checks.md:60`, `docs/decisions/switch_on_2.md:22` |
| Reading today's calls | Nothing measurable | REPORTED, `docs/decisions/in_game_reads.md:60` |
| Package by receivers | No difference | REPORTED, `docs/decisions/matchup_matrix.md:50` |
| Borrow, fade, personnel (off) | −0.43 ± 0.27, −0.33 ± 0.25, +0.08 ± 0.32 points allowed | REPORTED, `docs/decisions/what_defenses_see.md` |

### Never tested, that either reviewer or I could find

Flip. Side lean. Scheme. Fourth-down film. Extra points. Polish. Copying. A man's own film. Position worth. Rotation. In-season depth changes. Coaching careers. Teaching. Promises. The screen opponent. Your coach's film.

**The on/off number, looked at more closely (RUN).** 489 pairs of back-to-back seasons for the same man, three Classic leagues, at least 150 snaps on and off. Year to year it correlates 0.24 ± 0.05. In the 32-team league alone it is 0.20 ± 0.06. It correlates 0.29 with the true rating. So it holds some signal and a lot of noise.

**That number decides who starts, and the bar is lower than the noise.** (Added January 1, 2027, after J asked what "clearly better" means.)

- **The bar:** a new starter, or a man moved to a new position, must score 4 rating points better in season or 2 in summer. (READ, `usage/config.ts:368-376`, `usage/depth.ts:83-84`, `usage/inseason.ts:180-190`)
- **The noise:** with the least film the rule accepts, 200 snaps, luck alone moves a man's on/off score by about 2 to 10 points, depending on his position. This is arithmetic, not a test: about 1.25 EPA of swing a snap, shrunk by 400 snaps, priced at 60 to 300 points per EPA. (GUESS, from `usage/config.ts:355`)
- **How often it happens:** 90 position moves and 86 promotions on merit in 13 test seasons, plus 29 tryouts. 91 of the 176 merit changes were won by less than 8 points. Linebacker to safety: 7 on merit, 11 tryouts. Linebacker to corner: none, though it is allowed. Summer moves were not in my saved output. (RUN)
- **Who can't get in:** he needs 200 snaps at the spot, or 12 men of about his size must have played that position. A truly unusual body gets in only through a tryout: a 35% chance a team each summer, 2% a week in season. (READ, `usage/depth.ts:64`, `usage/model.ts:326`, `usage/config.ts:375-376`)
- **Not tested:** whether the moved men were really better.

---

## 11. Where the two reports disagreed or were wrong

### 11a. Conflicts, settled

| Question | Opus | Fable | What is true | Where |
|---|---|---|---|---|
| How much does film move calls? | About half the odds | Most is written before film speaks | **Both, about different things.** Film moves 42–49% of an offense's odds and 35–47% of a defense's on Classic, 59–63% for defenses on New. The rest, and the whole first season's opening, is written. By team it runs from 19% to 81% | RUN; `adapt/choose.ts:58-69` |
| Does that grow with years? | Rises to 53–63% | – | Not on Classic: it stays level from the end of season one. 53–63% fits New | RUN |
| How thin is the data? | Middle cell 4–6 | Middle cell 20 | Same football, 8 teams against 32. See section 9 | RUN |
| Do player records do anything? | No effect: −0.4 ± 0.7 | Not settled | **They help a little:** +1.3 ± 0.3 points a game, 900 pairs, the same size in all three leagues. Opus had 140 pairs. Adding its result in gives about +1.1 ± 0.3. Fable was right that it was open | RUN |
| Which record steers a carrier's moves? | `moveWon` | Lists both, doesn't say | **Opus is right.** `move` is written every time and read only on a path that is switched off | `engine/sim/aiMoves.ts:191`, `:284-286` |
| Does a coach's curiosity vary? | Yes, and it scales the 8% slice | The slice is the same for all | **Two different things.** Curiosity varies, 0.2 to 1, and only sets how many new plays he tries. The 8% slice is the same for every coach: none of the 56 I checked had his own. Fable is right about the slice | RUN; `adapt/learn.ts:198-208` |
| How often does Classic keep a play that isn't better? | 32–34% (the repo's figure) | About 30%, from 8 and 10 of 30 | An exact copy passes 35% ± 3% of the time. Counted the other way, **half of the plays it keeps are no better** | RUN |
| Does the long-run sim leave out player learning? | Silent | Yes | **Fable is right.** It records habits and never plays with them. The position lesson is missing too | `src/league/longrun/run.ts:73`, `season.ts:112` |
| Do checks at the line help? | No sign: 5.09 v 6.48 | Yes: 6.83 v 5.40 | Each quoted a real repo test, and the tests disagree. There is a third, 5.10 v 5.01. Not settled | `docs/decisions/league_checks.md:60`, `docs/decisions/switch_on_2.md:22` |
| What feeds the scheme? | `Tape.defense` | Coverage film | The call-against-play film. `Tape.defense` feeds only the matrix and pages | `adapt/scheme.ts:81-97`, `learning/matrix.ts:134` |
| Does win chance feed extra points? | Kick and try rules too | Fourth down only | **Fable is right** | `adapt/decisions.ts:292` |
| How long does man film last? | 60% men, 80% rows | The other way round | **Opus is right** | `usage/config.ts:354`, `:358` |
| Is carrier taste on, on New? | On, once | Off | **Fable is right,** once on/off film exists | `world.ts:354` |
| When do you scout? | Scouts' weeks | Draft room only | **Fable is right,** plus ten interviews a year. The scouting year is built and not connected | `src/franchise/draft/known.ts:3` |

### 11b. Wrong, in one report

| Claim | Whose | What is true | Where |
|---|---|---|---|
| The idle slice is "8% × the coach's curiosity", twice, and an error charged to the learning map | Opus | The map is right: about 8% for everyone | `adapt/choose.ts:68`, `adapt/learn.ts:198` |
| Hiring coaches is the only way `risk`, `explore`, `mutation` and `drift` get a value | Fable | They never get one without a sandbox dial. Hiring averages "usual" with "usual" | `mind/coaching.ts:111-147` |
| No weight or height was ever believed | Opus, for its leagues | True there. In a 32-team league some cleared the bar, all tiny | RUN |
| Front offices "almost never find anything" | Opus | True of bodies and ratings. **Not true of men:** a man's own film moves him by up to 15 points | RUN; `usage/model.ts:220` |
| The screen opponent reads the game's log | Opus | It keeps its own notes from each finished snap | `src/client/game/screen.ts:1426`, `src/game/next/ad_plan.ts:89` |
| "Six readings of body worth" | Fable | Four can move a roster. Adjusted overall is a report. Weight, height and ratings are one fit done in steps | Section 7 |

### 11c. Wrong, or missed, in both

1. **"No learner reads the play log."** One does: your own coach (`src/league/livefilm.ts:65`).
2. **Games opened on your screen.** Both noted that played games skip some learning. Neither saw that only watching does the same, that it drops habits and on/off film for **both** teams, and that watched snaps count double to the other defense. (RUN)
3. **Playoff habits don't carry to the next round.** Both said players learn from playoff games. They do, for next season.
4. **Hot routes and motion are credited to the called play.** Both said they aren't recorded. In fact they leak into that play's average.
5. **The defense is told it's a run.** Both marked this partly read. It reaches gaps, timers, blitzers and zone drops (section 6, rank 2).
6. **Defense call film earns nothing measurable on Classic.** Opus flagged that its test couldn't tell the sides apart. Neither report tested it. (RUN)
7. **"Try it first" compares two leagues without your coaches.**
8. **A man's own on/off film** is the strongest thing a front office learns. Neither measured its size or how well it repeats.
9. **On Classic, your own offense teaches your defense.** A play your team runs counts twice in how well your own defense knows it (`adapt/learn.ts:309`, `adapt/staff.ts:443`).

### 11d. Each reviewer's top ten

| Opus's finding | Verdict |
|---|---|
| 1. Nothing connects play, call and men | True (READ) |
| 2. Snaps are summed before anyone learns | True, except your own coach (READ) |
| 3. Coach film is worth about 10 points | Fits my runs, and it is nearly all offense: +8.8 ± 0.9 against +0.2 ± 0.8 (RUN) |
| 4. The defense can't see the set | True (RUN) |
| 5. Cells are too thin | True at 8 teams. At 32, about four times thicker on Classic (RUN) |
| 6. Player records do nothing measurable | **Wrong.** About +1.3 ± 0.3 points a game (RUN). Its reasons for why they are weak are true |
| 7. Player value rarely finds anything | Half true: see 11b |
| 8. Choosing a receiver isn't learned | True (READ) |
| 9. Peeking stands in for learning in four places | True, and in more places (section 6) |
| 10. Parallel systems divide the evidence | True. That every fix "must now be made more than once" is a judgment |

| Fable's finding | Verdict |
|---|---|
| 1. Three learners never meet | True (READ) |
| 2. The table exists and nothing learns from it | True but for your coach |
| 3. Peeking is wider than two cases | True. "True odds inside players' heads" is right for passers and carriers |
| 4. Classic defenses share one brain | True: 622 of 622 entries identical across 8 staffs (RUN) |
| 5. Data is thinnest where it is cut finest | True (RUN). The top play took 36% in its run, and about a third of one team's odds in mine |
| 6. Classic's playbook is mostly luck | True of what gets in (RUN). Not of what survives: the repo finds new plays gain more than the opening ones (REPORTED, `docs/away/lanes/NM.md`) |
| 7. Most is written, and the chooser saturates at 0.3 EPA | The curve is right: 71/29 at 0.1, 92/8 at 0.3 (RUN). "Most" is about half for calls |
| 8. The same question is learned several times | True. Some of its counts are high |
| 9. Player learning credits the whole snap, never fades, and is absent from the long-run sim | True on all three (READ) |
| 10. No staff belief carries its own doubt | True (READ) |

### 11e. Shared claims I spot-checked, all true

Six situations. Pulls of 60 and 20 snaps. The 4% share for things the rule never picks. All 15 starting plays use the same men. Coverage ignores the set. Classic's situation film is identical for every staff (94 of 94 entries). Habits never fade. The 24-try position lesson. A carrier's weight counts twice on Classic. The scheme moves 35% a summer. A lucky practice score is stored as 32 snaps of film. Simmed playoffs leave no film. Full film is kept three seasons. Polish doesn't touch runs (Fable said so; Opus left it out). (READ, and RUN for the sets and the film)

### 11f. Who found what

**Both reports:** rows 1–33, 35–41 and 42 of the master table, though some under different names. Opus had position worth and rotation as their own rows. Fable had them inside one.

| Only Opus | Checked |
|---|---|
| Rules lab; Classic never drops it | True (READ) |
| Fourth down ignores its own kicker | True (READ) |
| `check@…` film is never read | True (READ) |
| Tiredness never reaches a decision | True for staffs and rotation (READ) |
| Three win-chance models | REPORTED |
| Practice squads use true potential | True (READ) |
| Carrier moves need 250 tries | True (READ) |
| Ideas come from practice against stock calls | True; Fable says it too |

| Only Fable | Checked |
|---|---|
| Long-run sim without habits | True (READ) |
| Same-luck replays as a peek | True, in practice only (READ) |
| Film lines hold yards and scores no staff reads | True (READ) |
| No sum of squares in staff film | True (READ) |
| Coach knowledge stays with the team | True (READ) |
| Familiarity has four counters | True (READ) |
| `Tape.moves` is read only by pages | True; Opus says it too |
| A year on New takes about twice as long | In my runs 284 s against about 145 s a year, on a busy machine (RUN, rough) |

### 11g. What the "What changed today" page added

You asked me to use it as a third source. It was last updated three hours before the commit I read, so the code wins where they differ.

| The page says | Checked |
|---|---|
| New loses at Coaches 1.0, is level at 1.5, wins at 2.0 | In the repo's notes (`docs/away/lanes/PB.md`). **Neither reviewer reported it,** and it changes how New's loss reads (REPORTED) |
| A team's style in trades now comes from what it really calls | True when you trade. Still random between computer teams. **Both reviewers called it simply off** (READ) |
| A play tested against itself passes about 1 time in 3 | Matches my 35% (RUN) |
| The matrix doesn't help: scoring 2.8 ± 2.3 higher with it | In the repo's notes (REPORTED) |
| Inventing is what makes scoring climb: 24 points in ten seasons, 3 without it | In the repo's notes (REPORTED) |
| Look ahead plays two whole copies of your league | True. Coaches learn in it, unlike in Try it first (READ, `src/league/look_ahead.ts:1-9`) |
| New's summers take about 58 seconds against Classic's 10, on a slowed browser | REPORTED, not checked |

---

## 12. Parts list for a redesign

What each does today, what leans on it, and what would break without it. Facts only. The "breaks" column follows from the code; I removed nothing. (READ)

| # | Part | Does for the game | Depends on it | Without it |
|---|---|---|---|---|
| 1 | Expected points | Puts every snap on one scale. Gives the passer and carrier their values | Nearly everything | EPA falls back to the engine's table. House-rule scoring is misjudged |
| 2 | Win chance | Makes fourth down fit score and clock | 13 | Fourth down falls back to EPA, as in a new league |
| – | The chooser | One way to turn film into odds | 3, 6, 8, 9, 13–15 | Staffs play the written odds |
| 3 | Play call | Offenses find what works | The snap; 16, 19; your play picker and suggestions | Every offense calls the written mix |
| 4 | Today's calls | Both sides notice repetition | 3, 5, 9 | Calls follow season shares only |
| 5 | Check at the line | Offenses react to a loaded box | `check` film, log header | First call stands |
| 6, 7 | Flip and side lean | Left and right, and a guess at it | Each other | Plays run as drawn. No lean |
| 8 | Package | Bodies to match receivers | Who is on the field on defense | The written map |
| 9 | Coverage and rush | Defenses answer what they face | 5, 10 and 11 use the same film | The scheme's odds |
| 10 | Reaction speed | New plays surprise, old ones get solved | The Surprise to Solved meter on play pages; the payoff for 17–19 | Reactions are flat, and novelty pays nothing by itself |
| 11 | Scheme | Gives defenses a look of their own. On Classic it is most of what differs between them | Start of 9; coach pages | Every defense starts from one table |
| 12 | Opponent's mix | Lets a defense prepare | 9 | Calls valued on their overall average |
| 13–15 | Fourth down, try, lateral | Late-game sense | Decision film | The engine's go chart, try list and dial |
| 16 | Polish | New passes start sloppy | Play odds; "your team knows this play" | New passes run clean from day one |
| 17, 18 | New plays | All new football | 19, family trees, play lore | The book stays at 15 plus yours. In the repo's test scoring then climbs 3 points in ten years, not 23 (REPORTED) |
| 19 | Copy and drop | Ideas spread and die | Lore, books capped at 20 | Ideas stay with one team. Books grow without end |
| 20 | Matrix | A start for thin cells on New | 9; half of 18's ideas | New's defenses start cells from the call's average |
| 21 | Trial games | Film on opening day on New | 3, 9 | New leagues open on written odds, as Classic does |
| 22–24 | Habits, moves, lesson | Men play differently from each other | Habit lines on player cards; play log's player rows | The engine's model alone, as in quick play |
| 25 | New position | A moved man settles in | Fit ratings | He stays at the newcomer's penalty |
| 26 | Teaching | Veterans matter | Growth; 35 | Growth loses a part |
| 27 | A man's own film | Backups can win jobs | 31, free agency, trades | Ratings decide |
| 28 | Body and rating fit | Lets a league find that a shape pays | Draft, signings, the What pays page | Ratings decide. Reshaped bodies are never re-priced |
| 29 | Position worth | Positions can rise and fall | Draft, free agency | The written weights |
| 30 | Rotation | Learned rest | Snaps, and so 27's "without him" | The written shares |
| 31 | Depth chart | Weekly changes, position moves | The lineup | Ratings decide. Nobody is moved |
| 32 | Carrier taste | Draft value by weight | Draft, free agency | On Classic weight counts once |
| 33 | Rule practice | Teams prepare for house rules | 28; the "What teams found" page | Teams find out only from real games |
| 34 | Rules lab | A new league starts with tastes | First draft | First draft uses ratings alone |
| 35 | Coaching careers | Old players come back | Staff traits; retired pages | Traits stay as drawn |
| 36 | Promises | Your word matters | Re-signing | Asks ignore your past |
| 37 | Your coach's film | Your team learns from you | Suggestions; "Your coach learned" card | He knows only what the season tape holds |
| 38 | They watched you | Your pet play wears out | 10 | They learn your plays by film alone |
| 39 | Screen opponent | You can't repeat yourself | The scout report on you | They call as if they never saw you |
| 40 | Scouting | Draft uncertainty for you | Draft room | You would see true ratings |
| 41–44 | Off | Nothing today | Tests | Nothing in a league |
| – | Season film | Staffs' memory | 3–21, 32 | All staff learning stops |
| – | Play log | Film room, replays, pages | 37 | Pages and replays go, and your coach's exhibition film |

**Saved games.** Staff beliefs, habits and on/off film live inside the save. Changing their shape touches every existing league.
**Exact replays.** Habits, polish and reaction speed are inputs to a snap. They are stored with the log so a snap replays exactly.

---

## 13. The decisions you need to make

Facts and options. No picks.

**1. What may each side be told?**
- Today defenders are told the exact play and run or pass. Hot routes are told the coverage. Passers see everything.
- Being new is worth about 2 yards on a pass. The rest was never measured.
- *Options:* keep it all; remove it piece by piece, testing each; replace each with a read that can be wrong.

**2. Should staffs learn from rows or from totals?**
- The play log has most columns and is optional. Totals are small and always there.
- *Options:* keep totals; make the log required and learn from it; keep totals and add a few headings.

**3. What should the defense see before it calls?**
- It sees the receiver count, for its package only.
- All 15 starting plays use the same men, so this matters only as books fill.
- Learning by personnel was built and tested for the package only: +0.08 ± 0.32.
- *Options:* leave it; give the coverage the set; give it the set and the men.

**4. Should plays, calls and men be learned together?**
- Today nobody can ask whether heavy backs help on dives.
- Every extra question divides the film. A team has about 1,060 snaps a season with the ball.
- *Options:* keep them apart; one model for all three; keep them apart and pass results between them.

**5. Whose film counts?**
- Classic gives all staffs the same brain and the most data. New at 1.0 gives each its own, with about 1/16 as much in a 32-team league.
- Playing against Classic teams, New loses at 1.0 (−1.3 ± 0.5, and −1.7 ± 0.7 in a second test), is about level at 1.5, and wins at 2.0 (+2.2 ± 0.4). In a league that is all New, 1.0 and 2.0 score the same (REPORTED, `docs/away/lanes/PB.md` and the "What changed today" page).
- So seeing less film is most of what New loses by.
- *Options:* the league's; their own; their own, borrowing from the league where it is thin.

**6. What should a new play have to prove?**
- Classic keeps about 20% of ideas, half of them no better. New kept 3 of 51 in Fable's run, nearly all good.
- After ten years Classic leagues had 55 plays, New's 38 (REPORTED).
- *Options:* the loose bar; the strict bar; the strict bar with more ideas.

**7. Should player habits stay?**
- They are worth about 1.3 points a game, with the position lesson included.
- They credit the whole snap, never fade, and ignore the opponent.
- *Options:* keep; keep and change what they are credited with; drop.

**8. Should games you play or watch teach like simmed ones?**
- Today they teach staffs only, and that holds even if you only watch.
- The code's own reason: what men and points are worth should come from "the league's own games".
- *Options:* leave it; count watched snaps in full; count everything.

**9. Should playoffs count as film?**
- Simmed ones don't. Ones you play do.
- *Options:* both; neither; leave it.

**10. How should a man be judged?**
- By on/off film now. It repeats 0.20–0.24 from year to year, yet can move him 15 points. Men who never rest can't be judged by it.
- *Options:* keep it; weigh it less; judge by what he did on the snap.

**11. Does anything need to know how sure it is?**
- Staff film keeps no spread, so lucky and proven look alike past the fixed pulls.
- *Options:* leave it; store the spread; replace the averages.

**12. Should coaches differ in more than traits?**
- On Classic the traits are all that differs: trust, run lean, curiosity, copycat, scheme.
- *Options:* traits only; their own film; their own way of learning.

**13. Which system survives?**
- Classic and New both study every season once New has been used.
- *Options:* keep both; keep one; build a third and retire both.

**14. What stays written on purpose?**
- The end of a half, kicks, tempo, contracts, growth, and who the passer throws to.
- *Options:* mark each one "rule" or "learns".

**15. What must a replacement beat?**
- Offense film is worth about 9 points a game. Defense call film showed about 0 on Classic. Player habits are worth about 1.3.
- *Options:* the same test for each part; only for the whole; a longer test on how scoring climbs.

---

## 14. What is still unknown

**Not settled**
- **How much of the habit gain is a man's own record, and how much is the position lesson.** I only tested both together.
- **Why defenses gain nothing from their call film.** I tested one 8-team Classic league. Their scheme, package and reaction speed were left on, and all three also come from film. So this is not "defenses don't learn", only that this part showed nothing there.
- **The size of each peek,** apart from surprise.
- **Whether checks at the line help.** Three tests, three answers.
- **Whether on/off value makes teams better.** I measured how big it is and how well it repeats, not wins.
- **Why Classic scoring climbs.** The repo says new plays. I didn't test it.
- **New in a 32-team league.** I ran New only with 8 teams.

**Limits of my runs**
- One or a few leagues each. Paired errors treat games as independent, though they share a league. The true error is larger.
- In the new-play test my yardstick and seeds follow the game's rules, but I drew the ideas myself.
- My film shares use seven typical downs, weighted by my guess at how often each comes up.
- The paired games give or take records from every man on a team, lesson included. They don't separate his own record from the lesson.

**Not read, or only in part**
- Engine physics beyond what choices read. `wp.ts`'s fitting, the rotation arithmetic, `evaluate.ts` and the season-long desk code: the entry points and settings.
- `gauntlet/`, `challenge/`, `reddit/`, `worker/`, `writer/`, most of `warehouse/` and `nfldata/`.
- The pull requests the learning map names (#902, #914, #940, #941).
- I searched the screens for words about learning. I did not open every screen.

**Readings I took without asking**
- "One row per system" for twelve columns became three tables with the same row numbers, so it fits a phone.
- "Proven" means a paired test clear of twice its error. Otherwise I say "not tested" or "no effect found".
- I counted a system that is off if it is built.
- Rankings in section 6 are judgment after rank 1.
- Nothing in the repo was changed except this file.
