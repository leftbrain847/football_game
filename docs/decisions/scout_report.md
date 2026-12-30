# They're studying you: the staff report

- **Lane SC, 2026-12-30.** J liked the idea on 2026-12-29 and has not locked it: "I like 3,4,5 and 1 but don't want them locked yet". So it is built off (`DEFAULT_SCOUT_CONFIG.enabled`, `src/game/scout_report.ts`) and nothing shows until he says so. J, 2026-12-30, on the review page with this one on it: "I'm ready to approve ALL your changes and PRs with these updates". Taken as: the page may merge, still off; switching it on waits for his word.
- **What it is.** Before a season game: your habits, counted from the snaps you played in your last three season games (calls by down, what you call, who you throw to, which side, how long you hold the ball), and beside each only what their defense does about it.

## What their defense really does about you (read from the code)

| Where | What it goes by | So the report says |
| --- | --- | --- |
| Smarter defense (`ad_plan.ts`, on by default) | Your snaps in **this** game only; it starts every game blank | The habit counts only if you repeat it today |
| The same: sitting on a kind of play (`adRead`, `adLayer`, `adCall`) | Run, short, medium, deep or run fake, by yards to go; a play called four times in ten | On how many of your snaps it would have had you, from which snap, what changes, what that opens |
| The same: a man on your favourite (`adMen`) | The spot you throw to, past about 35 in 100 of recent throws, on some zone calls. An outside receiver only when two men are deep: with three or four deep, the man across from him is one of them | How many snaps, how often |
| The same: sliding to a side (`adLayer`) | Where the ball went against your formation | How many yards, on how many snaps |
| Their staff's own call (`callCounter`) | Your team's play mix from **simmed** games. A game you play leaves no film for other teams (`resultOf`, `src/league/myseason/played.ts`) | Nothing about it as film on you |
| How long you hold the ball | Nothing, while the between-drives practice is off (`DEFAULT_AD_IDEAS.enabled`, PR #605) | "Their defense does nothing about it" |
| Down | What it learns of you goes by yards to go. Down matters only to what it plays in known spots (third and long), and to their staff's own film, which has none of your snaps | The table by down says so |

- **How "would have had you" is counted.** Each kept game is run from its first snap past the same functions the game calls, with only the snaps before each one on film. A test plays a game through the real memory and the count equals the snaps on which the line said "They're sitting on the run". The chance of a man on your favourite and the size of the slide are worked out here as the engine does inside `adMen` and `adLayer`; tests hold them to those.
- **Sure and leaning.** The line speaks from half a lean up; below that they still lean a little and pick their call over again some of the time, so a mixed game says that rather than "nothing".
- **Every team reads you the same way**, so the report is about you, not about a coach's taste. It names no difference between opponents because there is none.
- **Smarter defense off** (settings): habits still show, and it says they do nothing about any.
- **Kept** in the save's `extra.scoutedSnaps`, three games, a short row a snap, only while the switch is on. No game or sim reads it.

## The page

- One quiet button, "Their staff on you", in this week's card on the Team page, once you have played 15 snaps in season games. It opens a page: what they act on, what they leave alone, your calls by down.
- **Checked by playing** (2026-12-30, the dev page, a real season game against the computer): 22 snaps played, 22 kept; the game showed a read at the line on 19 of them, and the next week's report said 19 of 22.
- Exhibitions aren't counted: only season games.

## For J

- Should the games you play leave film for the teams you meet next? Today they don't, so nobody really studies you before kickoff. That would make the title true, and it would make a one-play offense harder every week. Not built: it changes games. Recommendation: yes, but measured first, as its own switch.
