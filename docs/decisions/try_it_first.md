# Try it first

J, 2026-12-30: "Can we adjust the # of try it plays on that screen as well?", "ideally, a user can see the full impact of all rule, physics and body changes", and on the design: "This is great - just be sure the user is well informed that these bodies are used in the sim yet not in the league."

- **One trial for everything picked and not applied yet**: rulebook picks, house rules, physics and bodies together. It opens from a rule change's review and from the Apply bar on the other League rules tabs.
- **A throwaway copy.** The same games are played by the league as it is and by a copy with every change in: same teams, same seeds. The league is only read; the copy's rules come from the same steps Apply and Confirm take (`applyPicks`, `withRules`), and a test runs a trial on a league where every part is write-protected.
- **Bodies.** In the copy every man at a changed position has the new shape. A shape the league already has isn't part of the change, so those positions are left as they are on both sides. The page says before, during and beside the result that the bodies are used in these test games only, that nobody in the league has changed, and which draft brings the first of them. If the reshape box is ticked the copy has everyone in the shapes, those applied earlier included, and it says instead that everyone changes on Apply.
- **How many games**: Quick 12, Standard 24, Deep 100 each way. Play more adds any of these to the games already played: game 13 is the same game whether you asked for 24 or for 12 and then 12. Stop finishes the few games under way and keeps them all; leaving the page drops those few and keeps the rest, until something is changed.
- **Only what is clear is told.** A change has to be bigger than luck makes 1 time in 270, whatever the size (3.2 standard errors at 24 games, 3.6 at 12, 3.0 at 100), so over its 13 counts about 1 trial in 20 shows something that isn't there (somewhat more if you keep adding games and look each time). Fewer than 6 games each way say nothing.
- **Coaches haven't adapted**, and it says so. The engine's own callers call both sides. Coach styles and practice time can't show in single games, so they aren't in the trial, and it says that too when they are picked.

- **Kicks and fumbles** come from each game's play log (the box keeps neither): with gravity at 0.6 points went from 41 to 110 a game with 2 more touchdowns, and nothing on the page said field goals.

## The wait, measured

Headless Chrome at 390 px on the one-page build, two cores, so one worker (the Moon, Mud and Hurricane presets). "Slowed" stops the page's whole process, workers included, three quarters of the time. The browser's own slow-down setting is not enough: it leaves the workers nearly at full speed (26 s became 34 s, not 104).

| | This machine | Slowed 4x |
| --- | --- | --- |
| Quick, 12 each way | 35 s | 161 s |
| Standard, 24 each way | 66 s | 349 s |
| Deep, 100 each way | 240 s | 1,400 s (23 min; it said 24) |

So the page first says a range from these (1.3 s and 7 s a game), and once 3 games are in, the time left at this device's own pace, which later choices use too. Not measured: a real phone, and more than one worker. The app opens up to four, so a phone with more cores should wait less than the slow figure.
