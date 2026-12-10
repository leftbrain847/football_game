# Play view

- **Play view** (J, 2026-12-04): a play's page in the League section's Plays tab shows the play's diagram (the picker's `playDiagram`, from `playConfig`: a program compiled at mastery 1, under the league's rules) and a film of one snap of it as moving disks with trails (`src/client/league/playview.ts`, rAF, play/pause, ↺, ¼×/½×/1×).
  The frames come from `playFilm` (`src/league/playview.ts`, pure, tested): a headless snap on a neutral 1st and 10 against the engine coordinator's call, the first of `PLAY_VIEW.seeds` that isn't a sack or throwaway; switch it to `replayPlay` rows once seasons keep the play log.
