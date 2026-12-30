# The hidden parts list

- **J, 2026-12-29:** "Give me an artifact with sections displaying all hidden/ non-obvious parts. Of the game. [...] This needs a review from both of us on how it should be better implemented." Then: "This artifact will be updated from here on out when I ask - dropping parts we address and occasionally assessing for new hidden shit - this is a feature of building deep, not a bug." And: "recommendations for each section and. A button where I can approve your recommendations/ add comments right within that section".
- It is a private page of J's called "Hidden parts of the game". `docs/hidden_parts.json` is its content, with the code each part was read from; `docs/hidden_parts_page.html` is the page around it (`__DATA__` takes the JSON without `code`, `__N__` the count, `__DATE__` the day).
- His answers live in the page's own database: `answers/<id>` with `verdict` (`yes`, `no` or empty) and `note`; `answers/section-<id>` for a whole section. Keep an id for as long as its part exists, or his answer is lost.
- **Updating it (when he asks):** read his answers first; drop parts that are finished and on main; check the rest against today's code; look for new ones; keep his comments in view when a recommendation changes because of them.
- A "yes" approves the recommendation as written. A new look still goes to him as a held PR with screenshots.
