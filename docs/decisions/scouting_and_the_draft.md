# Scouting and the draft
- **Hidden truth, B3-b** (J, 2026-12-18 01:00, in chat): "option (a), blank dev curve and traits for pool prospects until scouted, same gate as personality." A pool prospect's development curve and traits show blank in the explorer and card until his knowledge carries them; rostered players and veterans show the truth.

- **Scouting and the draft** (2026-12-02): `src/franchise/scouting/` and `src/franchise/draft/` are pure; see `docs/scouting-design.md`. A prospect's `truth` (and a scout's `hidden`) never reach a screen: screens show `knowledgeOf(prospect, reports)`, folded from reports whose stated sd comes only from what the user knows (method, listed skill, school tier). Every report, rumour and pick is seeded from `deriveSeed(seed, label…)`.
