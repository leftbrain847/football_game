# The blast radius map

J, 2026-12-30, on changing something far upstream (what a week is, what a player is): "We need broad knowledge about where all dependencies are." On the answer below: "This is a brilliant idea. Document this." Not built yet.

**The idea:** before a big change, nobody guesses how hard it will be. A script keeps two lists of what it would touch, made from the code and never by hand. It is data lineage, pointed at our own code.

1. **The import graph:** which files depend on which.
2. **The touch list:** for each core idea (week, year, position, ratings, contract, injury), every place that uses it, and which of those do maths on it or change it.

**Rules**
- **Storage, not compute** (J: "this is storage. Not compute"). It runs on `main` after a merge, or nightly, never on a pull request, and nothing waits for it.
- **It informs, it never blocks.** Each run also keeps the counts, so growth shows as a trend ("position: 109 files, now 115") while it is cheap to act on.
- The only thing that blocks is separate and quick: a check that the rules never import the screens.
- It should come from the code's types, not a text search, so a football week and any other `.week` are not mixed up.

**First counts,** by text search on 2026-12-30 over `engine/src` and `src` (rough, for a sense of size):

| Idea | Uses | Files |
| --- | --- | --- |
| `.position` | 514 | 111 |
| `.week` | 357 | 72 |
| `.ratings` | 265 | 90 |
| `clock.year` | 94 | 60 |
| `.contract` | 44 | 11 |

**First use:** sizing the date table and the person and sport sheet in [multi-sport](multi_sport.md).

**Open:** where the lists live, since a file rebuilt on every merge must stay out of pull requests.
