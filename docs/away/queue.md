# Queue: away run, 2026-12-29 22:20 PT

J, boarding a flight: "My incline is 5,6,1 and clip factory, but riff on 4, I could pivot into the full night going into 6 and 4 if you find great ideas to add depth".
The first seven lanes are his picks. SC, WI and GA are the guide's riff on 4: he was told they will be built switched off unless he says otherwise.

## KN: The kneel and the spike

Branch prefix `kn-`. The engine has neither play. Add both: a person calls them (kneel in the runs, spike in the hurry-up), computer teams use them by the clock rules they already have (`src/league/adapt/late.ts`), clock, down and stats handled as in football. Both switched off for simmed games; the switch-on moves goldens, so it is its own held PR. A person's button for them is a look J has not seen: held PR with a screenshot.

## FC: Faster checks

Branch prefix `fc-`. J picked this. Start with `test/franchise/league_run.test.ts`: its setup went past its 3-minute limit four times on 2026-12-29 (#600's merge, #602, #604, #605). Measure what the setup spends its time on and remove the waste without asserting less. Then the next slowest files, and the time from push to green (docs/decisions/faster_checks.md). Never touch a time limit, never drop or weaken an assertion, never change what is tested. Every PR that edits a test file or CI is built, independently reviewed, green and HELD for J with one plain line; stack the next on it. Speeding up product code the tests call is not held if goldens stand.

## B1: Break the game: throwing

Branch prefix `b1-`. Extend `test/realism/next/money.tune.ts`. A scripted person on Pro, all ready features on, the learning defense AND the between-drives answers on (`new AdMemory({...DEFAULT_AD_IDEAS, enabled: true})`, see `test/realism/ad_ideas.tune.ts`). Search every pass, receiver, throw time, hot route and pocket drift over a whole game, not one snap. Confirm leaders on fresh seeds. The sideline habit of 2026-12-29 is known: do not redo it.

## B2: Break the game: running and moves

Branch prefix `b2-`. The same hunt for every run, carrier habit and move, including keeping it with the passer and laterals. J: a person's moves and the computer's stay identical, so no separate odds for a person. Trick plays and the sack rate are accepted: leave them.

## B3: Break the game: your defense

Branch prefix `b3-`. The same hunt from the other side: a scripted person controlling one defender. Which man, call and button habit stops the computer too often or too rarely, and does the computer's offense answer it over a game? #584 (smarter defenders) stays off.

## B4: Break the game: clock, kicks and scoring

Branch prefix `b4-`. Fourth downs, tries, field goals, punts, returns, onside kicks, timeouts, end of a half, overtime. Look for free points, clock tricks, impossible results and plays that never end. Fuzz the built page with `tools/next_play/fuzz.mjs`.

## CF: Clip factory

Branch prefix `cf-`. The game finds its best plays and cuts vertical clips of 6 to 15 seconds, with nobody choosing by hand. Pick with what exists: the play grade, reels, play of the week, milestones (docs/decisions/film_room.md, reels.md, play_of_the_week.md). Render the real players headless with `tools/clip/`; ffmpeg is on the machine. Fictional teams only, system fonts, no music you did not make. A tool under `tools/`, not in the app. Deliver 5 finished clips and a contact sheet to J in chat (SendUserFile). Post nothing anywhere, commit no video files.

## SC: They're studying you

Branch prefix `sc-`. Before a game, the report the other staff wrote on you, from your own snaps this season: a few counted habits (where you throw on third and long, what you run after a big gain), with their numbers, and what they plan for it. Built on where throws land (docs/decisions/defenses_learn.md) and your season's film. Counted, never invented; say when there is too little film. The point is play: you can show a habit and then break it, so what the report says must be what their defense really does. Off by default, held PR with screenshots for the screen.

## WI: What if

Branch prefix `wi-`. Pick one moment of a past season (a draft pick, a fourth down, an injury), change only that, and replay the seasons since in a copy; show the two histories side by side. Build on season snapshots, `regenerateSeason`, rewind and `src/league/insight/whatif.ts`, `compare.ts`. The real league is never touched. Start with one kind of moment end to end. Measure the time on a slowed browser. Off by default, held PR with screenshots.

## GA: The ones that got away

Branch prefix `ga-`. Remember every player a person cut, traded away or passed on in the draft, and say so when it matters: he scores on you, makes the top of a list, retires. Built on careers and moments (`src/franchise/career/`, docs/decisions/careers_and_following.md, milestone_captions.md). Counted facts only, quiet, never more than one line a game. Off by default, held PR with screenshots.

## The four hunts (B1 to B4) share this

- A find counts only when it holds up on fresh seeds, over a whole game, against the defense or offense as it learns. Say how many snaps and how sure.
- Expected points rank finds, not yards.
- Find the cause before fixing. A bug gets its own small PR. A football trade is not a bug: write it down and leave it.
- Never write a rule against one play, and never tune a number to a count or a test.
- Write finds in your lane log as you go: what the person does, what it makes, the cause, fixed or not. Zero real finds is an honest result.
