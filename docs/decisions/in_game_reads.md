# Reading the game in front of you

- **Every league game, both units read what the other has called in this game** (J, 2026-12-26: every feature must work in played, watched and simmed games, and a league with no human must react; "If x truly drives y and y truly drives a meaningful change to epa then x should be found and schemed for. Simplicity and self evident logic is its own antidote.").
- **Found, not told** (J's rule: nothing is told what works; it is found from film). The game's own counted film moves a staff's estimate of what the opponent will do now, and the staff's OWN film of what beats what (`TeamStaff.defense`, `<call>|<play>`: the league's real snaps) decides what to do about it, through the one adaptive chooser ([decision](one_adaptive_chooser.md)). No engine table says what a read is worth and no written rule makes a call. This replaces the first version (#522, below), which looked a read's worth up in the engine's tables.
- **On since 2026-12-27** (J: everything switched on; the same switch-on as every attribute evaluated at bar 2.5, [decision](every_attribute_evaluated.md)). `DEFAULT_INGAME_CONFIG.enabled` (`src/league/adapt/ingame.ts`; a game can carry its own in `GameSimConfig.ingame`) is true as shipped. Off, a league game keeps no film and reads nothing: it is the league before. Re-pinned with that switch-on ([goldens](goldens.md)): `games` `c49145cdef231acaa0a10e8d9c621cac` to `253f1b853864528aaf2621572f89eeea`, `long` `4d38c23887063f59a0d46c20bdf3849d` to `b978859c0d6254040df91e558c5aa6a4` (with the read alone on and the attribute switches off, `long` measured `00b5b8003ca37bd71fa7b28ea7bd70a2` on 2026-12-26), `PLAY_LOG.engineVersion` `d76b168a-c49145cd` to `d76b168a-253f1b85`, and the stepper's five adaptive results (its six standard results stand; every log hash moved with the stamp). Ablation: the five defaults off (this one and the four usage switches) return every pin to its previous value. Everything below describes the league with it on.
- **The film** is the game run's (`InGameFilm`, by the team with the ball): one line a scrimmage snap, `[situation, play, call]` (`situationOf`: early or late downs × the distance band, the key a staff's season film uses; the play's id; `callKey`: coverage and rushers), whoever called them. `plan()` only reads it and the step writes it after the snap, so a peek, a live step and a straight step agree. Nothing is told the play or the call for the snap being chosen, and nothing carries over to the next game. `GameView.film` hands out a frozen copy.
- **The estimate** (`tendencyNow`): season film and today's counts, weighted by counts.
  - `overall[x] = (seasonSnaps × season share of x + times x was called today) / (seasonSnaps + snaps today)`
  - `now[x] = (sitSnaps × overall[x] + times x was called today in this situation) / (sitSnaps + snaps today in it)`
  - `seasonSnaps` 60 and `sitSnaps` 20 are the chooser's own `priorSnaps` and `sitPriorSnaps` (`InGameConfig` takes them from `DEFAULT_ADAPTIVE_CONFIG`): the shrinkage a staff's film gets everywhere else, not numbers tuned for this. No film of this game: no read, the call it would have made.
- **One mechanism, both sides.**
  - Defense (`mixNow`, into `callCounter`'s new last argument): the opponent mix its chooser already weighs (`GameStaff.opponentMix`, the season's film; with none, the plays on its own film) becomes that mix blended with the plays this offense has run today. Same values, same chooser, same draw.
  - Offense (`playWeightsNow`, `playEdges`, into `playWeights`' new `plus`): the offensive chooser had no opponent term before this (it valued a play by its own film in the situation only). Each play's value now gains Σ over calls of (share now − the share the league usually makes, from the staff's film) × (the play's EPA against that call − its EPA over every call), the play-against-call cell shrunk toward the play's mean as `callCounter` shrinks it toward the call's. The season side of the blend is the league's usual calls: the tape keeps no call mix by team.
  - Both are valued from the same table, shrunk by the same numbers, weighed by the same chooser with the staff's own trust.
- **A staff with no film is not moved** (pinned by a test, which holds one game between staffs with no film at all: no call moves and the result is the game with the read off). That is not a whole first season: a season's own film reaches the staffs as it is played (`withSeasonFilm`, `src/league/adapt/learn.ts`, `inSeasonFilm: 1`: `staff.defense` holds the season's snaps so far from week 2), so the read moves calls from the second week of a new league's first season. And **a standard league (no staffs) reads nothing**: on is off there, bit for bit, log and all. That is the cost of "found": there is nothing found to scheme with until there is film.
- **Written rules: neither side.** The first version gave the offense the engine caller's script, shot, two-minute, late-lead, set-up and repeat rules and kept the defense's spot calls (`adSpotCall`) out. The staff chooser has no equivalent of any of them (it has situations, early or late × distance, and nothing about the clock, the score, the last call or the opening drive), so all are out of the league path, as the defense's spot calls still are. Where a clock or score rule should come from is a staff's film by such a situation, which does not exist yet.
- **No layers; disguise is left out.** The first version also changed how a defense played its call (a key and a shade, a man sent with the favourite receiver, a disguise) and gave a play-action fake the bite its runs had earned, as engine layers with engine amounts. None is found from film, and the disguise only moved men (the offense's film recorded the true call and nothing showed it the false look). All are out of the league path; a read moves the call and nothing else, so a game's log is no bigger and holds no new kind of layer. An honest disguise needs the offense to choose from the shown look before the snap and file the true call after; the league offense has no pre-snap read of a call today (its audibles see the true call), so that is a feature of its own.
- **By side of the ball, and a person's call is his own.** An offense reads unless a person picked its play, or the screen picked it (`theirPlay`). A defense reads unless a person made its call, or it faces a snap a person plays (his play, inputs, layers or `against`): there the game screen's own Smarter defense reads him, and one read is enough. Every scrimmage snap goes on the film whoever called it. Tries are not read.
- **Switches:** the league's own, then one a side: `next.ad.enabled` (the defense reads), `next.ao.enabled` (the offense reads). The game screen's Smarter defense and Smarter offense on snaps a person plays, and the engine's quick game, are untouched (the glue the screen's Smarter offense uses lives with it, `src/game/next/ao_calls.ts`).
- **The log's game row keeps the read's settings** (`DimGame.ingame`) on a game some unit read in, so the game can be simulated again from the row (pinned by a test). Absent when nothing read, so a log with the switch off, or a standard league's, is byte for byte what it was. **Absent means off, never "the default"** (2026-12-27, when the default went on): a log written before then has no `ingame`, so a game simulated again from its row runs with the read off (`ingameOfRow`). A season played again from its snapshot goes the same way: `snapshotOf` always writes `config.game.ingame`, and a snapshot without it (taken before the default went on) is played again with the read off (`configOfSnapshot`, `src/league/store/season_log.ts`, used by every re-sim from a snapshot: `regenerateSeason`, recall, rewind; `test/league/store.test.ts`). Such a snapshot is also from another `PLAY_LOG.engineVersion`, which a re-sim refuses unless told otherwise.

## Measured

`LONG=1 npx vitest run test/league/ingame.test.ts` (`test/league/ingame_measure.ts`), 2026-12-26, the small test league one season in (its staffs hold one short season of film: about 100 snaps of each opponent's mix).

- **Full league games** (15-minute quarters, every other Next feature on; 16 games, per game, both teams together). A game's points vary by about 14, so the standard error of a difference of two 16-game means is about 5 points: nothing here is clear of it.

  | league | reads | points | yards | turnovers | snaps | EPA | offense calls changed | defense calls changed |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | adaptive | off | 54.4 | 823 | 3.69 | 141 | 27.5 | | |
  | adaptive | both | 55.0 | 828 | 2.94 | 144 | 24.6 | 261 of 2,265 (12%) | 519 of 2,265 (23%) |
  | adaptive | defense only | 56.8 | 869 | 3.25 | 145 | 30.3 | | 476 of 2,280 (21%) |
  | adaptive | offense only | 53.8 | 838 | 2.88 | 144 | 28.4 | 263 of 2,267 (12%) | |
  | standard | off | 39.06 | 650.56 | 2.63 | 130.63 | 9.46 | | |
  | standard | both, or either | 39.06 | 650.56 | 2.63 | 130.63 | 9.46 | none | none |

  **No scoring shift, one-sided or otherwise:** +0.6 points a game with both on (the first version: +9, and +16 with the offense's alone). The defense's read alone is +2.4 points and the offense's alone −0.6: both the wrong sign for the side reading and both well inside the noise. Between two staffs that mix their calls, with one short season of film, **the honest read changes a fifth of the defense's calls and an eighth of the offense's and does nothing measurable to the score.** A standard league is identical on and off.
- **An offense with one play in its book** (7.5-minute quarters, 8 games; the home offense's snaps; the defense's read off to on). "Film": what the defense's own film says the calls it made allow against that play, EPA a snap (lower: it called what its film says holds the play). Standard error of a difference: about 0.5 yards and 0.11 EPA a snap.

  | every snap | snaps | film | yards a snap | EPA a snap | defense calls changed |
  | --- | --- | --- | --- | --- | --- |
  | inside zone | 324, 324 | -0.033 to -0.040 | 6.08 to 5.32 | 0.280 to 0.250 | 34 of 316 |
  | power | 308, 332 | -0.023 to -0.040 | 5.26 to 4.71 | 0.197 to 0.076 | 92 of 324 |
  | slants | 323, 322 | 0.116 to 0.016 | 9.14 to 7.73 | 0.457 to 0.305 | 174 of 314 |
  | mesh | 328, 350 | 0.128 to 0.105 | 7.69 to 7.02 | 0.483 to 0.426 | 149 of 342 |
  | four verticals | 261, 284 | 0.013 to -0.001 | 5.02 to 5.58 | -0.024 to 0.057 | 76 of 276 |
  | play-action boot | 354, 375 | -0.028 to -0.048 | 6.58 to 5.20 | 0.236 to 0.003 | 129 of 367 |

  The film moved the right way for all six, and five of six gained less (slants by 1.4 yards and the boot by 1.4 yards and 0.23 EPA a snap are the two clear of two standard errors in yards or EPA; **four verticals went the wrong way**, inside the noise). Together: −0.085 EPA a snap over the six, about two standard errors. A real habit is found and schemed for, modestly.
- **A defense whose scheme is one coverage** (the same games; the away staff's scheme multiplies one coverage by 100,000; the offense's read off to on). "Film": what the offense's own film says the plays it called make against that coverage, EPA a snap (higher: it called what its film says beats it).

  | shown | share of snaps | snaps | film | yards a snap | EPA a snap | offense calls changed |
  | --- | --- | --- | --- | --- | --- | --- |
  | Cover 3 | 100% | 377, 318 | 0.193 to 0.264 | 7.09 to 7.28 | 0.392 to 0.379 | 69 of 310 |
  | run blitz | 100% | 324, 306 | 0.030 to 0.036 | 7.42 to 7.01 | 0.439 to 0.359 | 52 of 298 |
  | Cover 1 | 100% | 378, 354 | 0.114 to 0.124 | 6.20 to 6.54 | 0.274 to 0.280 | 52 of 346 |
  | Quarters | 92% | 355, 360 | 0.082 to 0.089 | 7.05 to 7.22 | 0.411 to 0.391 | 57 of 352 |
  | Tampa 2 | 93% | 349, 336 | 0.059 to 0.065 | 5.75 to 5.97 | 0.198 to 0.218 | 45 of 328 |

  The offense called what its film says beats each of the five, a little more. **On the field it did nothing measurable:** EPA a snap up against two (Cover 1, Tampa 2), down against three, mean −0.02, every one inside one standard error. (The first version's one test here was the run blitz, its best case; with the honest read the run blitz is the worst of the five.)
- **Why so little (a guess, not measured):** the film is one short season, so a play's cell against one call is thin and shrunk most of the way to the play's mean; the chooser then moves only as far as that small difference says. A league with more seasons of film should read more, and a defense reading a one-play offense already does. No strength was added to make it show.
- **Cost:** not re-measured for speed. The read adds no layer, so a game's log is the size it was with the read off (the first version's was 35% bigger).

## What the tests assert

`test/league/ingame.test.ts`: the blend by hand; no film of the game, or a staff with no film, is the call it would have made; the same film moves a defense toward the call its film says holds a play and an offense toward the play its film says beats a call, more the more is shown; adaptive games with the reads on replay bit for bit, peeked and live equal straight, and the film is what the log says was played; a standard league and a new league are unmoved; an override with only inputs, only layers, or `against`; the frozen film; the game row re-simulates. The habit tests assert the mechanism over all six plays and all five coverages (the calls made are ones the staff's own film rates better against the habit), not the scoreboard: what came of it on the field is the table above.

## Not done, on purpose or for now

- Today's RESULTS are not counted, only today's calls: a play that keeps working today is not valued more for it until the season's film has it. That would be the same found-from-film rule and is the likeliest next step.
- The side of a call: a defense already leans on an offense's season side record (`sideLeanLayer`); today's sides are not added to it yet.
- A staff's film by clock and score (what the engine's two-minute and late-lead rules told).
- An honest disguise (above), and the offense's check at the line and the field goal as a half runs out: since 2026-12-26 the league has its own, behind two switches that ship off ([league_checks](league_checks.md)).

## The first version (#522) and its review

- It read through the engine's Smarter defense and Smarter offense: a read's worth came from `next.ad.learn.holds`, `next.ao.edge` and the receiver-against-defender tables (`next.ao.man`, `share`, `matchup.*`), with the engine caller's written rules on offense and layers on defense. Measured then (8 adaptive games): 54.3 points a game off, 63.4 with both, 50.9 defense only, 70.4 offense only.
- The independent review (2026-12-26): about 10 of the offense's 16 points came from the receiver-against-defender tables (rosters, not film) and the coverage read was about 6, inside the noise; the written rules were uneven; a disguise could not reach a league offense; `GameView.film` handed out live arrays; the log's game row did not record the switch; the one-coverage test was its best case. All six are answered above.
