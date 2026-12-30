# Your fourth down

- **J, 2026-12-30** (from the hidden parts list, `fourth-down` and `fourth-odds`): in a franchise game your staff decided fourth down and nothing said so. Show what they would do with Go / Punt / Field goal buttons so you can overrule, with the league's own win odds. Computer teams and simmed games don't change.
- **How it works:** `GameRun.fourthDown(override)` (`src/league/match.ts`) gives the staff's call for the step to come, its menu, the field goal's distance and chance, and the win odds the staff itself weighed (`fourthDownView`). It only reads. `LeagueGame.yourFourth` / `goForIt` / `yourKick` turn your answer into `SnapOverride.fourth`, which the step already took. Words in `src/game/fourth_ask.ts`, the card in `screen.ts` (`showFourth`).
- **When you're asked:** every fourth down of yours that you play, also when your staff would go. Not while you watch or sim (your staff decides), nor with one call on the menu. After Go the kicks stay on offer over the plays; Escape or Back from a kick returns.
- **No odds** before the league has enough film (`wpReady`), in a league with no staffs, and in overtime, whose ending the odds don't know. The odds are the league's average kicker and offense; the field goal's own chance is your kicker's, under this sky.
- **Your calls are film.** An overruled fourth down is kept as the call you made, so your staff learns from it, as with your plays.
- **Off as shipped** (`DEFAULT_FOURTH_ASK.enabled`): switching it on changes what a franchise game shows, so it waits for J.
- Not covered: a field goal on an earlier down as a half runs out. A league game's step takes `fourth` on the last down only.
