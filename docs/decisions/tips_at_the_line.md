# Moves to try at the line

- **From the hidden parts list** (`docs/hidden_parts.json`, "On the field with the ball"; J put it first for lane H4 on 2026-12-30): "hints that stay until a move has been used once instead of only three plays".
- After your first few plays, the help line before a snap names one move you have never used: on a pass, a run, or on defense (`src/game/next/tips.ts`, `TIPS`). Used once, it is never said again. Left alone, it gives way to the next after 3 snaps (`TIPS.turn`) and comes round again.
- **At the line, not during the play:** you can read there; nobody reads a sentence with the ball in his hands. What a play already says while it runs is unchanged.
- **What counts as used** is read off what the engine did, not the press: a juke it ignored doesn't count, and looking a zone off counts only when it fooled someone near where the ball is going.
- Someone who threw a pass in an earlier game no longer gets "Tap HIKE, then tap the field" on the first three plays of every game.
- Kept on the device (`football-game.tips.v1`). "Moves to try" in Settings and the game's ⚙ turns it off. Never in Learn to play, a drill, a rep or while watching.
- What their defense is sitting on still comes first on the line.
- "Looked him off!" pops when a throw goes the other way from your drift and a zone defender near where the ball is going was fooled by it (`lookedOff`), so the move says when it worked.
