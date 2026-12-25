# The game's name

- **Breaking Football** (J, 2026-12-25: "Call it breaking football"). It is the title on the page, in the app config and on the installed app. Three web searches that day found nothing else by that exact name; that is not a trademark search.
- **What keeps the old name, on purpose:** the app's id (`football-game`: saves, storage keys and the host route hang on it), the repo, the frozen first-day snapshot (`snapshots/2026-12-02 - Football Game.html`), and the living version's file (`live/Football Game.html`). The homepage finds the living version by the first snapshot's name, so `demo/live.mjs` names the file after that snapshot and titles the page with the new name. Renaming the file needs the index changed first.
- **A mode shares the name:** the Reddit gauntlet's "Breaking Football" (`src/league/gauntlet/config.ts`). Left as it is until J says otherwise.
- **The homepage tile still says "Football Game"** until the index sets `sprint_titles: {football_game: Breaking Football}` (the tile's name comes from the snapshot's project name otherwise). The opened page shows the new title after the next Live page PR.
- **Never take a second day snapshot** (the daily-build rule already forbids it): it would be named after the new title and the index would see a second project.
