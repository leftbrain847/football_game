# PS: your play spreads

- 01:15 PT | ARMED PS: away-run and ship-pr loaded, repo confirmed, orders.md read, next wake-up 01:46.
- 01:25 PT | First piece, no screen: `src/league/insight/spread.ts` (who took a play you drew, what grew from it, what it made, which defense or call stopped it) and `play_changes.ts` (what a staff changed, in words). Off. A 12-team league with a hand-drawn play is simming here to check it on real film: other teams do copy it, two by the third season.
- 02:30 PT | Two independent reviews of the counting each found sentences that could be false (a play given twice, crossed plays, older saves, seasons with few snaps). All fixed, with tests.
- 02:55 PT | #657 merged: weeks and route names on a play's pages.
- 03:28 PT | #655 merged: the counting, off.
- 03:30 PT | "Add to playbook" fix opened from `ps2-one_copy`: pressing it again doubled the play in the books of teams that had copied it, and set your own staff's practice of it back to the start.
- 03:30 PT | The screen, off, opened from `ps2-spread_page` and held for J. Pictures (private): https://claude.ai/artifact/62NoXLnebFtfesruRDAtnr
- 04:35 PT | #684 and #685: only red is the slow setup of `league_run.test.ts` (fix: #625, held for J). One comment on each, no re-run.
- 08:05 PT | Order of 06:50 done on #685: teams that first ran the play in the same week share the place and the headline; the table names every season its total counts but does not list, and any it could not count; each grown play's points come with their snaps. Pictures refreshed.
- 12:15 PT | J approved #685 (orders of 11:35), the switch staying off. A fresh reviewer found ties still wrong for teams that took the play and have not run it, and three smaller wordings; fixed. #685 holds all of #684, so it lands alone. Nothing left in this lane after that; one question below.

## Questions for J

1. The league files each play under a concept (slant, dig, out). A drawn route on the left is filed with inside and outside swapped, so your dig counts as an out. Fixing it is small, but in a league that has already counted seasons, that play's past stays under the old concept. Recommended: fix it from the next season on, and leave the past as counted. Default taken: not touched.
