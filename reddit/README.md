# Breaking Football on Reddit (Devvit Web)

The Daily Gauntlet alone, as its own Reddit daily game: draft five players, then 40 levels, each bending three rules and asking for a first down or a touchdown. 5 lives for the whole run; your deepest level today is your score on the post's leaderboard.

- Game page: built from this repo's source by `scripts/build_game.mjs` (entry `../gauntlet_only/`), copied to `public/game.html` + `public/assets/`.
- Server (`src/server/`): the daily post (menu item, app install, 05:05 UTC scheduler) and the leaderboard (`/api/score`, `/api/board`, Redis sorted set per day).
- `public/splash.html`: the post's card with today's board and Play.

## Run
`npm ci && npm run deploy` (needs `devvit login` once; on a phone use `npm run login:phone`).

## Test
`npm test`

## Known gap
Scores are what the client reports (checked: 0–40, whole, near today). A run carries its seeds and inputs, so the server could re-sim it to verify; not done yet.
