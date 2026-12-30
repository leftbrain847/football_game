# The clip factory

Plays a league's season, picks its best snaps and films each as a vertical clip (1080x1920, 6 to 15 s, with sound). Nobody chooses by hand, nothing is posted, no video goes in the repo. A tool for J's machine or a cloud session; the app never loads it.

```
node tools/clip_factory/make.mjs --out <dir> --seeds 2031,77 --n 5
```

You get `<league>_<season>_<row>_<kind>.mp4` for each clip, `contact_sheet.png`, and `specs.json` (film the same clips again with `--picks <dir>/specs.json`). The season is kept in `season_<seed>.json`, so picking again takes seconds. A season takes about 5 minutes a league on a quiet core (10 on a busy one). Filming is about a second a frame on a machine with no graphics card. `--draft --stills 12` is a quick look.

| File | What |
| --- | --- |
| `pick.ts` | which snaps (the play grade, the store's wildness and importance scores), and the words, counted from the row |
| `plan.ts` | the cut: the play once at full speed, then its moment again, close and slow, if there is room in 15 s |
| `camera.ts` | the vertical camera: follows the ball from behind the offense, then close on the star |
| `words.ts` | the score bug, the situation, what happened, in system fonts, clear of the apps' own buttons |
| `page.ts` | films it on the game's own 3D replay, a frame at a time, so a slow machine still makes a smooth clip |
| `sound.mjs` | crowd, hits and whistle made in code: no recordings, no music |

All the choices are in typed configs with their defaults beside them (`DEFAULT_PICK`, `DEFAULT_PLAN`, `DEFAULT_CAMERA`, `WORDS`). Clips name teams by nickname only: the cities are real, the teams aren't. Needs Playwright and ffmpeg on the machine.
