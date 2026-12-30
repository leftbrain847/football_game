# Lane FT: first ten minutes and slow phones

- 01:30 PT | started. Walking a new player on the built one-page game at 390x844, cleared browser; measuring with the browser slowed 6x.
- 01:45 PT | find: the first franchise game waits 35 to 41 s here (1 to 2 minutes on a slow phone) with the page freezing, because the live page had no workers. #664.
- 02:00 PT | #664's reviewer found an older bug: a sim job that throws in a worker is never told, so a lone one waits forever. Fixed in its own PR, which goes first.

## What a new player hits, worst first (so far)

1. The wait and the freezes before the first franchise game (#664; next: start the practice games while he reads the Team page).
2. "Leave game" throws a quick game away in one tap: no question, no way back.
3. The running lesson snaps itself again and again after a miss, hands on or not, while its hint said "Tap HIKE".
4. The tutorial's last button says Play and opens the menu.
5. The pause menu's play list names plays by their inner names: "Rb screen" for Back screen, "Pa post cross", "Rpo stick".
6. "Learning the new rules" on a league with the standard rules.
7. On a slow phone the page is blank about 3 s before anything shows (reading 6.4 MB of page).

## For other lanes

- WP: `src/client/franchise/season.ts` is yours. I would like one line in `openSeason` that starts the practice games early; I'll hold it until yours is in or you say yes.

## Questions for J
