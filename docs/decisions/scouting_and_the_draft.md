# Scouting and the draft

- **Scouting and the draft** (2026-12-02): `src/franchise/scouting/` and `src/franchise/draft/` are pure; see `docs/scouting-design.md`. A prospect's `truth` (and a scout's `hidden`) never reach a screen: screens show `knowledgeOf(prospect, reports)`, folded from reports whose stated sd comes only from what the user knows (method, listed skill, school tier). Every report, rumour and pick is seeded from `deriveSeed(seed, label…)`.
