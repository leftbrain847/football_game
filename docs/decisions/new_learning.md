# New learning beside the old, with a way back

J, 2026-12-31: "Build and iterate on slider values. This new rules engine is a big change - I want a point documented that I can roll back to/ switch away from if needed. I intend to abandon the old system if this looks good, but just in case."

## Three ways back

1. **Switch a league back.** `LearningConfig.system` is `classic` (today's learning, the default) or `new`. Classic keeps recording its own film and memory even while `new` is making the calls, so a league switched back carries on with everything classic would have known. `new` keeps its state under its own key and never writes classic's.
2. **Switch it off for everyone.** The default stays `classic` until J says otherwise by pull request number. With it, every game and pinned result is the one it was, bit for bit.
3. **Go back in the code.** Branch `before_new_learning` is main at `3954327785897722bc3391de9ce21e1fa1b0d59b`, the last commit before any of this, all checks green. Never push to it or delete it. The live page then was build `b33ebf25`.

Classic is removed only in its own pull request, after J says so.

## The two sliders (J, 2026-12-31: "Coaches slider and players slider. Both default to 1.0"; "Your defaults sound fine to me")

How much a man learns from **other people's** experience. His own always counts in full. Adaptation speed is separate: how fast he learns.

| | 0 | 1.0 (default) | 2.0 |
|---|---|---|---|
| **Coaches** | Only plays they ran themselves | Both sides of every game they played; they scout the next opponent and may copy plays they faced | Every league game counts like their own (about what classic does) |
| **Players** | Only his own tries | The league's lesson at his position is worth 24 tries (exactly classic) | Worth 48 |

- **Coaches, 0 to 1:** the other side of their own games counts by the slider's value.
- **Coaches, 1 to 2:** other teams' games count by `w = (G^(c-1) - 1) / (G - 1)`, with `G` the league's games over the team's own. So 1.5 is halfway by feel in any size of league (4 times the film of 1.0 in a 32-team league), where a straight line would give 2.5 times by 1.1.
- **Players:** `DEFAULT_SHARED_FILM.tries` times the slider; `moveWon`'s lesson scales the same way.
- Both are numbers in config. The range, the curve and the meaning of 1.0 may be tuned from measurements; the reason goes here.
- A saved league with no setting is `classic`. New leagues too, until J switches the default.
- The settings screen says what 1.0 means and what moving either way does, in plain words.

## Decided by J, 2026-12-31

- Small fixes are tried before the matrix. Coaches invent every summer at every slider setting; ideas are tested against the defenses that staff has faced.
- Staffs learn only what a rule or physics change did to the worth of bodies, never their worth in general (`adjusted_overall.md` stands).
- No "Nothing" setting (adaptation speed Off is that). "Everything" (the whole matrix, tried or not) is a sandbox option, off.
- At adaptation speed Off, a rule change fades nothing.
- Defenses that evolve (#801) stay off until the matrix can test them.
- The older plan for one slider for everyone is replaced by the two above.
