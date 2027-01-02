# Trained minds: the stage file and the trainer

For the drill lanes (R1 to R5), RS and RF, 2027-01-02. Code: `src/game/learned/stages.ts` (format), `tools/learned/train_stages.ts` (trainer).

## The file
One JSON a matchup: `src/game/learned/stages/<matchup id>.json`. Both men at 100, 1,000, 5,000 and 20,000 reps. Nothing for 0: an empty mind is made, never loaded. One byte a weight, each row of weights with its own scale.

- `readStages(json, matchupId, { side: { inputs, options } })` gives `{ reps, nets }[]`, or **null** when the file is broken or the drill has changed since (how many things he sees, or his options or their order). Null means "no trained mind": say so on the screen.
- **So: change what a man sees or can do, and you must train again.** Settle both before the long run.
- `STAGE_REPS` and `SHARES` are the two dials' values. Use them, don't retype them.

## One mind covers every goal and every assignment setting
The goal and the share of his pay that comes from his job are both things he sees, so there is one training run a seed, not one a setting. `lessonAt(rep, goals, sides)` gives each rep's goal and each man's share: every goal with every pair of shares, over and over; from rep 5,000 every other rep is any situation. Assignment "off" is not trained: he is paid nothing and stands.

## Training a matchup
1. Add one entry to `tools/learned/drills.ts` (the `Trainee` type says what it needs).
2. Bundle, then one seed a core: `train <id> 1`, `train <id> 2`, `train <id> 3`. It saves every 500 reps and carries on if stopped.
3. `table <id> 1 2 3`: every stage against every stage, the empty man included. Read down a column, not along the diagonal: when both men learn, a flat diagonal is not "nothing learned".
4. `write <id> 1` makes the file. Commit it with the drill.
