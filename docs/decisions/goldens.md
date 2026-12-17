# Golden re-pins

- **Golden re-pins follow this rule** (J approved this rule, 2026-12-17; written 2026-12-17): an agent may re-pin golden hashes without asking only when ALL four hold:
  - (a) **J asked for the change.** The change itself is one J requested, not one the agent chose.
  - (b) **An ablation proves the change explains every moved hash.** With the change disabled (its config switch, or the code path turned off), every hash returns exactly to its pinned value.
  - (c) **Only the kinds of hash the task expects moved.** For example, a log-shape change may move only log hashes. A game-result hash moving stops the agent.
  - (d) **The PR lists the evidence.** Old -> new for each hash, whether game results changed, and the ablation output.
- **Anything else goes to J**, not into a re-pin: drift that already existed before the change, a hash the change does not explain, or results moving when they should not.
- **Re-pin PRs stay high risk** (CLAUDE.md's high-risk list: they change a check) and get an independent review before merge.
- **Never** update a golden, hash, tuning or realism test to make a check pass outside this rule. The checks-are-never-gamed rule in CLAUDE.md still applies.
