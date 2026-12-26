# Reading the game in front of you

- **Every league game, both units read what the other has shown in this game** (J, 2026-12-26: every feature must work in played, watched and simmed games, and a league with no human must react; "If x truly drives y and y truly drives a meaningful change to epa then x should be found and schemed for. Simplicity and self evident logic is its own antidote."). Before this, Smarter defense (`next.ad`, [decision](next_ad.md)) and Smarter offense (`next.ao`, [decision](next_offense.md)) were on in every league game's config and did nothing there: only the game screen called them, on snaps a person played.
- **Ships off; switching it on is its own PR.** One league switch gates the whole read: `DEFAULT_INGAME_CONFIG.enabled` (`src/league/adapt/ingame.ts`; a game can carry its own in `GameSimConfig.ingame`), false as shipped. Off, a league game keeps no film, leans on nothing and adds no layer, and every pin in `test/league/` stands untouched. On, game results change, so it is a golden re-pin ([goldens](goldens.md), its own high-risk PR): the `games` and `long` fingerprints and the stepper's `standard full length` move, nothing else (ablation: off, all three return to their pins). The diff is one line: `enabled: false` to `enabled: true` in `DEFAULT_INGAME_CONFIG`. Everything below describes the league with it on.
- **Where:** `src/league/adapt/ingame.ts` (pure glue to the engine's own functions), called from `plan()` in `src/league/match.ts`. The engine has no caller hook for either feature (`callOffense`, `callDefense` read neither), so a host has to call them; the league now does.
- **The state is the game's own film,** kept by the game run (`InGameFilm`, by the team with the ball): each offense's snaps as the other sideline saw them (`adSnapOf`: distance band, run or pass by depth, the play, the side, who it was thrown to, yards) and as its own coordinator did (`aoSnapOf`: the play, the coverage and blitz it met, yards, EPA; the same values `aoHistory` reads back from the play log, pinned by a test). `plan()` only reads it and the step writes it after the snap, so a peek, a live step and a straight step agree. Nothing is told the play or the call for the snap being chosen, and nothing carries over to the next game.
- **A tilt on the staff's own choice, not a second chooser.** A staff's weights come from the one adaptive chooser as before ([decision](one_adaptive_chooser.md)); the read re-weights them and the staff's own draw picks. With no film, or the switch off, the call is the one it would have made.
  - Defense (`adLean`, `callCounter`'s `lean`): the engine's read (`adRead`) of the offense's calls in spots like this one. `sure × maxSwap` of the decision (at most 65%) is re-weighted by e^(`perEpa` × the EPA each call saves against what is coming, `adSaves`), the rest stays the staff's. That is the engine's swap (`adCall`) with the staff's scheme and season film as the odds in place of its coordinator's. The package stays its own decision.
  - Offense (`aoStaffWeights`): the book at the chooser's weights (`staffBook`) through the engine's game-long caller (`aoWeights`: the coverages and blitzes shown, its own results today, its receivers against the men they would draw, set-ups, the opening script, shots, the two-minute drill, a late lead). It reads its men lined up against the usual coordinator's call, before the defense calls.
  - Then how the defense plays its call (`adPlayed`, the order `AdMemory.lineUp` uses on the screen): it keys on what it has read and shades to the side (`adLayer`), sends a man with the receiver the offense keeps throwing to (`adMen`), else shows one thing and plays another (`adLook`). A play-action snap carries the bite its runs have earned (`biteLayerOf`). All of it is layers on the row (`dim_layer`, after the design's and before an override's), so every row replays bit for bit.
- **A league defense leans in tenths** (`DEFAULT_INGAME_CONFIG.leanSteps` 10; a lean under half a step is none). The engine's lean is any amount, so nearly every snap had a layer of its own in the play log: a full standard game's log went from 61,436 characters to 101,924. In tenths the same layers repeat and it is 83,039. The call's tilt reads the film as it is.
- **Standard leagues** (no staffs) call through the engine's coordinators only, so they get the engine's own `adCall` and `aoCall` over them, and the same layers. `aoCall` draws for itself, so "calls changed" there counts a different draw too and says little.
- **By side of the ball, and a person's call is his own.** An offense reads unless a person picked its play, or the screen picked it (`theirPlay`: the screen's own Smarter offense, on a snap you defend with its switch on). A defense reads unless a person made its call, or it faces a snap a person plays (his play, inputs, layers or `against`): there the game screen's `AdMemory` reads him, from the snaps he played, and a second read would key twice. So with the screen's switch off the league's read stands on the computer's side, and their play does not move when you put your defense on the snap. Watched and simmed snaps of a game you play are the league's on both sides.
- **Off is the league before:** the league's own switch above, then `next.ad.enabled` and `next.ao.enabled`, one side of the ball each. With the league's off, or both features off, no film is kept and no read is made.
- **Left out, on purpose or for now:** the defense's "knows the spot" (`adSpotCall`: goal line, sticks, prevent, a late lead) replaces a call by a written rule, which is telling a staff what works; a staff's film by situation is where that should be found. The offense's check at the line against a loaded box (`aoChecks`) and the field goal as a half runs out (`aoKickNow`) are not wired into the league loop yet. Tries are not read (the screen leaves them out too).
- **Not found, told:** what a read is worth comes from the engine's two measured tables (`next.ad.learn.holds`, `next.ao.edge`), neutral players, not from the league's own film. What the offense has shown is counted; what holds it is looked up. The purer version would feed the game's counted calls into `callCounter`'s opponent mix and let each staff's own film (`<call>|<play>`) value them; it needs film a new league doesn't have, so it is the next step, not this one.

## Measured

`LONG=1 npx vitest run test/league/ingame.test.ts` (`test/league/ingame_measure.ts`), 2026-12-26.

- **Full league games** (15-minute quarters, every other Next feature on; per game, both teams together). Adaptive: 8 games of a small league one season in. Standard: 4 games. Eight games is a small sample: a game's points vary by about 14, so read a difference under about 10 points as nothing.

  | league | reads | points | yards | turnovers | snaps | offense calls changed | defense calls changed | keyed / man sent / disguised |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | adaptive | off | 54.3 | 783 | 3.75 | 139 | | | |
  | adaptive | both | 63.4 | 914 | 2.88 | 152 | 487 of 1,215 (40%) | 192 of 1,215 (16%) | 1,196 / 34 / 231 |
  | adaptive | defense only | 50.9 | 844 | 3.25 | 142 | | 161 of 1,137 (14%) | 1,119 / 25 / 212 |
  | adaptive | offense only | 70.4 | 986 | 3.50 | 149 | 486 of 1,190 (41%) | | |
  | standard | off | 37.5 | 643 | 3.25 | 132 | | | |
  | standard | both | 41.8 | 725 | 2.75 | 128 | (its own draw) | 93 of 511 (18%) | 500 / 23 / 124 |
  | standard | defense only | 36.8 | 662 | 2.00 | 131 | | 87 of 524 (17%) | 506 / 24 / 120 |
  | standard | offense only | 39.8 | 759 | 2.25 | 136 | (its own draw) | | |

  The offense's read is the bigger one: about 16 more points a game between two adaptive staffs with it alone, 9 with both. The defense's read alone takes 3 points off and gives up more yards, which is inside the noise: over a whole game against a staff that mixes its calls it has little to lean on. **League scoring goes up by about a sixth with both on**: that is a change to the league's level, not only to who wins.
- **An offense with one play in its book** (a new adaptive league, no season film, 7.5-minute quarters, 8 games, Smarter offense off; the home offense's snaps, the defense's read off to on). Standard error of a difference: about 0.5 yards and 0.11 EPA a snap.

  | every snap | snaps | yards a snap | EPA a snap | defense calls changed |
  | --- | --- | --- | --- | --- |
  | inside zone | 288, 294 | 4.52 to 3.39 | 0.083 to -0.071 | 78 of 294 |
  | power | 315, 229 | 3.59 to 2.78 | -0.056 to -0.188 | 63 of 229 |
  | slants | 313, 272 | 7.45 to 7.14 | 0.272 to 0.218 | 94 of 272 |
  | mesh | 341, 348 | 7.10 to 6.49 | 0.414 to 0.324 | 114 of 348 |
  | four verticals | 224, 224 | 4.02 to 2.63 | -0.168 to -0.357 | 61 of 224 |
  | play-action boot | 323, 280 | 5.25 to 2.53 | 0.003 to -0.316 | 152 of 280 |

  All six gain less. The boot, four verticals and inside zone are clear of the noise in yards; slants are not held (as on the game screen, [Smarter defense](next_ad.md)), and mesh and power are about one standard error.
- **A defense whose scheme is one coverage** (the same league and games, Smarter defense off; the away staff's scheme multiplies one coverage by 100,000, so the home offense met it on 92% to 100% of its snaps; the offense's read off to on).

  | shown | snaps | yards a snap | EPA a snap | turnovers | offense calls changed |
  | --- | --- | --- | --- | --- | --- |
  | Cover 3 | 280, 308 | 4.02 to 5.12 | -0.049 to 0.039 | 9 to 14 | 207 of 308 |
  | run blitz | 290, 296 | 4.87 to 5.84 | -0.022 to 0.132 | 7 to 9 | 200 of 296 |
  | Cover 1 | 310, 325 | 4.85 to 5.19 | -0.015 to 0.030 | 10 to 11 | 195 of 325 |
  | Quarters | 341, 343 | 5.15 to 6.20 | 0.164 to 0.264 | 5 to 7 | 247 of 343 |
  | Tampa 2 | 298, 294 | 5.89 to 5.37 | 0.185 to 0.086 | 4 to 9 | 182 of 294 |

  Four of five are beaten more, none by two standard errors on its own (together: +0.39 EPA a snap over the four, against -0.10). **Tampa 2 goes the wrong way,** and turnovers went up against all five (35 to 50): the read calls more passes. "Calls changed" is high because the caller's script, set-ups and repeats move a call before any coverage has been shown.
- **Cost:** a full standard game took 3.0 to 3.5 s with the reads off and on alike on the shared test machine (about 21 ms a snap; the reads add under 1). Its play log is 35% bigger (61,436 to 83,039 characters): the read layers.

## Corrections from the independent review (2026-12-26)

- **The offense's gain is mostly not from reading the defense.** Offense-only read, 8 adaptive games: 54.3 points a game off, 70.4 on, 64.3 with the coverage read removed (`next.ao.habitPull` 0). So about 10 of the 16 points come from the engine's receiver-against-defender tables (`next.ao.man`, `share`, `matchup.*`: rosters, not film) and the offense's own results that day; the coverage read is about 6, inside the noise. Those tables are a third told source beside `holds` and `edge`, and likely the largest.
- **Written rules are uneven.** The offense gets the script, shot, two-minute, milk, set-up and repeat rules through `aoWeights`; the defense's spot calls were left out as "told". Either both or neither.
- **A disguise cannot reach a league offense.** The film records the true call and the league never sets `AoView.look`, so `adLook` only moves men. Probably a net cost to the defense (guess).
- **Before switching on:** settle those three, copy the film handed out in `GameView.film`, record the switch in the log's game row, and widen the one-coverage test past its best case.
