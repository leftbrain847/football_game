# Lane PL: the new learning with and without the matrix (branch only, never for main)

The guide's order of 2026-12-31, 21:35 ET. Scripts are NM's (`nm-scoring_climb`) with one arm added: `new_no_matrix`, the new system with `matrix` off.

- **Build:** `a91a087c` for every league here: #832 (defenses start from what was tried) and #846 (honest practice) are both in. Evolving defenses are off, as shipped.
- **Leagues:** 12 teams, 10 games each plus playoffs, 10 seasons, full-length quarters. Seeds 41 to 44, which no lane has played; then 45 to 48 if there is time. Each seed twice, the switch the only difference.

## The bar, written before any league was played

- **Judged by** points a game (both teams) over seasons 8 to 10, `new_no_matrix` less `new`, same seed. Points a drive and the climb from seasons 1 and 2 are shown beside it.
- **The matrix helps** if that is over 3.5 points a game on average (NX's bar) and more than twice its standard error. **It hurts** the same the other way. Anything between is "not shown", which is not "no effect".
- **How sure:** NX's four leagues ran from 16 points for it to 18 against, so four here will settle only a large effect. Eight is better. Seeds are added in order, all finished ones are counted, and none is dropped. NX's leagues were on an older build: never in one table with these.

Play: `node scratch/pl/bundle.mjs <out>.mjs`, then `node <out>.mjs <arm> <seed> 10 <folder>`; it picks up where it stopped.
