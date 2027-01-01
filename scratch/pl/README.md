# Lane PL: the new learning with and without the matrix (branch only, never for main)

The guide's order of 2026-12-31, 21:35 ET. Scripts are NM's (`nm-scoring_climb`) with one arm added: `new_no_matrix`, the new system with `matrix` off.

- **Build:** `a91a087c` for every league here: #832 (defenses start from what was tried) and #846 (honest practice) are both in. Evolving defenses are off, as shipped.
- **Leagues:** 12 teams, 10 games each plus playoffs, 10 seasons, full-length quarters. Seeds 41 to 44, which no lane has played; then 45 to 48 if there is time. Each seed twice, the switch the only difference.

## The bar, written before any league was played

- **Judged by** points a game (both teams) over seasons 8 to 10, `new_no_matrix` less `new`, same seed. Points a drive and the climb from seasons 1 and 2 are shown beside it.
- **The matrix helps** if that is over 3.5 points a game on average (NX's bar) and more than twice its standard error. **It hurts** the same the other way. Anything between is "not shown", which is not "no effect".
- **How sure:** NX's four leagues ran from 16 points for it to 18 against, so four here will settle only a large effect. Eight is better. Seeds are added in order, all finished ones are counted, and none is dropped. NX's leagues were on an older build: never in one table with these.

Play: `node scratch/pl/bundle.mjs <out>.mjs`, then `node <out>.mjs <arm> <seed> 10 <folder>`; it picks up where it stopped.

## Second round (the guide's 00:55 order, written before any of these leagues was played)

- **Build:** `bfdfd717`: defenses act on what they know (#866) and the matrix tries plays as they are really run (#867). Results in `results/`; the first round's, on `a91a087c`, are in `results_a91a087c/` (seeds 41 to 44 finished; 45 stopped at season 3 or so on the guide's order and is not counted).
- **Leagues:** seeds 41 to 44 again, each with and without the matrix, 10 seasons. Same script, same bar: over 3.5 points a game lower with it over seasons 8 to 10, and more than twice the error.
- **Beside it, as the guide asked:** new plays' share of snaps and different plays in the league. Fewer points bought with fewer plays is not a win.
- **With NX's four** (11, 12, 13, 2027, same build, same bar) the eight may be read together, since build and settings are the same. Whether NX's script plays the same schedule is checked first. Each four is also shown alone.

## Third round: the proposed setup (the guide's 05:10 order, written before any of these leagues was played)

- **The setup** is what J would be saying yes to: new as on main, the matrix off, offenses acting on their film too (`weigh.offense`), Coaches and Players at 1.0. `matrix` is the league's own setting. `weigh.offense` is a constant of this build, not a setting (given as one it is silently dropped), so the script turns it on for the run, as PD's and NE's do. Each season's line says both. No game code is edited (arm `proposed`).
- **Build:** `8a0030ee` for every league. Results in `results/`.
- **Leagues:** seeds 11, 12, 13 and 2027, 12 teams, 10 seasons, NM's script. PD plays 14 to 17 the same way. Compared with NM's classic leagues from the same seeds, once NM has shown one classic season is the same on this build as on `bfdfd717`; if it isn't, with NM's new classic leagues. Never with lines from two builds that differ.
- **The bar (NM's):** scoring settles if the climb (points a game, seasons 8 to 10 less seasons 1 and 2) is at least 10 points less than classic's on average, and more than twice the standard error. At least 10 but wobblier is "maybe"; under 10 is "not shown".
- **Beside it:** new plays' share of snaps and different plays in the league. A lower climb bought with fewer plays is not a win.

## Added 07:25 ET, before these were played

- **New as it ships on `8a0030ee`** (arm `new`: matrix on, offenses not acting on their film), seeds 11, 12, 13 and 2027, for the 06:25 order's question of how the proposed setup compares with it. PD plays 14 to 17. A gap is called one only past twice its standard error, seed against seed.
- `compare/` holds the other lanes' lines used by `proposed_table.py`: NM's classic on `8a0030ee` (the comparison), PD's proposed 14 to 17, and NM's and NX's new on `bfdfd717`, which is another build and never goes in the same table.
