# Queue: new learning, and the planned items (2026-12-31)

Times are ET. "After NF" means NF's first PR is on main; until then, build on your own branch against the shapes in NF's first item.

## NF: the switch and the film (first; everyone builds on it)
1. `LearningConfig` in `src/league/learning/config.ts`: `system: 'classic' | 'new'` (default classic), `coaches: 1`, `players: 1`, `everything: false`, and one object per part so each can be turned off alone: `practice`, `personnel`, `borrow`, `fade`, `film`, `matrix`, `change`. Saved with the league beside adaptation speed; absent means classic; recorded by season as speed is; reaches games and workers (`gameFranchise` drops most sandbox settings). Thin hooks in the shared files. Tests: classic is bit for bit unchanged; a league switched to new and back carries on with classic's full memory. Land this alone, fast.
2. Film per team: before each week's film is merged for the league (`season.ts`), keep each team's own games, with who had the ball. The coaches slider reads it by the formula in new_learning.md.
3. Recognition with its own count and scale: a play faced 30 times must not read as 2% known. Games J plays still teach the defense that faced them.
4. Next-opponent scouting at every setting; copying only plays faced at 1.0 and below, and above it by the film's weight.
5. Film kept by rules, so a mid-season rule change fades the part played under the old ones. Speed Off fades nothing.

## NM: why scoring climbs (starts at once, no game code)
1. Phase 0 of the plan on classic, 10 seasons, at least 4 seeds each: control; recognition off; offense speed Off; invention off with copying on. Report the table early, then add seeds.
2. After the N lanes land: old and new staffs in the same league, half each, sides swapped. Margin written first. Then whole leagues on new.

## NP: honest practice and inventing (after NF)
Plan 1a, for the new system. Every staff invents every summer at every slider setting. Ideas are tried against the calls that staff has faced, for the idea's own personnel, on the same seeds as the yardstick, then confirmed on fresh snaps; only the confirming score becomes film. A play against itself passes at most about 5% of the time; a planted good idea still passes. Uses NX's matchups when they exist. Report how long a summer takes, before and after.

## ND: what defenses see (after NF)
Plan 1b, 1c, 1d: package choice learned by backs, tight ends and receivers; last year's tendencies fade as this year's arrive; a thin matchup borrows from the same kind of play and personnel first (`play_kinds.ts`). One PR each.

## NX: the matrix and the pattern finder (starts at once, in its own files)
Plan phase 4. Start from `test/realism/matrix.tune.ts`. Pool similar plays first; 30 to 100 fresh tries only on what stands out; flag on one set of snaps, score on another; hold mastery, familiarity and lineups fixed and recorded. What-if throws branch at the QB's decision, not the release. The result is the starting value film is shrunk toward. Must flag two-back passes in an aged league without being told. Report the cost for a summer on one core and with the browser slowed 4 times, and set a budget that keeps a phone summer reasonable. Then findings a staff may act on, and `everything` for the sandbox.

## NS: the two sliders (after NF)
1. Players slider: the lesson at 24 tries times the setting; 1.0 is classic exactly; 0 is own tries only. Check a house rule that pays for hurdles still changes play at 1.0, and say what 0 and 2 do.
2. The screen, in League rules by adaptation speed: which system (Classic or New, with one line on switching back), Coaches and Players, 0 to 2, 1.0 marked. Under each: what this number means now, and what lower and higher do. 390 px, dark and light, pictures in the PR.
3. Iterate on the values: 0, 0.5, 1, 1.5, 2 for each, then the pairs that look interesting; at least 3 seeds. Scoring over the years, how alike teams' books become, how fast a new play or a paying house rule spreads, parity. Say whether each 1.0 is right and what you would change. Coaches at 1.0 against 2.0 is the test J asked for before 1.0 is locked; include a 32-team league.

## NR: league start and rule changes (after NF)
Plan phase 6 and 1e, for the new system: at a new league's start and at each rule, physics or body change: reprice, a full-game trial every learning staff sees, what the change did to bodies and attributes (never general worth), then the matchups each staff may see. Lab values expire. Ball-carrier weight counts once. A small player-shape edit no longer resets learning (`sandbox/index.ts` writes `body.maxUnits` 5 over 3 for any shape). Show progress; time it.

## NE: defenses that evolve (starts 23:30)
Bring #801 up to date and find out why its shards are red (`ingame.test.ts`, "a defense that shows one coverage"). Then test its defenses with NX's matrix, inside the new system only, as its own switch. #801 itself stays held. `as-evo_speed` and `db-wire_books`: say what is already on main and what is not.

## PB: bugs on the page (starts at once)
1. Since #737: on defense with no call of your own, when they repeat a play, the snap shown can differ from the one recorded. Reproduce, fix, test.
2. Their staff's report follows the difficulty level: finish `sd-reads_by_level` (clashes in `season.ts`).
3. Words: "it says he in one line and its in the next" (#731); "EPA a snap" explained (#734). Is 12% for a 74-yard kick in the snow right (#741)? Look, and report.

## PL: the ball and laterals (starts at once; held for J)
1. The ball always held right: hand, forearm and ball as one piece, held to the ribs; no arm swap in the middle of a move; the ball stays in the arm through a slide. At most half an inch into the body. Check 3D_engine's catalog first.
2. Laterals on the center of the d-pad only, shown only when a teammate can take it; two taps still pick the next man; the center ignores taps for a moment after the snap, so a double tap on HIKE never pitches.

## PD: Learn to play (starts at once; held for J)
1. Moves in the drills: contact on touch, spins go round the tackler. Default taken: good timing always wins in a drill, bad timing doesn't. The real game's moves are not touched; write down what they need as a question.
2. Instructions read at a glance, like the stick and d-pad card: paused, one idea, a picture of where the thumbs go. The four Learn to play lessons first, then the other drills. In play: four words at most, beside what they are about.

## PC: player cards and coaches (starts at once; new looks held for J)
1. One line under his name: year, round, overall pick, team, position drafted at; "Drafted as a WR, now a RB"; undrafted men and prospects say so. A start-up draft pick must be saved to the man first. Made-up picks cleaned up for new leagues only.
2. Then former players who go on to be coordinators and head coaches: `co-coaching` and `co-who_teaches` (many clashes with main; rebuild rather than force the merge). It changes who coaches, so agree the shape with NF's config first.
3. Kicking stats in league games: `ks-roster_kicks`, then the switch-on as its own re-pin PR, held.

## QA: the whole thing on a phone-sized screen (starts 09:00)
Everything merged, plus the held screens, with the new system on: start a league, sim three seasons, change a rule, switch back to classic, go on. Plain bugs only, one small PR each.
