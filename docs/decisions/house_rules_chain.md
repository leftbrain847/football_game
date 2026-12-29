# House rules: the chain

One of three versions of the house rules screen built on 2026-12-28; J picks one (branch `hb-chain`, not merged).

- **J, 2026-12-28:** "we want x resulting in y = z but I still want and available"; "maybe instead of that lead to it should be that caused".
- **The rule is a stack of cards:** what happens, what it caused (or what else happens), what the rule does. A number is changed on its card. Between two cards sits one switch: "and" or "that caused".
- **"That caused" only where the engine can judge it.** Today: one of the carrier's moves that caused a broken tackle (`JUDGED_PAIRS` in `src/client/sandbox/chain.ts`, the engine's `moveBeat`). Elsewhere it is struck out, and a tap says why; two cards in the wrong order can be swapped. A new pair the engine learns to judge is one row there.
- **Nothing new is saved for a rule.** The cards are read from the engine's own rule and written back, so rules saved before open as they are, a "that caused" rule included.
- **Practice snaps: 100, 300, 500 or 1,000** (`practiceSnaps` in the sandbox settings, `practiceSize` in `src/league/sandbox`). One number for all the rules: how many snaps the teams practice (each of the two runs, every season, exactly that many) and how many "Play … snaps" plays on the screen. 1,000 is the standard and is saved as nothing: such a league practices as before (1,000 twice the first season, 500 twice after, more for a rule that seldom pays).
