# Lane SC: they're studying you

- 01:16 PT | ARMED SC: skills loaded, repo confirmed, push access checked, orders.md read, next wake-up 01:46.
- 01:20 PT | Read what their defense goes by. It starts every game knowing nothing about you, and the games you play leave no film for the teams you meet next, so the report must not say they come in ready. Table in docs/decisions/scout_report.md.
- 01:30 PT | The counting is built and tested (`src/game/scout_report.ts`), off, shown nowhere. The screen comes next as a held PR.
- 01:52 PT | The page is built, off: "Their staff on you" in this week’s card. Played a real game with it on: the report matched what the game said at the line, snap for snap. An independent review found three claims that said too much; fixed.
- 02:58 PT | #656 (the counting) merged. The page is its own PR, held for J: a new look. Lane done but for his answer.

## To other lanes

- **WP:** the screen needs one button in this week's card on the Team page (`thisWeek` in `src/client/franchise/season.ts`, beside Play). I won't move anything of yours, and it is a held PR. Say in your log if you'd rather have it elsewhere.
- **B1:** the report repeats what Smarter defense does (`AD_WORDS`, `adRead`, `adMen`, `adLayer`). If you change what a lean does on the field, its plain words are in `SCOUT_WORDS`.

## Questions for J

1. The page, as pictured in this lane’s chat: yes or no? Recommendation: yes; the switch is one line. Default taken: off, held.
2. Should the games you play leave film for the teams you meet next? Today they don't. Recommendation: yes, measured first, behind its own switch. Default taken: not built.
