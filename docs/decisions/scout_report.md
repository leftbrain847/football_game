# They're studying you: the staff report

- **On since 2026-12-30** (`DEFAULT_SCOUT_CONFIG.enabled`, `src/game/scout_report.ts`). J, 2026-12-30, 17:32 PT, on its picture: "Why is this off? This should be on and baked into the difficulty settings". He had also approved it to go in on at about 1:25 PT that day; the page merged off at 14:06 and the switch-on that should have followed was never made. How far they read you at each difficulty is the next change.
- **What it is.** Before a season game: your habits, counted from the snaps you played in your last three season games (calls by down, what you call, who you throw to, which side, how long you hold the ball), and beside each only what their defense does about it.

## What their defense really does about you (read from the code)

| Where | What it goes by | So the report says |
| --- | --- | --- |
| Smarter defense (`ad_plan.ts`, on by default) | Your snaps in **this** game only; it starts every game blank | The habit counts only if you repeat it today |
| The same: sitting on a kind of play (`adRead`, `adLayer`, `adCall`) | Run, short, medium, deep or run fake, by yards to go; a play called four times in ten | On how many of your snaps it would have had you, from which snap, what changes, what that opens |
| The same: a man on your favourite (`adMen`) | The spot you throw to, past about 42 in 100 of recent throws (`manFrom`: 35 once pulled toward an even spread), on some zone calls. An outside receiver only when two men are deep: with three or four deep, the man across from him is one of them | How many snaps, and how often at most (a snap with something drawn up between drives sends nobody) |
| The same: sliding to a side (`adLayer`) | Where the ball went against your formation | How many yards, on how many snaps |
| Their staff's own call (`callCounter`) | Your team's play mix from **simmed** games. A game you play leaves no film for other teams (`resultOf`, `src/league/myseason/played.ts`) | Nothing about it as film on you |
| How long you hold the ball | The between-drives practice (`DEFAULT_AD_IDEAS.enabled`, on) runs your throws back at the moment you threw them | That they practice against it, and may move men to where the ball lands |
| Down | What it learns of you goes by yards to go. Down matters only to what it plays in known spots (third and long), and to their staff's own film, which has none of your snaps | The table by down says so |

- **How "would have had you" is counted.** Each kept game is run from its first snap past the same functions the game calls, with only the snaps before each one on film. A test plays a game through the real memory and the count equals the snaps on which the line said "They're sitting on the run". The chance of a man on your favourite and the size of the slide are worked out here as the engine does inside `adMen` and `adLayer`; tests hold them to those.
- **Sure and leaning.** The line speaks from half a lean up; below that they still lean a little and pick their call over again some of the time, so a mixed game says that rather than "nothing".
- **Every team reads you the same way**, so the report is about you, not about a coach's taste. It names no difference between opponents because there is none.
- **Smarter defense off** (settings): habits still show, and it says they do nothing about any.
- **Kept** in the save's `extra.scoutedSnaps`, three games, a short row a snap, only while the switch is on. No game or sim reads it.

## The page

- One quiet button, "Their staff on you", in this week's card on the Team page, once you have played 15 snaps in season games. It opens a page: what they act on, what they leave alone, your calls by down.
- **Checked by playing** (2026-12-30, the dev page, a real season game against the computer): 22 snaps played, 22 kept; the game showed a read at the line on 19 of them, and the next week's report said 19 of 22.
- **Checked again before it went on** (a new 32-team league, week 2, the real page at 390 px): 28 snaps, slants three times in four and power. The line said "They're jumping the short throws" on 22 of the 24 snaps the report counts in that game; on the other two it said what they were playing instead (at the sticks, a man on the receiver), and the first of them was the same snap in both, the 4th.
- Exhibitions aren't counted: only season games.

## For J

- Should the games you play leave film for the teams you meet next? Today they don't, so nobody really studies you before kickoff. That would make the title true, and it would make a one-play offense harder every week. Not built: it changes games. Recommendation: yes, but measured first, as its own switch.
