# Game speed

- **Game speed** (J, 2026-12-04): 0.25×, 0.5×, 0.75× or 1× (`src/client/game_speed.ts`; the in-game gear sheet and Settings; localStorage `football-game.speed.v1`). It scales real time per sim tick in `screen.ts` (`speed()`), and the animation and camera dt with it, so feet stay planted; the snaps, ticks and results are the same at any speed. Client only: the engine, the league and simmed drives never see it.
