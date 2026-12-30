# The kneel and the spike

J's queue, 2026-12-29 (lane KN): "Add both: a person calls them, computer teams use them by the clock rules they already have; clock, down and stats handled as in football."

## The plays (engine, 2026-12-30)

- **One snap each, set by a layer.** `clockPlaySnap(kind, config)` (`engine/src/sim/clockPlay.ts`) gives the layer and the play id (`kneel`, `spike`); laid last on a snap's config, that snap is the clock play whatever its inputs call. With no such layer (`clockPlays.call` null) nothing is read: every golden stands.
- **Nobody contests either.** The passer lines up under center, takes the snap, and the whistle comes 1.0 s later (kneel) or 0.7 s (spike). Nobody moves, no roll is spent, nothing can be fumbled. A defense that rushes a kneel gains nothing in football either.
- **The down:** used, both. On the last down the ball goes over. A kneel in his own end zone is a safety.
- **The clock:** a kneel takes 2 s of game time and the clock runs on; a spike takes 1 s and stops it. Both numbers are judged, not measured (`clockPlays.seconds`): nothing in the repo times one. Three kneels and the 40-second play clock run off about two minutes, as in football.
- **The stats:** a kneel is the passer's run for -1; a spike is an incomplete pass (an attempt).
- **House rules** see a kneel as a run and a spike as a pass thrown away.
