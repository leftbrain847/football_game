# Learning map: who decides what, from what

The short way into how coaches, defenses, players and front offices learn. **Ask from this page, and open only the code a section names.** It covers league games. Graphics, menus and quick games are left out.

Checked against the code at `23b4c2ead` on January 1, 2027. Every section says how: **run** (tried by running the code), **read** (the code was read), **part read** (the main path was read, not every branch).

**Keeping it true:** a pull request that changes one of these decisions changes its section too. If this page and the code disagree, the code is right: fix the page.

## The one-minute version

1. **Every snap is scored in expected points:** what the situation was worth after it, less before it (EPA).
2. **Calls are learned as averages.** A play, a coverage, a fourth-down choice: each has its snaps and its average EPA. Thin averages are pulled toward a wider one.
3. **Players are learned by a regression.** Every rating, height and weight at once, by position.
4. **The two never meet.** No play or coverage is picked by how good the men are. No player's value looks at the play or the coverage.
5. **One chooser makes the calls.** It starts from a written rule's odds, leans toward what the averages say, and always leaves some calls to the rule.

## What each decision can't see

| Decision | Blind to |
|---|---|
| [Play call](#1-play-call) | Who is on the field, how good the defense is |
| [Check at the line](#2-changes-at-the-line) | Anything past men in the box and men deep |
| [Hot routes and motion](#2-changes-at-the-line) | The defense's real call (only its look) |
| [Who the defense sends out](#3-defense-who-goes-on-the-field) | Backs and tight ends |
| [Coverage and blitz](#4-defense-coverage-and-blitz) | **The offense's formation** |
| [Reacting to the play](#5-defense-how-fast-it-reacts) | Nothing: **told the real play** |
| [Scheme](#6-defense-scheme) | Formation, blitzing, its own players |
| [Inventing plays](#7-inventing-plays) | Where a defense is weak |
| [Copying plays](#8-copying-and-dropping-plays) | Most of whether its players suit the play |
| [Fourth down](#9-fourth-down-tries-and-laterals) | Who is on the field |
| [Player value](#11-what-a-player-is-worth) | The play, the call, the opponent |
| [In-play choices](#13-what-players-choose-during-a-play) | Who he is up against, in his own record |

## How a choice is made (every call uses this)

`chooseWeights`, `src/league/adapt/choose.ts` (read)

- **Start:** a written rule's odds for each option.
- **Lean:** each option's odds × e^(trust × 10 × how much worse it is than the best, in EPA).
- **Floor:** about 8% of calls are made by the rule alone, so nothing is ever forgotten.
- **Thin film:** an option's average is pulled toward the average play by 60 snaps, and in one situation by 20.
- **A situation is only six boxes:** early or late down × short, medium or long to go (`situationOf`, `epa.ts`). Field position, score and clock aren't in it.
- **Styles differ by coach:** how far he trusts film, how much he explores, his run lean.
- **On New,** defenses lean three times as hard and need 200 snaps of a situation, not 20 (`weigh.ts`). Offenses don't, unless #914 goes in.

---

## Offense

### 1. Play call
`callProgram`, `playWeights`, `playPriors` in `adapt/staff.ts`; `playWeightsNow` in `adapt/ingame.ts` (read)

- **Sees:** down and distance box; each play's average EPA, overall and in that box; how well the team runs it; what this defense has called today.
- **Ignores:** who is on the field, on either side. Field position. Score and clock, except near the end of a half, when written clock rules weight the plays (`late.ts`).
- **Written, not learned:** the starting run and pass odds by distance.
- **Worth knowing:** run or pass isn't its own decision. It falls out of picking plays.

### 2. Changes at the line
`checkTo`, `shownLook` in `adapt/line.ts`; `audiblesOf` in `adapt/audible.ts`; `callFlip` in `adapt/flip.ts` (read)

- **The check:** counts men in the box and men deep, works out which calls line up that way, and may switch to another play from the same formation. Learned, and it never sees the real call. In simmed games no defense shows a disguise, and only a loaded box looks different from the rest, so mostly it goes by how often its film has each call (on Classic the whole league's film, so not this defense's habits), plus what this defense has called today.
- **Hot routes and motion:** small fixed chances, not learned. Since 2027-01-01 they go by what the check goes by, never the real call. (Before that they were told the real call, a shortcut from when they were built, before an offense could read a look.)
- **The better back:** on a two-back run he gets the ball half the time when he rates at least 3 points higher. Written, and the one place a rating touches a call.
- **Flipping a play:** learned by run or pass and by wide side or short side.

---

## Defense

### 3. Defense: who goes on the field
`callCounter` in `adapt/staff.ts`; `packageOptions` (run)

- **Sees:** how many wide receivers, and the distance. Each group's average EPA against that.
- **Starts from:** three receivers, nickel. Four or more, dime. Fewer, or short yardage, base.
- **Ignores:** backs and tight ends. A version that counts them exists (`learning/personnel.ts`). It didn't show that it helps, so it's off.

### 4. Defense: coverage and blitz
`callCounter`, `matchupWorth` (run)

- **Sees:** everything this opponent runs, by how often; each call's average against each of those plays; how each call does in that down and distance box; what the offense has run today.
- **Ignores: the formation.** Tested with a team that runs half slants from empty and half dives from a goal-line set. The defense had full film showing quarters stops the slants and the run blitz stops the dive. It changed who was on the field, but called quarters 68.9% of the time and the run blitz 11.5% **against both**.
- **So** it can know the answer and never know which question it is being asked.
- **Worth knowing:** the 15 plays every team starts with all use one formation (a back, a tight end, three receivers). Early on there is nothing to read. It starts to matter as coaches invent plays from other sets.

### 5. Defense: how fast it reacts
`familiarity`, `familiarityLayerOf` in `adapt/staff.ts` (read)

- **Sees:** how many times it has met **the exact play that was called**. The more it has, the faster its men react, up to 35% either way.
- **So** the play's identity does reach the defense, after the snap, as reaction speed. It never reaches the call.

### 6. Defense: scheme
`evolveSchemes`, `filmTarget` in `adapt/scheme.ts` (read)

- **What it is:** the starting odds for each coverage in section 4. Each summer it moves about a third of the way toward what held the offenses it faced, may copy a better defense, and drifts a little by chance.
- **Ignores:** formation, how many men blitz, and whether its own players suit it.

---

## The playbook and other calls

### 7. Inventing plays
Classic: `practiceScore`, `adaptOffseason` in `adapt/learn.ts`. New: `inventNew` in `learning/practice.ts`. Ideas: `ideaFrom` in `adapt/mutate.ts` (read)

- **Ideas** are random edits or crosses of the coach's better plays. They aren't aimed at a weakness. On New, up to half start from plays the matrix flagged, which ends if #902 goes in.
- **Classic's test:** 32 snaps against his own players, who call the engine's default defenses. Kept if it beats his best play of that kind by 0.1.
- **New's test:** the calls his offense really met from that personnel, then about 160 fresh snaps that alone decide.

### 8. Copying and dropping plays
`adaptOffseason`, `fits` in `adapt/learn.ts` (read)

- **Copies** up to two a summer, if the play has enough film and beats his middle play of that kind by 0.05.
- **Fit** checks only that he has enough backs and tight ends, and fast enough receivers for a deep ball.
- **Drops** the worst by film once past 20 plays.

### 9. Fourth down, tries and laterals
`callFourth`, `callTry`, `callLateral` in `adapt/decisions.ts` (part read)

- **Fourth down** is the one call that sees field position, score and clock. It is valued by the chance of winning, then moved by what has worked.
- **Ignores:** who is on the field.

### 10. The end of a half
`adapt/late.ts` (part read). **Written rules, not learned:** hurry-up, running out the clock, kneeling, spiking.

---

## Players

### 11. What a player is worth
`learnUsage`, `ratingFit` in `usage/learn.ts`; `usageModel` in `usage/model.ts` (part read)

- **This is where big bodies are found, or not.** Each man's snaps are compared with his team's snaps without him. What his ratings don't explain is then regressed on **every rating, height and weight at once**, by position. Nobody tells it which should matter.
- **Hard to fool:** it needs at least 12 men at a position, and an effect of at least 2.5 times its own error.
- **Ignores:** the play, the coverage, the down and who he faced. So it can't learn "heavy backs help on dives."
- **Feeds:** depth charts, the draft, free agency, re-signing and trades. **Never** a play call.
- **Ball carriers** also have a simpler record by weight (`prefs.ts`), which counts twice on Classic and once on New.

### 12. Depth chart and resting starters
`usageScore`, `teamMoves` in `usage/depth.ts`; `inSeasonDepth` in `usage/inseason.ts`; `learnedRotation` in `usage/model.ts` (part read)

- **Sees:** ratings plus section 11, and a man's own film at that spot. May try him at another position.
- **Ignores:** which plays the team runs.

### 13. What players choose during a play
`DECISIONS` in `engine/src/sim/learning.ts` (part read)

- **Covers:** jukes and trucks, scrambling, throwing it away, touch or bullet, the back's lane, pass-rush moves, tackling style and more.
- **Learns from** his own record of each option, plus the league's at his position. The Players slider sets how much of the league's.
- **Ignores, in that record:** who he did it against.

---

## Whose film counts
`learning/film.ts` (part read)

- **Classic:** every coach studies every game in the league. His own count double.
- **New:** the Coaches slider. 0 is his own side only, 1.0 both sides of his own games, 2.0 the whole league.
- **Either way,** old film counts half each year, or 15% after a rule change.

## Not on this page yet

- **Learned Oklahoma** (docs/decisions/learned_matchups.md): a one-on-one drill where both men decide from learned values. It touches no game, league or franchise.
- **The learned lab** (off in the live game; docs/learned_how.md, docs/learned_stages.md): six such drills and a play test. In a play the back is paid for his job only if he crosses the line at the gap the call gave him; a man paid only for his job tells his options apart three times finer than one paid in EPA.

The sections above cover how plays and defenses are called, and how players are valued. These also decide things in a league. They are listed from the notes at the top of each file; **nobody has checked them for this page.**

| Area | Where to look | What its notes say |
|---|---|---|
| Reading the game at hand | `adapt/ingame.ts` | Both sides blend today's calls into what they expect. Sections 1 and 4 only mention it |
| How fast each side adapts | `adapt/speed.ts` | One number a side that scales most of the learning above |
| Practice after a rule change | `src/league/trait_practice.ts` | Practice games where every trait is moved up or down, to find what a new rule rewards |
| Whole defenses that evolve | `adapt/defense_evo.ts` | Built, off |
| Defensive ideas aimed at weak spots | `adapt/defense_learn.ts`, `defense_ideas.ts` | Built; the ideas are off |
| Draft boards | `src/franchise/draft/board.ts` | The trade value of a player, his need and his role, plus noise |
| Trades | `src/franchise/trade/evaluate.ts` | Written rules on top of player value |
| Contracts | `src/league/mind/stay.ts` | Written reasons: years here, winning, the job, money |
| Growth and decline | `src/league/develop.ts` | Seeded, by age and potential |
| Coaching careers | `src/league/mind/coaching.ts` | Judged each season on results against other teams |

## If one model replaced this

One table, a row a snap. What the play log holds for each snap (`PLAY_COLUMNS`, `src/league/playlog.ts`):

| | Columns |
|---|---|
| **Before the snap** (can be used to make a call) | Down, distance, field position, score, clock, the play, the defensive call, all 22 men with ratings and size |
| **After it** (can only explain a result) | Who was thrown to, how deep, the gap to the nearest defender, time to throw, who got pressure, yards before contact |
| **Result** | EPA, yards |
| **Not in the row yet** | Formation as its own column (it's inside the play), how far left or right the throw went, where a run crossed the line |

Left and right do exist in one place: each defense's season heat map of throws against it (`adapt/landing.ts`), added up by area and not kept by snap.

**What it would have to cover:** sections 1, 3, 4 and 6 are the same question from two sides: what is this play worth against this call, with these men? Section 11 is that question about the men. Inventing (7) still needs something to draw ideas, which the model could then judge. Written rules (10) can stay.
