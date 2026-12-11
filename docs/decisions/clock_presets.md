# Clock presets

- **Clock presets** (J, 2026-12-11, #241 item 18). J's goal: "simmed games and watched or played games run the same number of snaps in the same situations", with a range of presets as a setting he tests himself.
  - Two levers decide the clock: quarter length and pace (the game clock each snap uses).
  - `src/league/clock_presets.ts` (pure): `clockPreset(quarterMinutes, pace, { scaleWindows })` gives the engine overrides.
  - The NFL base is the engine's `DEFAULT_CLOCK` at 900 s quarters (`NFL_CLOCK`) and `DEFAULT_SPECIAL_TEAMS`.
  - The late-game windows scale by quarterSeconds/900. These are the AI's `lateSeconds` and `timeoutsWithinSeconds`, the two-minute warning, out-of-bounds stops, `specialTeams.fourthDown.desperation.secondsLeft` and `specialTeams.twoPoint.lateSeconds`.
  - Pace k multiplies the play clocks, the AI's normal, hurry and milk tempos, `minPlaySeconds` and kick times.
  - Floors: every clock and tempo value is at least 1 s, and no window is longer than the quarter. Overtime is min(quarter, 600 s).
  - Why: with the NFL windows, a 5-minute game is 49% hurry-up snaps, against 20% at 15 minutes. With scaled windows it is about 20% at every length.
- **The list** (`CLOCK_PRESETS`). Snaps a game were measured over 30 AI-vs-AI games on the engine loop, with each preset's whole layer, 2026-12-11:

  | Preset | Snaps a game |
  |---|---|
  | Full (15, pro) | ~129 |
  | 10 min, fast clock (0.67) | ~125 |
  | 10 min | ~89 |
  | 7.5 min, fast clock (0.67) | ~96 |
  | 7.5 min | ~68 |
  | 5 min, fast clock (0.5) | ~82 |
  | Today's 5 min (unscaled, for comparison) | ~62 |

  - Hurry-up share is 19–21% for every scaled preset.
  - "Today's 5 min (unscaled)" is exactly today's screen game. It writes no special-teams windows, so the engine keeps its 900 s two-point window, which is longer than the quarter.
  - The 15-minute preset is labelled "Full (15, pro)": shipped text carries no league marks (`test/teams/names.test.ts`, teams_and_league_are_fictional.md).
- **One source: a league rule.**
  - The setting is the commissioner's rulebook rule "Game clock" (`RULEBOOK` id `clock`). It uses a new `preset` kind: each choice writes its layer at the rule's paths (`CLOCK_PRESET_PATHS`: `clock` and the two special-teams windows).
  - The simmed league reads `LeagueWorld.rules` over `DEFAULT_LEAGUE_SIM_CONFIG.game.engine`. The screen's franchise season games and Exhibition read the same rules (`leagueLayerOf`). So once a preset is picked, watching, playing and simming use one clock, playoffs included: the playoff overtime rule goes on top and the preset's period stays.
  - Like every rule it takes effect from the next game played, mid-season included (J, 2026-12-11, docs/decisions/played_games_stay.md; this replaces "from the next season"). Games already played keep their clock: each game's play log keeps its engine overrides, so old rows replay under their own clock.
- **Custom is kept.**
  - A stored clock that no preset writes reads as "Custom". This happens if the engine's clock is retuned after a pick, because the presets move with it.
  - It is never dropped: `rulebookPart` copies it (`copyRule`), so it survives `withPreset`, `applySandbox` and League setup.
  - In the almanac's what-changed facts, a clock change is one "Rule" fact in the rulebook's words.
- **Standard unchanged for now** (J picks after testing).
  - The "Standard" choice writes no clock, so the sim stays at 15-minute quarters and the screen at the engine's 5.
  - Quick play, Learn to play, reps and the Daily Drive don't read the league's rules and are untouched.
