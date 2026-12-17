# Golden re-pins

- **J's decision (2026-12-17 15:29): auto re-pin.** An agent may re-pin golden hashes and merge its own re-pin PR without waiting for J, when ALL of these hold:
  - (a) **The change is one J asked for.** The PR body quotes the J message that asked for the change.
  - (b) **An ablation proves the change explains every moved hash.** With the change disabled, every moved hash returns exactly to its pin.
  - (c) **Only the hash kinds named in the task text moved.** A game-result hash that moves and that the task did not name stops the agent: it writes `docs/overnight/questions_for_j.md` and does not re-pin.
  - (d) **The PR lists the evidence:** old -> new per hash, whether game results changed, the ablation, and why each new value is right.
  - (e) **The re-pin is its own PR,** never folded into a feature PR.
  - (f) **An independent review (a fresh agent) passes before merge.**
- **Anything that does not meet all of these** goes to `docs/overnight/questions_for_j.md`, and the agent continues other work.
- **Never** update a golden, hash, tuning or realism test to make a check pass outside this rule. The checks-are-never-gamed rule in CLAUDE.md still applies.
