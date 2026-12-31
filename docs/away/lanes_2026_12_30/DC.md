# DC: your defenses

- 11:40 PT, 12-30 | armed: skills loaded, orders.md read. Built on #636's branch, whose words this changes.
- 12:00 PT | built: your designs are cards when you call the defense; on each design's page, how often and when your staff plays it; the words read the same numbers the games use.
- 13:05 PT | a check on #717 failed on a line of mine: an existing test holds how your league call is lined up. The test stands; the call now carries its own design, so the line is as it was.
- 14:55 PT | the page now also says which designs in your book are left to your staff, ahead of LD switching on staffs inventing defenses.
- For LD, on that switch-on: `test/league/defense_book.test.ts` "a league without defense designs is untouched" expects no books and will fail with it on; and `saidGame` (`season_log.ts`) doesn't record the switch yet, which docs/areas/league.md asks for.
- New screens for QA (390 px): Design > Defenses (the list's lines), a defense's page ("When your staff plays it"), the defense picker in a franchise game and in a quick game.

## Questions

- A new design starts at 25% of the calls it fits. Recommend keeping it; it is one number (`DEFAULT_DEFENSE_USE.fresh`).
- 04:20 ET, 12-31 | J: "OK to change the two tests, then merge #717". `test/league/defense_evo.test.ts` now picks the design's card to have it on his call, and checks that a standard call plays without it.
