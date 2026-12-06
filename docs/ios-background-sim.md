# iPhone: simming while the app is in the background

**Decision (J, 2026-12-05):** players must be able to start a long sim (10+ seasons) and leave the app. On iPhone that is done with iOS 26's continued processing task. Not built yet.

## Why
- A web page (the GitHub page, the friends link) stops when iOS puts it in the background, so the browser versions can't do this. They keep the Wake Lock opt-in and the save-every-week resume (`resumeYear`).
- `BGContinuedProcessingTask` (iOS 26) is meant for long work a person starts in the app: the system shows a progress banner with Stop, and the work keeps going after they leave. iOS decides how long it lives; tasks that stop reporting progress get ended. (From developer write-ups, not yet checked against Apple's reference or tested on a device.)

## Plan
1. An iOS build: the Capacitor shell around the same app (as the Android build), from app_builder's targets.
2. A small native plugin (Swift, our own code, no new packages): `start(title)`, `progress(done, total)`, `finish()`, and an "expired" event. The sim job (`src/client/league/job.ts`) calls it when a run of 2+ seasons starts and on every saved week.
3. Where the sim runs while backgrounded. **Unknown, test first:** whether the app's web view keeps running JavaScript during the task. If it doesn't, run the sim bundle (the engine and `src/league` are pure, no DOM) in a `JSContext` inside the task, reading and writing the same saved year (`extra.leagueYear`), and the page picks up from the last saved week when it comes back.
4. When iOS ends the task (or the player taps Stop): the run stops at the last saved week, exactly as a paused page does today, and resumes on return.
5. iPhones before iOS 26: as today (pauses in the background, resumes on return).

## Needs
- A Mac with Xcode 26, an iPhone on iOS 26 (the simulator isn't reliable for this), an Apple developer account.

## Meanwhile, for everyone
- Make the sim faster without changing results (profiling under way, 2026-12-05).
