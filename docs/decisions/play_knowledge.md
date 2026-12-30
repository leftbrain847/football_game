# How well a play is known, on both sides

From the hidden parts list (`surprise`, `execution`), 2026-12-30.

- **Surprise to Solved.** A defense's reactions to a play are scaled by how much film its staff has of it (`familiarity`, `src/league/adapt/staff.ts`): up to 35% slower for one it has never seen, up to 35% faster for one it knows cold, unchanged at about 40 snaps of film a team. The play's page (League › Plays) shows it as a meter; the picker in a league game puts "Surprise" or "Solved" on a card where it moves their reactions by more than 17%.
- **At every difficulty** (held for J, 2026-12-30). A level but All-Pro used to set defenders' reactions outright, so on Pro a pass nobody had seen and one they knew cold got the same ones. Now the level sets them for a play at even and their film goes on top (`withFilm`, `src/game/league_game.ts`), as in a simmed game.
- **Your team knows this play: 50%.** A pass a staff has just drawn, copied or been given is run a little slow with its turns a little off (`compileProgram`). The play's page, the designer and the picker ("50% learned") say how much. **A run is run as drawn from the first day**: being new only makes the staff call it less, and the page says that, not that it is run badly.
- Words and sizes: `src/league/adapt/know.ts`, from the functions a snap uses. `GameRun.knows` is the number the league's own snap reads.
- **Found on the way:** league defenses learn a play from simmed games only. A season game you play or watch puts no snaps on their film (`resultOf`, `src/league/myseason/played.ts`), so a play you keep for your own games stays a surprise for good. Left as it is; the page says so. J's call.
