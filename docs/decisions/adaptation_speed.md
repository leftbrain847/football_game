# Adaptation speed: how fast each side of a league adapts

- **J, 2026-12-30:** "Let's also add a 4 tiered "adaptation speed" for both offense and defense (separate, so two toggles) that governs how fast the league adapts on each side of the ball. I could imagine enjoying having one unit adapt slowly or not at all for a specific run. [...] It should live under rules for each league."
- **Two settings in each league's rules**, offense and defense, each Off, Slow, Normal or Fast. Saved with the league's other bent rules (`extra.sandbox.speed`), a side at Normal left out, so an old save is Normal. Normal is the league as it was, bit for bit.
- **One place answers it:** `ratesOf(league)` in `src/league/adapt/speed.ts`: 0, a half, 1 or 2 (`DEFAULT_SPEED_CONFIG`). Everything in the table below multiplies by its side's number; nothing else looks at the setting.
- **The coach dials multiply with it.** Speed is the league's, a dial is each coach's: a coach in a Slow league tries as many plays as one half as curious in a Normal one. Ideas, copying and scheme drift multiply. Trust in film, exploring, risk and how big his ideas are say how a coach decides, not how fast he learns, so speed leaves them alone.

## Everything that adapts, whose it is, and what each speed does

| What | Whose | Off | Slow | Fast |
| --- | --- | --- | --- | --- |
| Film of plays, by situation (`studyFilm`, `withSeasonFilm`) | offense | nothing added, nothing forgotten: calls stay where they are | counts half, old film fades more slowly | counts double, old film fades sooner |
| Film of what each call allows | defense for its calls; the offense keeps its own copy for its reads once the two speeds differ (`TeamStaff.callFilm`) | the same | the same | the same |
| How well a defense knows a play, so how fast its men react (`TeamStaff.known`) | defense | nobody gets to know a new play | half as fast | twice as fast |
| What a defense expects a team to run (`mixAfter`, `mixInSeason`), and which side it runs to | defense | what it expected when it was switched off; no lean to a side | half way from last year's guess to what they ran | this season's snaps count double |
| New plays | offense | none | half the ideas | twice the ideas (the cap of 24 a staff stands) |
| New defenses (`defense_learn.ts`, off as shipped) | defense | none tried, none dropped | half the ideas | twice |
| Copying a play, a defense or a scheme | its side | none | half the chance | twice the chance; past certain, more a summer on less film, as the Copycat dial does |
| Trimming the book | offense | nothing dropped | as ever: it only follows what came in | as ever |
| Getting better at a play by running it | offense | stays as good as it was | half the gain | double |
| Scheme drift: toward what held up, and on taste | defense | stays | half as far each summer | twice as far, never past the target |
| Reading the game in front of them (`ingame.ts`) | its side | none | today's snaps move them half as easily | twice as easily |
| Checks at the line (`line.ts`) | offense | none | as ever, on slower film | as ever, on faster film |
| Fourth down, the try, laterals, which way a play goes | **the team with the ball, so offense** | film stops | half | double |
| The package | defense | film stops | half | double |
| Which backs it likes to feed (`prefs.ts`) | offense | stays | half | double |
| What each position, body and rating is worth, rotation, men used (`usage/learn.ts`) | the position's side | stays | half | double |
| What new rules or physics make a position worth (`traitsAt`) | the position's side | never learned (what it wanted before stays, while the league has bent rules at all) | half way each season from what it wanted before | as Normal: it is learned in full already |
| What players' own choices have earned, and what the league teaches from it (`learnedAt`) | the man's side | nothing added | half | double |
| In a game you play: their defense learning you (Smarter defense, `ad_plan.ts`) and what it draws up between drives | defense | none: its own calls, and what everybody plays at the goal line or late | every other snap of yours is on their film | as Normal: every snap is already |
| In a game you play: their offense choosing against you (Smarter offense, `ao_calls.ts`) | offense | its staff's own calls, no checks | as ever | as ever |
| Film of the snaps you play yourself (`livefilm.ts`) | its side | nothing added, nothing fades | counts half, fades half as fast | counts double, fades twice as fast |

**What no speed touches, and why.**
- What points and the clock are worth (`epa.ts`, `wp.ts`) is a yardstick both sides are measured with, not a habit: it goes on being fitted. It can move an Off offense's fourth downs a little.
- What a man himself has shown still counts for him, so an Off side plays its best men, subs, drafts, signs and trades. What it wants in a man is what stops moving. A position's price is set against the others', so an Off side's can still shift a little when the other side's does.
- What teams make of the rules before the very first draft (the rules lab) is read once, at every speed.
- Kickers belong to neither side. Hot routes, motion, the clock at the end of a half and how much your own runs today make you bite on their fake are fixed rules.
- "Try it at a size" plays its own two teams at Normal.
- An Off side's older players retire with what they learned; the young ones start from the standard.

## When a change takes effect

- From the next game: film, reads and checks. New plays, schemes and what a side wants change in the next offseason.
- Set to Off in mid-season, a side goes back to what it knew on opening day; this season's film isn't used, or studied after it. (Snaps you played yourself before that stay on your staff's film.)
- Back at Normal, a side learns on from where it stood (rules changed while it was Off aren't news to it any more: no extra new plays, no harder fading). What was counted apart is counted together again once the two counts meet.
- The season's record keeps the speeds it was played at and the week of any change (`SeasonSummary.speeds`; absent: Normal throughout). Set after the last game, a speed shapes that offseason and is on the next season's record.

## On the screens

- League rules › Coaches (Design › Rules › this league's rules, and League setup's rules before the first draft): two rows of four above the coach dials, a line under each saying what the choice does, when a change is felt, and that speed and the dials multiply.
- Trends, the season's page and the rulebook's list of changes mark each change as they mark a rule change ("Defenses adapt: Normal → Slow from week 5"). A coach's page says what he does at the league's speed.

## Measured

MEASURED
