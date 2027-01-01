# NS: the two sliders

- 19:55 ET, 12-31 | ARMED NS: skills loaded, repo and push access confirmed, NF's switch (#810) on main, wake-ups every 30 minutes.
- 20:10 ET | Item 1 built: the Players slider. At 1.0 it is classic's own setting; 0 is a man's own tries only.
- 20:08 ET | Item 1's pull request opened (#836). NF's own film (#822) is on main, so the Coaches slider now does something.
- 20:15 ET | Item 2 built: the screen. Item 3 started: leagues playing two at a time.
- 20:50 ET | #836 merged (its first run was red: my own test was too slow, now smaller). The screen had a fresh review, pictures included: pass with nits, all but the smallest fixed.
- 21:40 ET | The screen merged (#848).
- 21:45 ET | For NF, on the 32-team leagues: `scratch/ns/` on `ns-slider_values`. A jobs file with `1 1 2027 6 big` and `2 1 2027 6 big` (then seeds 11 and 12), played by `scratch/ns/run.sh <jobs> <runs folder>`; `table.mjs` reads it. It is pinned to main as of 20:20 ET plus the Players slider: please play it from that branch as it is, so your leagues and mine are the same game. All of them are yours; I play none.

## What is measured, written down before the coaches results

- **Leagues:** 12 teams, 10 games each plus playoffs, full-length quarters, 8 seasons, New with every part on main at 20:00 ET (own film and the matrix; honest practice, borrowing and fading not in yet). Seeds 2027, 11 and 12, the same three in every row.
- **One slider at a time:** Coaches at 0, 0.5, 1, 1.5 and 2 with Players at 1, then Players the same with Coaches at 1. Then the pairs that look interesting, and 32 teams at Coaches 1 against 2.
- **Counted:** points a game and a drive (first two seasons, last three); how alike teams' plays and calls are (the share of snaps two teams' mixes have in common); how many teams run a new play in its first season and two seasons on; how spread out win shares and margins are.
- **The bar:** two settings differ when the gap between leagues from the same seed is more than twice its standard error and at least: 5 points a game, 5 points of alikeness, 5% of teams on a new play, or 2 points of win share. Smaller is "not shown". Three leagues a row can only show big differences.

## Early table: the Coaches slider (three leagues a row, 8 seasons, 21:40 ET)

Each gap is against Coaches 1.0 from the same seeds, ± its standard error.

| Coaches | Points a game, seasons 6-8 | Points a drive | Teams' plays alike | Teams' calls alike | New plays' share of snaps |
| --- | --- | --- | --- | --- | --- |
| 0 | 51 (-17 ± 1) | 2.2 (-0.8 ± 0.1) | 42% (-1 ± 4) | 50% (-3 ± 0) | 27% (-38 ± 6) |
| 1.0 | 69 | 3.0 | 42% | 53% | 65% |
| 2.0 | 60 (-8 ± 1) | 2.7 (-0.2 ± 0.1) | 53% (+11 ± 3) | 79% (+25 ± 3) | 70% (+5 ± 4) |

- **2.0 scores less than 1.0**, in all three leagues. My reading, not proven: with the whole league's film, defenses find answers sooner. At 1.0 an offense can still copy a good play it was beaten by, while a defense has a sixth of the film to learn what stops it.
- **2.0 makes teams alike**, their defensive calls most of all.
- **0 scores least** because good plays don't spread: a play stays with whoever drew it up.
- **Not decided:** this is before defenses got help on thin film (#850 and what follows it), which is aimed at exactly this gap. 1.0 against 2.0 is played again once those are in.

## First finding: a rule that pays for hurdles

With a house rule worth 6 points a hurdle, 98% of ball carriers' moves are hurdles in the **first** season, whether Players is at 0 or at 1 (one league each). Carriers work out what a rule pays by themselves, before anyone has learned anything, so the slider isn't what makes such a rule work. A 1-point rule is being tried next, where there is more left to learn. (My first try at it played with no rule at all: the script used an older build. Caught before any of it was reported, and those leagues are counted as what they were.)

## Questions for J

None yet.
