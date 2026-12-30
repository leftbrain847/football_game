# The kneel and the spike

J's queue, 2026-12-29 (lane KN): "Add both: a person calls them, computer teams use them by the clock rules they already have; clock, down and stats handled as in football."

## The plays (engine, 2026-12-30)

- **One snap each, set by a layer.** `clockPlaySnap(kind, config)` (`engine/src/sim/clockPlay.ts`) gives the layer and the play id (`kneel`, `spike`); laid last on a snap's config, that snap is the clock play whatever its inputs call. With no such layer (`clockPlays.call` null) nothing is read: every golden stands.
- **Nobody contests either.** The passer lines up under center, takes the snap, and the whistle comes 1.0 s later (kneel) or 0.7 s (spike). Nobody moves, no roll is spent, nothing can be fumbled. A defense that rushes a kneel gains nothing in football either.
- **The down:** used, both. On the last down the ball goes over. A kneel in his own end zone is a safety.
- **The clock:** a kneel takes 2 s of game time and the clock runs on; a spike takes 1 s and stops it. Both numbers are judged, not measured (`clockPlays.seconds`): nothing in the repo times one. Three kneels and the 40-second play clock run off about two minutes, as in football.
- **The stats:** a kneel is the passer's run for -1; a spike is an incomplete pass (an attempt).
- **House rules** see a kneel as a run and a spike as a pass thrown away.

## Computer teams (league games, on as shipped once J says so by PR number)

`LateConfig.clockPlays` (`src/league/adapt/late.ts`, `DEFAULT_LATE_CLOCK_PLAYS`; absent or `enabled: false`: the league before, bit for bit; a season saved or a game logged before it says neither and re-simulates without). Every rule reads the clock and the score as they stand; nothing is learned, and it says so, like the rest of the end of a half ([league_checks](league_checks.md)).

- **Kneeling out a win:** ahead in the second half, a team kneels as soon as kneeling alone runs the game out (`kneelsToEnd`: the kneels played out on the engine's own clock, with the two-minute warning and the defense's timeouts used the worst way they can be, spent at once or kept). So a team that starts kneeling never gives the ball back. It never kneels into a safety.
- **Before halftime:** backed up and in no drill, it kneels when one kneel ends the half (`halfKneels`).
- **The spike:** out of timeouts, a kick it wants in range (the engine's own test: likely enough, and three points help), and no time for another play and a hurried snap after it (`playSeconds` 6 + `hurrySeconds` 8 + `kickSeconds` 2 = 16 s). Clock running: spike, then kick. Clock stopped, last down, or under 3 seconds: kick at once. The sooner kick is a change of its own: before, a team with 10 to 16 seconds and no timeouts ran a play, was tackled in bounds and watched the half end.
- **In this game a spike is worth no more than the kick it sets up.** A kicking team can kick with the clock running here (in football it needs time to run on), so the spike costs a second and a down and buys nothing the kick at once would not. It is there because it is football. The points are in the sooner kick.
- **House rules:** with any rule on, the kneel (on every down it will take) or the spike is played and ruled on first; if a rule would fire, no team kneels, and it kicks at once instead of spiking.
- **On no film:** neither is anybody's play, so no staff learns from it, and it is no sample of what a spot or a score is worth; the box score, the log and the replay have it. Its row's play id is `kneel` or `spike` (an engine play, no program).
- **Nor practiced or measured:** teams practicing a rule change (`trait_practice.ts`) and the ratings measured on league snaps (`adjusted/measure.ts`) pass over them. With them counted, a league learned nothing from a truck rule it used to learn from. Passed over, a hurdle rule is learned in 14 of 16 leagues, against 15 of 16 with the switch off.
- **A person's own:** `SnapOverride.clockPlay` on his ball, whatever the switch.

**What each is worth** (480 league games with 5-minute quarters, half with staffs and half without; each played with the switch on and off to the first snap that differs, then both to the end; the team's points less the other's to the end of the half, plus or minus one standard error):

| First difference | Games | On | Off | Difference | Games won, on / off |
| --- | --- | --- | --- | --- | --- |
| Kneeling out a win | 153 | 0.00 | +0.55 | -0.55 ± 0.15 | 100% / 100% |
| Kneeling to halftime | 125 | -0.05 | -0.11 | +0.06 ± 0.07 | |
| Spike, then the kick | 134 | +2.40 | +2.31 | +0.08 ± 0.18 | 56% / 61% (not a real difference at this size) |
| The kick at once | 26 | +2.50 | +1.77 | +0.73 ± 0.56 | |

- So it is the look of a real finish more than a stronger team. No team that could kneel out lost its game either way in 153 tries: the fumble it guards against is rarer than that. Kneeling costs the winner the half point a game it used to pile on.
- The spike and the sooner kick are level or a little better; neither is proven at this size.
