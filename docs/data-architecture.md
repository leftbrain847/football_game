# Data architecture: from every snap to "what changed"

J (2026-12-04): "A larger overall data architecture picture has to be designed first." The league "has to do a
better job conveying what took over the league over time and how things changed. Large range of influences that will
only grow." "You're already doing this oddly well, it's just very awkwardly organized and not aggregated in useful
ways." "Taps on plays should show moving disk and arrow depiction." "You can see the first time an emergent behavior
occurred in year 83 that swept the league." "The user should be able to design plays too… if it's legal it ships."

North star: any rabbit hole you want, quick (one play, one idea) or deep (100 seasons of a rule change), on a great
game. This doc is the plan; nothing here is built yet except the play log (#111).

Numbers marked *measured* come from code or test runs; *guess* means not measured yet.

---

## 1. The picture in one line

**Snaps → play log (raw) → season rollups → influences → screens.** Each layer is computed only from the one
before it, so a screen never scans raw rows, and a new idea ("how heavy are the running backs?") is a new rollup and
a new influence, not a new save format.

| Layer | What | Where | Kept |
| --- | --- | --- | --- |
| 1. Raw | every play, replayable (`src/league/playlog.ts`) | IndexedDB, per season, packed | tiers (§3) |
| 2. Rollups | per-season counts and sums by key | IndexedDB, per season, small | forever |
| 3. Influences | a registry of "things that can take over" computed from rollups | code (no storage) | n/a |
| 4. Screens | Eras timeline, family pages, play view, tables, designer | `src/client/league/` | n/a |

Today's pieces, and where they land:

| Today | Problem | Becomes |
| --- | --- | --- |
| `SeasonSummary.tape` (by play, call, carrier body, situation, matchup) | aggregated before we know the question; old seasons slimmed (`film.ts`) | a rollup (layer 2), rebuilt from raw |
| `AdaptState.lore` (born, died, peak teams, snaps) | only invented plays, only teams-with-it-in-book | the family timeline rollup |
| `almanac.ts` (play of the year, copycats, styles, diversity) | each fact hand-built from a different source | influences over one rollup format |
| `longrun/record.ts` `SeasonRecord` (families, top 5) | only on the Actions runner | the same rollup code, run in the game |

---

## 2. Layer 1: the play log (raw)

Built in #111, opt-in. A star schema:

- **`fact_play`**: one row per snap.
  - *Situation:* quarter, clock, score, down, distance, yards to goal, spot.
  - *Inputs:* the snap seed and program seed, the program, its origin and family, the defensive call, the context (mastery and familiarity), extra layers.
  - *Players:* the 22 on the field, as two unit keys.
  - *Outcome:* result, yards, EPA, carrier slot, ticks, and a state check.
- **`fact_input`**: one row per human input on a live play.
- **Dims:**
  - game (seed, teams, rule overrides, engine version);
  - player versions (a new version only when ratings or body change);
  - unit, program (full JSON), call, family, context, layer.

**Size (measured, #111):** about 64 B per packed row, about 127 rows per game.

- **A season:** 285 games, about 36,000 rows: about 2.3 MB of facts and about 0.3 MB of dims, so about 2.6 MB, not gzipped.

**Gaps to close:**

| Gap | Fix |
| --- | --- |
| Kicks aren't logged | add `kind`s for kickoff, punt, field goal, XP (seeded, ~15 rows a game) |
| Live games don't record | the screen calls the `LogWriter` seam |
| Season and week not on worker jobs | add both to `GameJob` |
| Logging is opt-in | turn it on for every league season once storage exists |

---

## 3. Storage

**Where:** a new IndexedDB database, `football-game-plays`, separate from the franchise save (the save stays small and portable). One record per season per franchise:

| Store | Key | Value |
| --- | --- | --- |
| `raw` | `[franchise, year]` | packed warehouse, gzipped with `CompressionStream` (built into the browser: no dependency) |
| `rollups` | `[franchise, year]` | the season's rollups (JSON, small) |
| `flagged` | `[franchise, year, game, n]` | single plays kept forever (firsts, records, big plays, user stars) |
| `engines` | `engineVersion` | an archived replay engine (§5) |

**Budget:**

| | Raw, not gzipped | Raw, gzipped (*guess* 2.5×) | Rollups (*guess* ~40 KB a season) |
| --- | --- | --- | --- |
| 1 season | 2.6 MB | ~1 MB | 40 KB |
| 50 seasons | 130 MB | ~52 MB | 2 MB |
| 100 seasons | 260 MB | ~104 MB | 4 MB |

**Retention tiers** (a setting; defaults are a *guess* at "deep but phone-safe"):

| Tier | Holds | Default |
| --- | --- | --- |
| Hot | every row, replayable | last 10 seasons (~10 MB gzipped) |
| Flagged | single plays, replayable | forever: every first-of-a-family, each season's top EPA plays, records, any play the user stars (~200 a season, ~15 KB) |
| Rollups | every season | forever |
| Archive | every row of every season | optional: "keep everything" setting, or export |

So 100 seasons on the defaults is about 10 MB of rows, 1.5 MB of flagged plays and 4 MB of rollups. "Keep
everything" is about 100 MB (*guess*).

**Compute:** rollups are built in the sim worker (`src/league/remote.ts`) at the end of each season, from that
season's raw rows. The main thread never touches raw rows except to replay one play. Rebuilding every season's rollups
after a new rollup ships: a worker job over the hot and archived seasons. Older seasons get it only where raw rows are
kept; the screen says "from 2041" when that's all it has.

**Export:** a season's packed file as a download (`.fgplays`), plus CSV of `fact_play` with dims joined, for
spreadsheets and outside analysis. The Actions sim runner (`sims.yml`) writes the same files as artifacts, so a
100-season run on GitHub can be loaded into the game and browsed.

---

## 4. Layer 2: rollups (per season)

One generic shape: `Rollup = { key: string; dims: Record<string, string>; n: number; sums: number[] }` where `sums` are
fixed measures: snaps, yards, EPA, success, touchdowns, turnovers, and explosive plays (20 yards or more).

**Cubes built every season** (each is a group-by over `fact_play`):

| Cube | Grouped by | Answers |
| --- | --- | --- |
| `family` | family | what the league ran, and how well |
| `familyTeam` | family × team | who ran it, how much |
| `familySit` | family × situation (early/late × short/medium/long) | where it's used |
| `call` | defensive call | what defenses called |
| `matchup` | call × family | what answered what |
| `carrier` | carrier position × weight bin × height bin | body-type trends |
| `unitBody` | side × slot group (OL, DL, LB, DB) × weight bin | size of the lines, the secondary |
| `team` | team | each team's identity (run share, depth of throw, pace) |
| `situation` | situation | league-wide tendencies (4th-down rate, deep share) |

**Event rollups:**
- `firsts`: the first snap ever of each family, call or program, as a key to a flagged play.
- `spread`: who copied whom this offseason, from `BookEntry.from`, as graph edges.
- `births`/`deaths`: from `OffseasonReport`.
- `rules`: the season's rulebook.

**Lifecycle, per family across seasons** (computed from the cubes, not stored):
- born (first snap);
- peak share and peak year;
- first season over 10% share ("took over");
- decline (share halved from peak);
- gone (no snaps).

---

## 5. Replay across engine versions

A row replays exactly only under the engine that played it (`PLAY_LOG.engineVersion`, tied to the golden fingerprint).

| Option | Exact? | Cost |
| --- | --- | --- |
| **A. Archive replay engines** (recommended) | yes | each engine version's `engine/src` built as one replay-only module (*guess* ~150 KB gzipped), shipped beside the app under its version and loaded on demand |
| B. Accept drift | no: the play shown may differ; the state check flags it | none |
| C. Store full tracks for flagged plays | yes, for those only | ~22 players × ~60 ticks × 2 numbers ≈ 5 KB a play: fine for flagged plays only |

**Recommendation: A for everything, C as a backstop for flagged plays** (a "first ever" play must always show what
really happened).

**The play view** (a tap on any play anywhere):
1. **Still:** the formation and every route drawn as arrows, the ball's path, the carrier's track, and where it ended.
   This reuses the game screen's SVG diagrams (`src/client/game/diagram.ts`), drawn from the replayed `PlayState`.
2. **Animated:** disks moving along their real tracks, tick by tick, with play, scrub and speed controls (0.25× to 1×).
   SVG, no WebGL, so it works in the sprint demo and the Play build.
3. **Fields:** the row's every column joined to its dims (situation, call, family, both lineups with bodies, outcome,
   EPA), as a table under the picture.
4. **Watch in 3D:** the same row fed to the game screen (Watch mode).

---

## 6. Layer 3: influences (the extensible part)

An influence is anything that can take over the league. Each one is a registry entry; adding one is a code change of
about 30 lines, with no change to storage.

```ts
interface Influence {
  id: string;                 // 'family', 'call', 'carrierWeight', 'olWeight', 'rule', 'userPlay' …
  label: string;              // "Concept families"
  /** Series over seasons from the rollups: one line per thing (a family, a weight bin). */
  series(r: SeasonRollups[]): { thing: string; label: string; points: { year: number; share: number; epa: number }[] }[];
  /** What counts as an event worth marking on the timeline. */
  events(r: SeasonRollups[]): TimelineEvent[];   // took over, peaked, fell, first seen, answered by …
  draw: 'shareCurves' | 'bins' | 'graph' | 'list';
}
```

**First influences (all computable from the cubes in §4):**

| Influence | Takes over when | Drawn as |
| --- | --- | --- |
| Concept families | share ≥ 20% (the long-run verdict's dominance rule, `DEFAULT_VERDICT_CONFIG`: EPA ≥ league + 0.5 and ≥ next + 0.10) | share curves |
| Defensive calls | share ≥ 25% (*guess*) | share curves |
| Answers | a call holds a dominant family under league EPA | "X answered by Y in 2047" |
| Ball-carrier body | median weight moves ≥ 10 lb across 5 seasons | binned bars per season |
| Line size | OL or DL median weight moves ≥ 10 lb | binned bars |
| Run/pass, depth of throw | league share moves ≥ 10 points across 5 seasons | one line |
| Rules | any change (from `rules`) | a flag on the timeline |
| Innovation | births per season, copies, book diversity (today's `diversity`) | bars |
| User plays (§8) | a user-designed program reaches a second team | flag plus share curve |

The thresholds are config (`InfluenceConfig`). The long-run verdict (`longrun/verdict.ts`) moves onto the same
influences, so the Actions runner and the game judge "took over" the same way.

---

## 7. Layer 4: the League redesign

**The front page is "What changed", not a list of champions.** Seasons, Hall and Rules stay as tabs behind it.

```
┌ League · 2031 ───────────────── ⏵ Sim ┐
│ WHAT CHANGED                          │
│ ▲ Dig family took over (31% of snaps) │
│ ▼ Cover 3 fell under 10%              │
│ ⚑ Rule: XFL tries (from 2029)         │
│ ★ First snap of Wheel-deep: TUC 2030  │
├───────────────────────────────────────┤
│ ERAS                                  │
│ 2027 ──────2031──────────2040──── now │
│  ⚑XFL    ███ dig  ▒▒▒ pressure       │
│ [share curves, top 5 families]        │
│ [calls strip under it]                │
├───────────────────────────────────────┤
│ Families · Calls · Bodies · Teams     │  ← influence chips
└───────────────────────────────────────┘
```

1. **What changed:** the newest season's events, plain sentences from `events()`, newest first, each tappable.
2. **Eras timeline:** the whole history across the top, rule changes as flags, eras shaded where one family
   dominated, and share curves for the top families with calls underneath. Pinch to zoom, tap a year.
3. **Influence chips:** switch the curves between families, calls, bodies, teams and user plays.

**Family page** (tap a curve or an event):

```
┌ ‹ Dig · in/5–15/normal ───────────────┐
│ Born 2027 (base) · peak 50% in 2033   │
│ Took over 2031–2039 · answered by     │
│   Poach (2038)                        │
│ [share + EPA curve]                   │
│ First snap ▶  Best snap ▶  Last ▶     │  ← play view
│ Teams by season (heat strip)          │
│ Variants (programs in this family)    │
│ Who copied whom (spread graph)        │
└───────────────────────────────────────┘
```

**Year page:** that season's events, the rules in force, its share bars, champion and leaders (today's Seasons
content), and its flagged plays.

**Tables everywhere:** every list has a "Table" toggle. It reuses the explorer's grid (`src/client/explore/grid.ts`:
sort, filter, virtual scroll) over the cubes: one row per family, call, team or season, every measure a column.

---

## 8. Play designer

**"If it's legal it ships."** The designer only checks legality; there's no balance check, because the league finds
what's broken.

- **What you build:** a `PlayProgram` (`src/league/adapt/program.ts`), the same thing the AI staffs invent.
  - *Formation:* pick the five eligibles' roles and the QB depth.
  - *Routes:* per receiver, from the route library, or drawn as waypoints with an end (the `RouteGene` the engine already runs).
  - *QB:* drop or boot, play action (`fakeRunId`), and the read order.
  - *Run plays:* a run from the library, to the strong or weak side.
- **Legality** (`validateProgram`, pure, tested). Only the rules of football and engine limits:
  - five eligibles and seven on the line (the engine's formation);
  - waypoints on the field;
  - no route ending behind the QB for a pass target unless it's a screen;
  - read order made only of receivers who run routes;
  - a run id that exists.
- **How it ships:**
  - Saved as a program with `origin: 'user'` (a new `PROGRAM_ORIGINS` value, a new `BookEntry.origin`).
  - Added to your team's book; you can also gift it to any team.
  - From then it's like any invented play: called by situation EPA, filmed, copied (`learn.ts` copy by fit, mastery and proof), mutated into variants, dropped when it stops working.
- **On the Eras view:** a user play gets its own flag, "Your play *Granite Slice* reached 4 teams (2033)", and the User plays influence follows its family and its descendants.
- **Descendants:** for that to work, a copied or mutated program needs a parent. A new `parent` field on `BookEntry`,
  set by `learn.ts` when it copies or invents from a seed program, makes the family tree exact.

**Screens:**
- Draw on the same SVG field as the play view: drag receivers, tap to add waypoints.
- **Try it:** runs your play 200 times against each defensive call, in a worker, as a quick table of EPA by call.
- **Watch it:** plays it on the game screen.

---

## 9. Build plan (small PRs, each shippable)

Ordered for the fastest visible payoff:

| # | PR | Visible result |
| --- | --- | --- |
| 1 | **Play view (still + disks)** from a replayed row, opened from the existing Plays tab's play page (first, best and last snap from this season's log) | tap a play, see it drawn and moving |
| 2 | **Storage**: `football-game-plays` DB, gzip, logging on for league seasons, hot tier and flagged plays | the log survives reloads; old seasons' firsts are kept |
| 3 | **Rollups v1** in the worker: family, call, carrier, team, situation, firsts, spread | nothing new on screen; tests |
| 4 | **Influences v1 + "What changed" card** at the top of the League screen | the first story view |
| 5 | **Eras timeline** (share curves, rule flags) | the front page |
| 6 | **Family page** (lifecycle, teams strip, spread graph, play links) | drill-down |
| 7 | **Tables toggle** on every list | "many more fields" |
| 8 | **Kicks logged + live games recorded** | every play, not just snaps |
| 9 | **Play designer v1** (library routes, legality, ships to your book) | design a play, watch the league take it |
| 10 | **Designer v2**: drawn routes, Try it, descendants (`parent`) | user concepts evolving |
| 11 | **Archived replay engines** | year-83 plays replay exactly after engine changes |
| 12 | **Export** (`.fgplays`, CSV) and loading runner artifacts | 100-season runs from Actions, browsed in the game |

PR 1 alone answers "taps on plays should show moving disk and arrow depiction". PRs 4–5 answer "what took over and how
things changed".

---

## 10. Decisions for J

1. **Retention default:** last 10 seasons of every play, plus flagged plays and rollups forever (~15 MB per 100
   seasons). Or keep everything (~100 MB *guess*)?
2. **Old engines:** archive a replay engine per version so old plays replay exactly (recommended), or accept drift?
3. **Front page:** make "What changed" plus Eras the League screen's first view, with Seasons a tab behind it?
4. **"Took over" thresholds:** The long-run verdict's dominance rule for families (share ≥ 20%, EPA ≥ league + 0.5, ≥ next + 0.10); what
   for calls and bodies (proposed: calls ≥ 25% share; bodies a 10 lb median move over 5 seasons)?
5. **Play designer reach:** your team only, or any team (gift a play to the league)? And may the AI mutate a user play
   freely (yes = evolution; the original stays yours)?
6. **First PR:** the play view (still + moving disks) first, as proposed?
