# The title screen's office

J, 2026-12-25: "flip out the background for some type of sleek, modern, corner window office. Once you add 5 reels, a tv appears hanging on the right side window looping your reels (from all leagues etc)."

- **The office** (shipped): `src/client/office.ts` draws it as SVG shapes, coloured in `office.css`; `OFFICE` holds every number. Two walls of glass meet at a white column in the corner, a city beyond. Late in the day, not J's midday reference: the name is white and the menu is dark, so the sky is deep where the name sits and warm at the horizon, the buildings lit. The glass fills the open top of the screen; the floor runs down behind the menu under the shade. No images, nothing from elsewhere, classes only (CSP). The stadium (`stadium.ts`) stays for the first-run intro. The kicker reads "The front office".
- Drawn by hand rather than from J's reference photo: that picture is a watermarked stock image and can't go in the repo.
- A wide screen stretches the same room (`@media (min-aspect-ratio: 1/1)`).
- **Out the left window, a stadium; on the desk, a stack of plays** (J, same day: "Stadium out left window, x and o style stack of plays drawn up on the desk"): a lit bowl low in the left glass (`OFFICE.stadium`), and a dark desk in the right foreground with three sheets of Xs, Os and routes (`OFFICE.desk`, `OFFICE.sheets`, `playSheet`). The desk is dark so the line under the name reads across it.
- **The TV** (next PR): hangs in the right wall once there are 5 reels across every reel shelf, looping their snaps.
