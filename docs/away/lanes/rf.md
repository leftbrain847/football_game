# Lane RF: run defense (item 33)

- 21:06 | armed: skill loaded, repo confirmed, rules, orders and queue read, wake-ups set
- 21:35 | item 33 built: gap fits, edge force, scrape, late safety, shed at the ball (`rf-run_fits`)
- 21:47 | #457 opened; `rf-for_all_features` pushed for IN
- 21:55 | independent review: PASS WITH NITS (goal line too soft with it on, one rule with the wrong sign); fixed, with tests
- 22:22 | `rf-your_gap`: teammates leave you your gap while you are near it (a scripted person chasing the ball with the default linebacker, 1400 runs, game settings on Pro: 4.2 to 3.4 yards a carry). A mark for your gap was tried and dropped: following it was worse than chasing
- 22:36 | safeties and corners read run later (`secondaryFactor` 1.15 to 1.5): with every ready feature on, forward running on All-Pro 4.8 to 5.1 (band 5 to 8)
- 22:42 | review of `rf-your_gap`: PASS WITH NITS; trust now ends when he drops too deep, wording and test fixed
- 22:47 | bug: a tight end split wide counted as part of the line, so a linebacker guarded an empty gap 14 yards out; fixed on `rf-your_gap` (three tight ends against base: 5.8 to 4.4 a carry)
- 22:55 | #457 review at 19d647cc: PASS WITH NITS. Its two leftovers fixed on `rf-your_gap`: they creep up with 2 or fewer to gain (`short`)
- 23:08 | review of `rf-your_gap` at 86c4c8b8: PASS WITH NITS; last safety now stays back in short yardage. Third and 1 is still a little soft (66% against 60%): next session
- 23:12 | #464 conflicted with #457, so `rf-your_gap` was folded into it and main merged: one CI run instead of two

## Questions

None yet.
