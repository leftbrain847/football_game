# Golden re-pins

- **Golden re-pins follow this rule** (J approved this rule, 2026-12-17; written 2026-12-17). It refines the queue rule in `docs/overnight/queue.md` (lines 17-18: a golden that moves because of a task is a BLOCKED item for J): an agent may draft a golden re-pin as its own high-risk PR, but J still merges it. The agent proposes a re-pin only when ALL four hold:
  - (a) **The change is one J asked for, AND the re-pin is its own high-risk PR, AND J approves its merge.** Being asked for the change is not consent to move a check.
  - (b) **An ablation proves the change explains every moved hash.** With the change disabled (its config switch, or the code path turned off), every hash returns exactly to its pinned value.
  - (c) **Only the hash kinds named in the task moved.** The task text, written by J, lists the kinds. The agent does not choose them. If the agent sees a kind not named, it stops and asks. A game-result hash moving when the task does not name it stops the agent.
  - (d) **The PR lists the evidence.** Old -> new for each hash, "Games changed: yes/no", the ablation output, and why each new value is correct for the change. A clean ablation shows the change causes the moves, not that the new values are right, so the PR must say why each new value is right.
- **Re-pins are always their own PR,** never folded into a feature PR.
- **Check game-result hashes and log hashes separately in every stepper game.** PLAY_LOG.engineVersion changes can move games hashes too (see `docs/decisions/ai_audibles.md` and `docs/decisions/side_tendency.md`), so a log-hash change is not evidence that game results stayed put.
- **Anything else goes to J**, not into a re-pin: drift that already existed before the change, a hash the change does not explain, or results moving when they should not.
- **Re-pin PRs stay high risk** (CLAUDE.md's high-risk list: they change a check) and get an independent review before merge.
- **Never** update a golden, hash, tuning or realism test to make a check pass outside this rule. The checks-are-never-gamed rule in CLAUDE.md still applies.
