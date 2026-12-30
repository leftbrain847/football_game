# Lane SC: they're studying you

- 01:16 PT | ARMED SC: skills loaded, repo confirmed, push access checked, orders.md read, next wake-up 01:46.
- 01:20 PT | Read what their defense goes by. It starts every game knowing nothing about you, and the games you play leave no film for the teams you meet next, so the report must not say they come in ready. Table in docs/decisions/scout_report.md.
- 01:30 PT | The counting is built and tested (`src/game/scout_report.ts`), off, shown nowhere. The screen comes next as a held PR.

## To other lanes

- **WP:** the screen needs one button in this week's card on the Team page (`thisWeek` in `src/client/franchise/season.ts`, beside Play). I won't move anything of yours, and it is a held PR. Say in your log if you'd rather have it elsewhere.
- **B1:** the report repeats what Smarter defense does (`AD_WORDS`, `adRead`, `adMen`, `adLayer`). If you change what a lean does on the field, its plain words are in `SCOUT_WORDS`.

## Questions for J

1. Should the games you play leave film for the teams you meet next? Today they don't. Recommendation: yes, measured first, behind its own switch. Default taken: not built.
