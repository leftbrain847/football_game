# New learning beside the old, with a way back

J, 2026-12-31: "Build and iterate on slider values. This new rules engine is a big change - I want a point documented that I can roll back to/ switch away from if needed. I intend to abandon the old system if this looks good, but just in case."

## Three ways back

1. **Switch a league back.** `LearningConfig.system` is `classic` or `new` (League rules, Coaches tab). Classic keeps recording its own film and memory even while `new` is making the calls, so a league switched back carries on with its film whole (what it doesn't do meanwhile: "How it is built"). `new` keeps its state under its own key and never writes classic's.
2. **Make new leagues classic again.** One word: `NEW_LEAGUE.system` in `src/league/learning/made_on.ts`. Leagues already made keep what they have. A save or a league in code that says nothing is `classic` either way, so every pinned result is the one it was, bit for bit.
3. **Go back in the code.** Branch `before_new_learning` is main at `3954327785897722bc3391de9ce21e1fa1b0d59b`, the last commit before any of this, all checks green. Never push to it or delete it. The live page then was build `b33ebf25`.

Classic is removed only in its own pull request, after J says so.

## The two sliders (J, 2026-12-31: "Coaches slider and players slider. Both default to 1.0"; "Your defaults sound fine to me")

How much a man learns from **other people's** experience. His own always counts in full. Adaptation speed is separate: how fast he learns.

| | 0 | 1.0 (default) | 2.0 |
|---|---|---|---|
| **Coaches** | Only plays they ran themselves | Both sides of every game they played; they scout the next opponent and may copy plays they faced | Every league game counts like their own (about what classic does) |
| **Players** | Only his own tries | The league's lesson at his position is worth 24 tries (exactly classic) | Worth 48 |

- **Coaches, 0 to 1:** the other side of their own games counts by the slider's value.
- **Coaches, 1 to 2:** other teams' games count by `w = (G^(c-1) - 1) / (G - 1)`, with `G` the league's games over the team's own. So 1.5 is halfway by feel in any size of league (4 times the film of 1.0 in a 32-team league), where a straight line would give 2.5 times by 1.1.
- **Players:** `DEFAULT_SHARED_FILM.tries` times the slider (`learning/players.ts`). `moveWon`'s lesson (how often a move beats its odds) has no tries of its own, so there: under 1 a man starts that share of the way to the league's average; over 1 he starts at the average and is surer of it (`oddsWeight`). Doubling the wins instead would have had him believe twice what the league found.
- Both are numbers in config. The range, the curve and the meaning of 1.0 may be tuned from measurements; the reason goes here.
- A saved league with no setting is `classic`. A league made on the new-franchise screen starts on `new`, both sliders at 1.0 ("The default for new leagues", below).
- **Measured (2026-12-31 and 2027-01-01, leagues of 12, three builds, `docs/away/lanes/NS.md`): both 1.0s stand, and the curve is as first written.**
  - Coaches mostly sets how alike teams are: two teams share 41 to 58% of their defensive calls at 1.0, by build, and about 80% at 2.0. Scoring doesn't pick a setting, and no setting stops it climbing. At 0 nobody copies, so offenses learn less.
  - In one league with classic staffs, New wins at 2.0 and loses at 1.0 (`docs/away/lanes/NM.md`): the film is the edge, and in an all-New league nobody has it.
  - Players changes little that three or four leagues can show. A house rule that pays for a move works at every setting, 0 too: carriers work out its points by themselves.
  - Leagues of 32: 1.0 stands there too (`docs/away/lanes/NF.md`).
- The settings screen says what 1.0 means and what moving either way does, in plain words.
- **The screen** (League rules, Coaches tab, under adaptation speed; `src/client/sandbox/learning.ts`, words in `learning/words.ts`): Classic or New, a line on switching back, and on New both sliders in tenths with 1.0 marked. The line under a slider is worked out from the numbers the code uses, so a retuned curve changes the words too. The game has one look (dark), so there is no light version.
- **On the record:** a season whose way of learning changed is marked like one whose speed or rules did: in the trends, the rulebook's list of changes and the almanac, with the week when it was during a season (`learningEdits`).
- **Plays keep their names after a switch** (2027-01-01): each system remembers only the plays its own staffs drew up or copied, so a league back on Classic showed the plays of its New seasons as "A play since forgotten", or by code. The pages that tell its story now read both memories (`adaptTold`, `saved.ts`); a play only the waiting one knows is shown as gone since the last season it was run. Games and books are as they were.

## Decided by J, 2026-12-31

- Small fixes are tried before the matrix. Coaches invent every summer at every slider setting; ideas are tested against the defenses that staff has faced.
- Staffs learn only what a rule or physics change did to the worth of bodies, never their worth in general (`adjusted_overall.md` stands).
- No "Nothing" setting (adaptation speed Off is that). "Everything" (the whole matrix, tried or not) is a sandbox option, off.
- At adaptation speed Off, a rule change fades nothing.
- Defenses that evolve (#801) stay off until the matrix can test them. Inside `new` they are a part of their own, `defenses`, off ([defenses_evolve.md](defenses_evolve.md)).
- The older plan for one slider for everyone is replaced by the two above.

## How it is built (2026-12-31)

- **The setting:** `extra.sandbox.learning`, beside the speeds, only what differs from `DEFAULT_LEARNING` (`src/league/learning/config.ts`). Each season's record says what it was learned by, from which week (`stamp.ts`).
- **Two memories:** `LeagueWorld.adapt` is classic's, `LeagueWorld.adaptNew` the new system's (`state.ts`). `new` starts from what classic knew. `adaptInUse(world)` is the one making the calls.
- **The one not making the calls studies on** every summer: film, tendencies, what points are worth, its schemes. Its playbooks wait exactly as they were: it draws up, copies and drops nothing (since 2027-01-01; until then it copied, and three seasons on `new` had replaced 42 plays in 24 of 32 teams' classic books). So a league back on classic has its film whole and the plays it left with, but not what it might have invented or copied meanwhile, nor the ones `new` drew up. Its picture of what each team calls does count snaps of those, since they were called.
- **How it travels:** `learningNow(world)` once a season, on `Coaching.learning`, then on each staff (`TeamStaff.learning`), so games, workers and the summer have it without another argument. It is never saved. Classic: absent.
- **On by default inside `new`:** honest practice, own film, the matrix, acting on what is known (`weigh`) and working out a change. Off: borrowing, fading and personnel ([missed their bar](what_defenses_see.md)) and defenses that evolve.
- **The hooks**, one file a part, each giving back classic's answer until its lane fills it in:

| File | Asked | By |
|---|---|---|
| `personnel.ts` `packageMen` ([what it does](what_defenses_see.md)) | the situation a package is learned by | `callCounter` |
| `matchup.ts`: `matrix.ts` `matrixValue`, then `borrow.ts` `borrowed` ([what it does](what_defenses_see.md)) | the value a thin matchup starts from | `callCounter` |
| `matrix.ts` `matrixSummer` | a summer's tries, before the staffs' own; kept in `LearningState.matrix`, read from `LearningNow.matrix` | `afterSeason` |
| `fade.ts` `fadedMix` ([what it does](what_defenses_see.md)) | what a defense expects in season | `mixInSeason` |
| `practice.ts` `inventNew` | a staff's new plays, in place of classic's loop ([honest_practice.md](honest_practice.md)) | `adaptOffseason` |
| `change.ts` `changeDue`, `changing` | work before a season's first game, kept in `adaptNew` | `practicing` |
| `players.ts` `playersFilm` | how much league film a man is given | `withFilm` |
| `defenses.ts` `evoIn` | whether staffs keep defenses of their own, and how (ships off) | `startGame`, `adaptOffseason` |
| `film.ts` `ownCamera`, `teamTape` | who was on the field, and what each staff makes of it | `match.ts`, `studyFilm`, `staffBefore` |

- **New film stays out of classic's memory:** a decision only `new` keeps goes in `NEW_DECISIONS` (`state.ts`); `classicTape` drops it. Classic's own film of the same choice is still written.
- **The test that holds it together** (`test/league/learning_switch.test.ts`): `new` with every part off plays classic's games and summers exactly. A part that leaks fails it.

## Each team's own film (2026-12-31, `src/league/learning/film.ts`)

- **What is kept:** every snap goes on the league's tape as before, and on both teams' own (`Tape.own`), with the ball and without. It is read in season and once in the summer, then dropped.
- **Whose side is a man's own:** an offense's own plays, a defense's own calls. "The other side" is what was run at that defense and what was called at that offense.
- **A staff's own snaps count once.** Classic counts them twice in the summer, over everyone's; here "own" is what the slider is about.
- **Knowing a play** (what makes a defense react faster) is counted in the staff's own snaps: 30 times faced is 43% known in any league, where classic's share of the league's film made it 2% in one of 32 teams. Its own offense's snaps count by the slider; other teams' snaps past 1.0, one team's share.
- **Scouting:** at every setting a defense knows what its next opponent has run this season, a snap for a snap (`FilmConfig.scouted`), and its season's play mix as before.
- **Games you play:** still worth two snaps each to the defense that faced them, one of them its own film.
- **Copying:** up to 1.0 a play must have been run at the staff (`copyProof`, 6 snaps as the slider counts them, so none at 0); past it the bar rises to classic's as the film does. Schemes are copied from defenses it has met.
- **A rule change** cuts film from before it, and what a staff remembers from other years, to the share classic keeps after one (15%), from the next game on. A clock change cuts nothing. A side at speed Off forgets nothing.
- **Weeks played on classic** count whole for everyone, so a league that switches part-way loses nothing. A play seen only there needs classic's proof to be copied, and a defense knows it by one team's share. Whole years on classic teach the new system's memory the same way.
- **A game you play** leaves the same film for each team as a simmed one (`callsOnly`), less who carried it and the decisions, as in classic. Only the extra worth of those snaps isn't cut by a rule change in the same season. One played on classic before a mid-season switch has no such film: everyone studies it, and the extra for having faced or scouted it is a snap smaller than classic's until the next season.
- **Not by the slider:** what points and the clock are worth, and what a position or a body is worth on the field (`usage/`), which stay the league's.

## A change to the league (lane NR, 2026-12-31)

- **A small shape edit is no new game.** Any saved player shape widened the engine's count of pounds (`body.maxUnits` 3 to 5), even for five more pounds or a speed change, and that made every staff drop most of its film and relearn what points are worth. With `new`, it is written only when a shape lets someone be lighter than 150 lb or heavier than 380 lb (`leagueEngine`, `src/league/sandbox/index.ts`).
- **Switching systems never changes the game.** A league that already plays with the wider count keeps it on `new`, and one that started without it keeps going without it on classic. Otherwise the switch itself would have cost both memories their film.
## What a man is worth, read once (lane NR, 2026-12-31)

- **The rules lab's values expire.** A new league's staffs start from the lab's values of each position, a guess from before anyone played. Classic reads them for good, whatever the rules become. With `new` they are read until there is a season of film, and only under the rules the lab was run on (`labStands`, `learning/change.ts`).
- **A ball carrier's weight counts once.** Classic gives a carrier's weight a draft and free agency multiplier from the league's carries, beside the same film's points in his worth. With `new` only his worth counts, like every other position.
- **Measured first** (two 8-team leagues, 5-minute quarters, four summers each, every summer run both ways): the multiplier moved a carrier's value by 7% on average and up to its 25% cap, while in his worth, which has a bar for noise, no weight of back had cleared it yet. So mostly it was noise counted once, not a true reading counted twice. Taking it out moves the average drafted carrier 0 to 8 picks, and the backs drafted weigh the same to 2 lb.

## Trying the game out (lane NR, 2026-12-31, `src/league/learning/trial.ts`)

A league on `new` tries itself out before its next game when it is new, when its rules or physics change (the clock alone aside), and when a position's men are 20 lb or 2.5 in from what they were at the last trial. Classic never does.

- **The games:** full games between its own teams under the rules as they now are, every staff calling its own book. At least 24, and at least 2 a team.
- **Old rules against new:** each snap is played once more from the same seed as the game was before the change, and the difference is added up by kind of play. So the staffs learn that a rule pays runs, say, without being told what it is about. A difference counts only as far as it stands clear of its own error.
- **What a staff gets:** its own trial games are film, by the coaches slider, like any other. And what it remembers of each kind of play from before the change is put at what that kind is worth now (`putRight`), each side at its speed: one set to Off keeps what it has.
- **What it doesn't get:** nothing about who carried the ball or how big he was. Trial snaps don't count as plays faced, so a new idea still surprises the first time it counts, nor as proof for copying a play.
- **How long it lasts:** for the season's games, then the summer's study folds it into what the staffs know and it is dropped. A league switched to classic before that summer loses it.
- **Bodies and attributes:** what a house rule or a change of physics did to them is still the teams' practice (`trait_practice.ts`), the same for both systems. Changed downs or scoring are not practiced for bodies.
- **Workers:** a trial's games are dealt out like the teams' practice, and end in the same league either way. The page says "Teams are trying the game out before they play for real" (not "before the season": a rule can change in week 4).

**Does it help?** In a 12-team league's first season half the teams had their trial film and half didn't, then the halves swapped (`coaches` 1, full-length quarters, 10 games a team). Points a game better off with it, same team in the same league, net of points against; the bar (1 point, and twice the standard error) was on file before these seeds were played:

| League | Seeds 5 to 8 | Average | Standard error |
|---|---|---|---|
| Standard rules | 4.3, 2.9, 0.0, 2.7 | **+2.5** | 0.9 |
| Two points for a run of five yards | 8.4, 11.2, -0.2, 5.7 | **+6.3** | 2.4 |

Both clear the bar. In the league that pays for runs, teams with a trial ran on 90% of plays in the first three weeks; those without on 63 to 68%. Four leagues a row is not many, and both halves play the same season, so it says a team with a trial beats one without, not that the league scores more.

**And at a rule change?** The same test in leagues two seasons old, when runs of five yards begin to pay two points (seeds 11 to 14, same bar, written first): 13.7, 7.3, 6.0, 13.9, an average of **+10.2 points a game**, error 2.1. Teams with a trial ran on 89% of plays that season, the rest on 77%. That is the trial's film and the putting right of old film together; which does more was not measured.

**With the other parts in** (main at `44b59adb5`: borrowing, fading, personnel, honest practice, the matrix), the same seeds and bars again: **+2.9** in a new standard league (4.4, 3.0, 2.4, 1.9; error 0.5) and **+6.6** at the rule change (9.2, 9.2, 4.6, 3.6; error 1.5). It still earns its place. Whether it moves how a league's scoring climbs over ten seasons was not measured here.

**What it costs:** in a browser slowed four times, on one thread, a 16-team league's trial after a change took 264 seconds. The app shares the games over its workers, so about a quarter of that with four (worked out, not timed on a phone). The page is never busy for more than about 2 seconds at a time.

**Plays tried against calls before the first game: built, measured, not kept.** The [matrix](matchup_matrix.md) is made in the summer, so a new league has none in its first season and a changed one none until the next summer. Making one right after the trial did not help the teams that read it, every team having had its trial: -3.0, -0.3, -2.1 and +1.0 points a game in new leagues (average -1.1, error 0.9), and -1.2, -2.2, +0.3 and +3.2 at a rule change in leagues ten seasons old (average 0.0, error 1.2). It is on branch `nr-tries_at_change`, working and tested, if the matrix ever gets sharper.

**Bodies under a changed rulebook: tried, not built.** The same finished play can be valued in both games (four downs or three) and the nudged pairs compared as for a house rule. At 2,000 snaps twice, three downs showed nothing above luck in a first league, while a league that had changed nothing came within a hair of trusting "better backs all round" (3.5 standard errors, the bar is 4): what points are worth is itself measured with error, and that error lets general worth in. Staffs must never learn that, so changed downs and scoring say nothing about bodies.

## How long a summer takes (lane NR, 2027-01-01)

Nearly all of it is real snaps, played one at a time: staffs trying ideas and the league trying its plays against calls. Nothing else in it takes a second.

**Made shorter with every result the same:** the app's workers split a summer by team, all ahead of the last step, and that step then played the matrix's later snaps alone while the rest waited. Now each worker lays the summer out once and takes small pieces as it comes free: the matrix's first look, the snaps it asks for next, then one staff's ideas at a time (`shareSummer`, `summerBench`). The league comes out the same to the last character, whatever the workers. Classic's sharing is as it was.

One summer in Chrome slowed four times, in seconds (four workers worked out from each piece's own time on one; two seasons, one aged ten years and one a league's first; build `9ab5cd87`):

| League | New, four workers, before | Now | Classic, four workers | New, one thread | Classic, one thread |
|---|---|---|---|---|---|
| 12 teams, ten years old | 107 | **63** | 10 | 215 | 28 |
| 32 teams, its first summer | 107 | **78** | 36 | 271 | 111 |

**One thread is no faster.** A phone with two cores has one worker, and so has every test run. There the only ways left are a faster engine, which [has been worked through already](season_speed.md), or fewer snaps, which changes results.

**What each part costs, and what it has been shown to earn** (one thread, slowed, of the 215 and 271 above):

| Part | 12 teams | 32 teams | Earns |
|---|---|---|---|
| Honest practice of ideas | 104 | 205 | No clear effect on the scoring climb on `a91a087c` (2.9 ± 1.6 points), and fewer different plays ([honest_practice.md](honest_practice.md)) |
| The matrix's first look | 60 | 39 | With the rest of the matrix: 4.7 points a game off scoring where defenses act on what they know, 3.3 without it (each ± 0.7; lane NX) |
| The matrix trying again what stood out | 29 | 29 | Gives ideas and answers; not measured on its own |

**Half the snaps, measured (2027-01-01, build `65b97be0c`; nothing changed by default).** Staffs practicing their ideas is the part that takes the time: about three fifths of the work in a league of 12 and three quarters in one of 32. Same browser, same two seasons, in seconds:

| What runs on half | 12 teams, four workers | 12, one thread | 32 teams, four workers | 32, one thread |
|---|---|---|---|---|
| Nothing (as it ships) | 56 | 192 | 78 | 275 |
| The matrix | 44 | 142 | 68 | 238 |
| Honest practice | **37** | 119 | **56** | 197 |
| Both | 29 | 93 | 47 | 166 |

One run each; the first row was 63 and 78 before, so a few seconds either way is noise. Turning borrow, fade and personnel off (#877) saved nothing clear.

How much worse each tells good from bad, in four aged leagues of 12 (seeds 11, 12, 13, 2027), with the bars written first:

- **Honest practice clears its bar, just.** Of 240 ideas the staffs drew up, 193 were truly worse than the play they would replace; 0.3 in 100 of those were kept either way. Of the 27 truly better by 0.1 points a snap or more, full practice keeps 53 in 100 and half keeps 41: 76% as many, bar 75%, and with 27 ideas it could be anywhere from 69% to 82%. So half doesn't let bad plays in; it misses about one good one in four.
- **Halving only practice's second look** (`confirm`) keeps 81% of the good ones (75% to 86%) for 27% fewer snaps. Not timed.
- **The matrix fails its bar.** By its fourth summer its table agrees with the truth 0.57 on half against 0.64 (bar: within 0.05; short in three leagues of four). The calls it picks still save 94% as much (bar 90%), but that swings from 77% to 102% by league. And in a league of 32's first summer, half leaves no snaps to try again what stood out.

**With the matrix off altogether** (#902, held for J), timed after those, one run each, four workers:

| | 12 teams | 32 teams |
|---|---|---|
| As it ships | 53 | 88 |
| Matrix off | 34 | 74 |
| Matrix off and practice on half | **18** | **40** |
| Classic, timed earlier | 10 | 36 |

**If J wants shorter summers, practice at half is the one to take:** it saves 19 to 22 seconds of the wait and costs new plays, not bad ones. It is `look` and `confirm` in `DEFAULT_HONEST`. Not played in whole leagues, so what fewer new plays do to scoring there isn't known.

**The proposed setup, timed (2027-01-01, build `8a0030ee`):** the matrix off and offenses acting on their film too, the rest as it ships. The same slowed browser, four workers worked out from each piece's own time, the average of two runs, in seconds:

| The wait | Classic | New, as it ships | Proposed |
|---|---|---|---|
| A summer, 12 teams, ten years old | 10 | 58 | **36** |
| A summer, 32 teams, its first | 34 | 87 | **62** |
| A new league's first week, 12 teams | 28 | 55 | 56 |
| A new league's first week, 32 teams | 39 | 75 | 73 |
| The same before its first game, one thread, 12 / 32 teams | 83 / 84 | 177 / 213 | 185 / 209 |
| An ordinary week, 12 teams, ten years old | 10 | not timed | 9 |

- **The proposed setup takes about a third off new's summers** and nothing off its first week. Its summers are still about 3.5 times classic's for 12 teams and under twice for 32; what is left is honest practice.
- **The first week is about twice classic's** because of the teams' trial of the game: 22 to 35 seconds, once, when a league is new or its rules change. Classic waits about 21 there too, to work out what points are worth.
- **Weeks after that:** the same in the aged league. In new leagues' first three weeks games took longer on the proposed setup (4.6 seconds each against 3.8 for 32 teams, 4.0 against 3.7 for 12). They are other games, and why wasn't looked into.
- Two runs of the same thing differed by up to 20%.

## An older season plays again by its own parts (2027-01-01, `src/league/learning/as_played.ts`)

- **Why:** a league saves only what it changed (`{ system: 'new' }`), so which parts are on is today's word. Once that moves (#866, #877), an older season made again would have been other games.
- **Kept:** the stored start of every season on `new` says all its parts (`SeasonSnapshot.learning`). Classic says nothing: it has none.
- **Read:** playing a season again, Make again, and going back to a week inside one all start from `worldOfSnapshot` or `asPlayed`. A part made since is off for a season from before it.
- **A new file started from an older season** has its weeks up to there as they were, then goes on by today's parts, as it does with every other switch. The league's own setting never changes.
- **Not covered: numbers inside a part** (say, how hard `weigh` leans). They aren't saved, as no number in a staff's head is, in classic either. Make again compares results and refuses rather than store other games. So once leagues play on `new`, a change that must leave old seasons playable is a new part or a switch, not a new number.
- **A year half one way, half the other** (an update in the middle of it, or a file started from a week of an older season and played on) can't be made again: Make again refuses it, as it does any season changed part-way.
- **A start that was thinned away** is reached by playing on from the nearest one kept, by that one's parts. With an update in between, Make again sees the results differ and refuses. A new file started there has nothing to check against, so its league may differ from the one you had; the same is true of every other switch.
- Starts stored before this (no live build had `new`) are played by today's parts.

## The default for new leagues (2027-01-01, `src/league/learning/made_on.ts`)

J, 2027-01-01, 01:57 ET: "New doesn't need to beat old across the board to merge - I just need to be able to roll back." The pull request that does it is held for his yes, by number.

- **Only the new-franchise screen asks** (`newLeague`, `src/client/franchise/new_league.ts`). Every league that exists stays on Classic until its owner switches it.
- **The Monthly Challenge stays on Classic:** everyone plays the same league and its answer is counted from the sim.
- **A league remembers what it was made on** (`extra.madeOn`), so its screens call that its standard: nothing is "bent" in a fresh league on New, and "Classic learning" is, if he picks it. Starting on New isn't listed as a change in the trends or the rulebook.
- **League setup:** Classic or New is no rule to study, so a league with nothing else changed goes to its draft without running the lab, and his pick stays through "Standard rules".
