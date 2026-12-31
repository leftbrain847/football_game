# Your defenses: who picks, and when

J, 2026-12-30: "How do you control which defense gets used?" Until then the first design in the book that fit the called package went on every call, a person's own calls too, and a second one that fit was never played.

- **You call it:** your designs are cards beside the nine standard calls (franchise: your staff's book; quick games: the device's library, those legal under the rules picked). A standard call plays as the standard call. Men a design gives no job play Cover 2 (`DEFAULT_DEFENSE_CALLS.yours.under`), so a card is the same defense every time. A design with its own coverage (`DefenseDesign.call`, [defenses evolve](defenses_evolve.md)) is called as that instead.
- **Your staff calls it** (sims, Watch, Sim drive): each design says how often and when (package, down, yards to go) on its page, `DefenseBookEntry.use`, tunables in `DEFAULT_DEFENSE_USE`. A design set to 50% gets half the calls it fits. Designs that together ask for more than every snap split it in proportion. "Only when I call it" is 0%.
- **New designs start at 25%** of every call: seen every game, and four of them fit side by side.
- **One already in a book has no `use`** and plays as before, by book order, on the calls the set ones leave. Nothing moves until its owner sets something.
- **The coach's own designs** (`DEFAULT_DEFENSE_IDEAS`) are weighed only on calls no design of yours took. Its page says so in place of a share (`coachs`). One you set is yours: never weighed, never dropped by practice. Their answers to you between drives ([defenses_learn](defenses_learn.md)) are the other team's and don't read your book.
- **Taking one out** of your own book works whoever put it there (one your staff copied off film used to stay, though the screen said it was gone).
- **A design your staff drew or copied** stays the staff's if you only rename it. Redraw it or change its package and it is yours, at 25% like any new one, even if it played on every call before. With no name it is numbered ("Staff defense 1"), and the numbers move up when one is named.
