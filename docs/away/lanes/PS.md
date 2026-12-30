# PS: your play spreads

- 01:15 PT | ARMED PS: away-run and ship-pr loaded, repo confirmed, orders.md read, next wake-up 01:46.
- 01:25 PT | First piece, no screen: `src/league/insight/spread.ts` (who took a play you drew, what grew from it, what it made, which defense or call stopped it) and `play_changes.ts` (what a staff changed, in words). Off. A 12-team league with a hand-drawn play is simming here to check it on real film: other teams do copy it, two by the third season.
- 01:50 PT | An independent review of the counting found five sentences that could be false (a play given twice, routes named from the wrong side after a cross, a league with no film on the device). All fixed, with tests.
- 01:55 PT | Found on the way, already in the game: pressing "Add to playbook" again doubled the play in the books of teams that had copied it, so their staffs called it about twice as often, and set your own staff's practice of it back to the start. Fixed on `ps2-one_copy`; its PR opens when #655 is in (two open at a time).
- 02:00 PT | The screen, off, waits on `ps2-spread_page` for the same reason. Pictures for J (private): https://claude.ai/artifact/62NoXLnebFtfesruRDAtnr

## Questions for J

1. The league files each play under a concept (slant, dig, out). A drawn route on the left is filed with inside and outside swapped, so your dig counts as an out. Fixing it is small, but in a league that has already counted seasons, that play's past stays under the old concept. Recommended: fix it from the next season on, and leave the past as counted. Default taken: not touched.
