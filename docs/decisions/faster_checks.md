# Faster checks

- **J, 2026-12-28:** "So if I want 30 seconds of looking for a rep to fire before failure you need hours of testing to be able to push? There's gotta be better", then "Why not push changes now?"
- A full run took 37 min on main and 1 h 51 min on the switch-on's branch, on one runner (about 576 test files; ten of them half the time). Split, main's took 8 min. `app.config.json` `ci.testShards` now splits the suite over 12 runners (app_builder's `template-ci/test-shards.yml`). Every test file still runs on every PR, and a deploy waits for all of them. The type check and builds stay in the `test` job.
- A newer push to a PR cancels the run it replaces. A run on `main` or a tag is never cut off once started.
- Files are dealt out whole, so one slow file sets the floor: keep a test file under about 10 minutes and split it when it grows past that (`new_plays_found_*` and `trait_draft` were split off for this).
- **Files are dealt by how long they take** (`tools/test_shards/`, 2026-12-28): vitest deals by a hash of the file's name, which gave one runner 10 to 15 minutes of work and another 3. `seconds.json` holds each slow file's CI seconds; a file not in it counts as 1.5 s and still runs. Refresh it with `measure.mjs` when the runners drift apart. The longest single file is then the floor.
