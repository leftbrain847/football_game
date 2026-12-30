# Multi-sport

J, 2026-12-11/13:
- Learning and logging (staff learning, film, tendencies, side tendencies) are built sport-neutral wherever a generic concept works.
- Planned next: a sport layer, then basketball.
- New football models (e.g. defensive spots and jobs, Q9 part 3) must not lock other sports into football's model.

## One person, any sport (J, 2026-12-30)

An idea stored for later: J, "we're not building the multi-sport yet".

J: the goal is more sports, so "you could have a guy play basketball and football". "I think he can play whatever, whenever", with "the ability to turn off reality and, let a guy play three different sports in the same day": "I just see that being how people would enjoy the depth of the game most." On how real it is: "Like everything else, I'll want this on a slider. That the user can decide."

**The rule: no limits underneath; realism is settings on top.** Nothing in the saved shapes may assume one sport, one team or one game a day for a man.

**Settings, each the user's to decide** (names and steps are a proposal):
- Fatigue carried between sports: a slider from none to real, **off by default** (J, 2026-12-30: "Let's go completely off. For default."). If it is ever on by default, it should be big enough to notice, not a token amount (same message). Off, but the slider stays where people can see it.
- Injuries carried between sports.
- Schedule clashes: he plays everything, or has to choose.
- Teams objecting to a man's other sport.

**Groundwork, before basketball** (a proposal; nothing is built). Football should play exactly as it does now, with the goldens to show it:
1. **Person and sport sheet.** The person holds name, age, body, handedness, personality, injuries and the athletic ratings: speed, acceleration, agility, strength, jumping. Each sport has its own sheet: position, skills, potential, development. Today `Player` (`src/franchise/types.ts`) has one football `position`, and `potential` and yearly growth are football overall.
   - To rethink: hands, awareness, ballSecurity, elusiveness (reading a defense is not reading a fast break).
   - Football only: passBlock, runBlock, passRush, blockShedding, tackling, routeRunning, coverage, throwPower, throwAccuracy, kickPower, kickAccuracy.
   - Missing for basketball: reach (wingspan) and endurance.
2. **One calendar that counts days**, shared by every sport. Today `SeasonClock` is a year, a football phase and a week, so three games in a day can't be written down. J's way in: a date table, with week as a column on it, so what reads a week needn't change. A search on 2026-12-30: week is a bare number, read 357 times in 72 files; most only read it, about 65 spots do maths on it or compare it to a number. Those are the ones to check, with two hidden meanings: week 0 is before or after the season, and playoff rounds are 100 and up (`PLAYOFF_WEEK`, typed as a plain 100 in places).
3. **A roster place and a contract for each sport.** Today a man is on at most one roster, with one contract.
4. **One body.** Fatigue, injuries and aging belong to the person, whichever sport caused them.

Old saves come along by a migration step, as `jumping` did ([jumping](jumping.md)).

**Order of platforms** (J, 2026-12-30): mobile first, then desktop, then Xbox and PlayStation, with the same league playable on any of them.
