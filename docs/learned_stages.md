# Trained minds: the file and the trainer

For the lanes that build a drill. How to add a drill: [decisions/learned_drills.md](decisions/learned_drills.md). Code: `src/game/learned/training.ts`, `tools/learned/train_stages.ts`.

- **One training run covers every goal and every assignment setting.** The goal and his share are both things he sees. `lessonAt` gives each rep its goal and both men's settings: every goal with every pair, over and over; from rep 5,000 every other rep is any situation. "Off" isn't trained: it pays nothing, so he stands.
- **The file:** `src/game/learned/trained/<drill id>.json`. Both men at 100, 1,000, 5,000 and 20,000 reps, one byte a weight, about 57 KB for Oklahoma. Nothing for 0: an empty mind is made, never loaded. Point the drill at it: `trained: () => import('../trained/<drill id>.json')`.
- **Change what a man sees, or his options or their order, and you must train again.** A test fails until you do. Settle both before the long run.

## Training yours
1. Bundle (from the repo's root):
   `npx esbuild tools/learned/train_stages.ts --bundle --platform=node --format=esm --outfile=dist/train_stages.mjs --alias:3d_engine=./vendor/3d_engine`
2. One seed a core: `node dist/train_stages.mjs train <drill id> 1`, then 2 and 3. It saves every 500 reps and carries on if stopped.
3. `node dist/train_stages.mjs table <drill id> 1 2 3`: every stage against every stage, the empty man included, with the minds as they ship. Put it under "Results" in your PR. Read down a column, not along the diagonal: when both men learn, a flat diagonal is not "nothing learned".
4. `node dist/train_stages.mjs write <drill id> 1`, and commit the file with the drill.
