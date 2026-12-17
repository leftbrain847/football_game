# Questions for J

- A3 (engine, PR #PENDING, draft): an incomplete pass that arrives names the nearest defender within `resolution.breakupReachYds` (default 2 yd) as `incomplete.defenderId`. This moves `test/league/fingerprint.test.ts` (hashes events; passes on main, fails on the branch), so the hashes are not updated. Decision needed: accept the new hashes (re-pin in a PR that says the football changed), or should the event stay out of the fingerprint or be gated off by default until A4?
