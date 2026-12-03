# Franchise mode: design

The foundation the season sim, scouting and the draft build on. Code: `src/franchise/` (pure TypeScript, no DOM, no clock, no `Math.random`). Tests: `test/franchise/`.

## Entities

| Entity | Where | What |
| --- | --- | --- |
| `FranchiseState` | `types.ts` | The whole franchise as one JSON object: master seed, league, user team, clock, players, rosters, depth charts, id counter. |
| `LeagueSpec` / `TeamSpec` | `src/teams/` | Conferences, divisions and every team's look, reused as is. Their `roster` fields stay empty: players live in the franchise, so a team design can be shared without its players. |
| `Player` | `types.ts` | Fictional name, position, jersey, birth year, experience, height/weight, handedness, origin (a fictional school), true ratings (every engine key), potential, development curve, personality, traits, draft info. `injury` and `contract` are typed and reserved (`null` for now). |
| `Roster` | `types.ts`, `roster.ts` | Per team: `active` (≤ 53), `practice` (≤ 16), `reserve`. A player is on at most one list of one team; on none = free agent. |
| `DepthChart` | `depth.ts`, `roster.ts` | Per team, per formation slot (QB, RB, X, Z, H, Y, LT … LE, MLB, CB1, NB, FS … K, P, KR, PR): player ids, starter first. Each slot lists the positions that may fill it. |
| `SeasonClock` | `clock.ts` | `{ year, phase, week }`; phases `preseason → regular_season → postseason → offseason → draft → free_agency`, then the year turns over. |

Every count, range and curve is in `config.ts` (`DEFAULT_FRANCHISE_CONFIG`, `DEV_CURVES`, `TRAITS`, …) or `positions.ts` (`POSITION_SPECS`), each with its default documented.

## IDs and seeds

- Players: `p000001`, from `nextPlayerNo` in the state. Never reused, so a released player's id can't come back as someone else.
- Teams: their `TeamSpec.id`. Franchise: `fr_<seed in base 36>`.
- One master seed per franchise. Every generator takes its own seed from `deriveSeed(seed, label, ...)` (FNV-1a), e.g. `deriveSeed(seed, 'roster', teamId)`, so adding a generator never shifts what an older one draws and teams don't depend on build order. Same seed + same actions = the same franchise.

## Ratings: franchise to engine

Franchise players carry all 19 engine rating keys (`RATING_KEYS`: the 17 player ratings plus `kickPower` and `kickAccuracy`) on one **absolute** 0–100 scale: a corner's 91 speed is faster than a tackle's 52. The engine's ratings are **relative to the role** (50 = plays like that role's tuned default disk). `toEngineRatings` bridges them:

```
engine = 50 + (rating − baseline[position][key]) × scale      clamped 0–100, rounded
```

`baseline` (`POSITION_SPECS[pos].baseline`) is a league-average starter. So an average starter plays exactly like the engine's defaults and the tuned box score holds; a player 15 over his position's average is 15 over neutral. The generator (fr-gen) uses the same baselines as its means, so the scales can't drift apart. `scale` (`DEFAULT_RATING_MAP`) tunes how much talent matters on the field. OT, OG and C play the engine's `OL`; DE and DT play `DL`; K and P are read by special teams only. `overallOf` is a weighted mean per position for screens and sorting; the engine never reads it.

## Position fit (`src/franchise/fit/`)

Any player at any position, with the reasons. `fitAt(player, pos, { reps })` returns his effective ratings there, the engine ratings the sim plays, an overall on that position's scale (an average starter is 75 everywhere, so a 78 RB and a 78 CB are equally good at their jobs), each component against the average starter, notes and a one-line why ("64 RB: trucking 81, hands 80, speed 90, but elusiveness 45 and ball security 51").

1. **Body:** height and weight against the position's ideal (the generator's mean ± 1.5 sd is free); past it, each inch or 10 lb moves named ratings (`DEFAULT_BODY`): a 6'7" back runs high (agility, elusiveness), a heavy one trucks (strength).
2. **Familiarity:** 1 at home; elsewhere it starts from a related-position table (OT→OG 0.8, WR→RB 0.3, unrelated 0) and rises with snaps there, fastest early, to 1 at 600. Technique ratings (`DEFAULT_LEARNABLE`) lose up to 12 points until he learns the spot. `skillGrowth` is the development hook: technique below the position average grows with snaps (work ethic scales it); the season sim applies it.
3. **Overall:** weighted mean (`DEFAULT_FIT_WEIGHTS`) of ratings and composites (`COMPOSITES`: burst, trucking, vision, separation, pass pro, run push, …).

`rankAt(pos, players)` ranks candidates (auto-fill, the depth chart's candidate list, the league explorer); `bestPositions(player)` finds where he fits. Every weight is in `fit/config.ts` (`DEFAULT_FIT_CONFIG`).

## Save format

The save is the `FranchiseState` itself, as JSON (`kind: 'franchise'`, `version: 1`). Loading always runs `migrateFranchise` (one step per version in `FRANCHISE_MIGRATIONS`, never edited once shipped; a newer save is refused) and then `validateFranchise` (shape, ranges, ids, one list per player, roster limits, depth charts reference active players who can play the slot, id counter ahead of every id). A save that fails is never used. `extra` is room for additions before a version bump.

## Generation (fr-gen)

`generateFranchise(seed)` (`generate.ts`, settings in `genconfig.ts` `DEFAULT_GEN`): the league from `deriveSeed(seed, 'league')`, then per team (`deriveSeed(seed, 'roster', teamId)`) a plan of 53 + 16 by position, with tiers star / starter / role / depth / practice. Ratings are the position baseline + tier offset + the player's talent + per-rating noise, with body effects (heavier: stronger, slower; taller: more reach, less agility). Sums of uniforms stand in for a normal draw, so no `Math.log`/`Math.cos`. Each team gets 3–5 stars and leans towards one unit (passing, running, front, secondary) and is thin in another, so rosters are balanced but different. Age and experience by tier; potential = overall + room to grow until his curve's peak. Names come from original lists (`names.ts`), unique in a league; schools are invented. `autoDepthChart` fills slots in `fillOrder`, one start per player per side, natural positions first.

## Bridge to the engine (fr-bridge)

`bridge.ts`: `lineupOf(state, teamId)` resolves a depth chart into healthy players with engine ratings. `personnelFor(play, offense, defense)` maps them onto one play's formation spots: QB; receivers by the playbook's letters (`slotsOf`: X, Z, Y, H, RB; a second back or tight end takes RB2/Y2, extra wideouts the H list); the line left to right (LT…RT); defensive linemen left to right (LE, LDT, RDT, RE), linebackers (WLB, MLB, SLB), corners in cover order (CB1, CB2, NB), safeties (FS, SS). A slot that runs dry takes the best unused player from `BRIDGE.fallback`. `withPersonnel` writes their ratings into `PlaySetup.ratings`. `kickersOf` gives special teams' `Kicker`s. In the game, `nextPlay`/`simTheirDrive` take optional `Lineups`; the pick flow gives league teams their rosters (`generateFranchise(leagueSeed, { leagueSpec })`), your own teams play neutral, and the HUD shows the passer, the selected receiver and who made the play by number and name, with real numbers on the jerseys.

## Saves (fr-save)

`save.ts` (pure): `writeSave` wraps the state as `{ kind: 'franchise-save', format: 1, meta, data }`. `meta` holds the name, team, season and a FNV-1a checksum of the data text. `readSave` refuses bad JSON, a checksum mismatch (a cut-off or edited file), newer formats and anything that fails `validateFranchise`, and migrates old versions. It also accepts a bare FranchiseState. Export and import use the same text, shown in a textarea to copy and paste. `src/client/franchise/store.ts` uses IndexedDB, falling back to localStorage and then memory. Each slot holds `save`, plus a `backup` (the save before it) and a transient `next`. A write goes to `next`, is read back and checked, and only then becomes `save`. Load falls back to `backup` when `save` is damaged. The menu's Franchise screen lists slots (8 by default, `DEFAULT_SAVE_CONFIG`) and offers new / load / export / delete / import. A franchise home shows the roster and plays a game with both teams' rosters.

## Depth chart (`src/franchise/chart/`)

Per team, per personnel package, per slot: players in order, starter first. Packages (`PACKAGES`): offense base (11), 2-minute, short yardage (12), goal line (22); defense base 4-3, nickel, dime, goal line; special teams field goal (K, holder, snapper), punt, kick return, punt return. `packageFor` picks one per snap: goal line inside the 3, short yardage on 3rd/4th and 2 or less, 2-minute under 2:00 when a clock is known; defense follows the engine's package call (`base43`, `nickel`, `dime`), with goal-line D in place of base.

- **Any player, any slot.** Each slot is judged at one position through the fit model (returners, holder and snapper with their own weights), so out of position is allowed and priced; a starter under 50% familiar is a warning. fr-model's eligibility check is now a warning too.
- **Moves** (pure, new state): `setSlot`, `placePlayer` (placing a starter where another starts swaps them), `swapStarters`, `toggleLock`, `setShares`, `autoFill` (best fit per slot in package priority, one start per player per package, locked slots kept).
- **Rules:** `packageIssues` (11 on the field; offense one QB, five linemen, seven on the line), `chartIssues` (enough healthy players, every slot has a healthy starter, no double starts, active players only).
- **Ratings:** `unitRatings` (passing, rushing, protection, pass rush, run defense, coverage, special; offense, defense, team), `packageRating`, `ratingDeltas(before, after)` for the delta badges.
- **Rotation:** `snapShares` (defaults per slot, e.g. RB 70/30, DT 70/30), `pickForSnap` (whoever is furthest behind his share, resting anyone tired past 0.6), `tickFatigue`. A hook: the engine doesn't rotate yet.
- **Storage:** `state.extra.depth` (`{ teams, reps }`), no version bump. A team without one derives its chart from the fr-model chart. Every write mirrors back onto `state.depthCharts`. `recordSnaps` adds snaps per position (familiarity).
- **Bridge:** lineups carry each slot's fit ratings and one lineup per package (`packagedLineupOf`). `nextPlay` sends each side's package (`lineupFor`), and a package's starters fill spots no slot names before any fallback does.

## Trades: what a player is worth to each team (trade-value)

Code: `src/franchise/trade/` (settings `DEFAULT_TRADE_CONFIG` in `trade/config.ts`, every knob documented). Value is always **to one team**, so two teams disagree about the same player, and that disagreement is what a sharp general manager trades on.

- **Player value** (`playerValueTo`): the team's read of his current level (fit model at the position, plus its scouts' error) and of his room to grow (larger error), growth counted by age and by what the team is playing for; then `starterValue × positionWeight × scheme × 2^((effective − 75) / doublingPoints)`, times his role on THAT team's depth chart (starter / backup / buried, blended near the line so a one-point misread can't change the price much), a need bonus when they're thin, years left against the team's horizon, and a contract factor (a stub until contracts exist).
- **Where undervalued players come from**, on purpose: a team's scouts misread its own players a little (`ownPlayerFactor`); AI teams value a player only at his listed position (the 238-lb end who'd be a starting back is priced as a buried end); a deep team prices its fourth corner as a backup when he'd start for you; rebuilders and contenders weigh age and growth differently.
- **Picks** (`pickValueTo`): slot value (`firstPick × decayPerPick^(n−1) + floor`) at the projected slot (weakest team first), future years leaning to mid-round and discounted per year; rebuilders pay more for picks, contenders less. Ownership: traded picks only, in `extra.trade.pickOwners`.
- **Verdict** (`evaluateTrade`): accept / counter / decline, an interest level 0..1 and reasons in plain words. Anti-exploit rules, each a config knob: at most 5 pieces a side; diminishing returns on quantity (best piece in full, then ×0.55 each); a roster-spot cost for every incoming player, plus a real cut past 53; a star isn't sold for a pile (best piece back ≥ 55 % of him); the AI wants a 5 % margin on its own read; outsiders believe only part of a ceiling they can't check and lean on the league consensus (so shopping a scrub to 31 teams can't find a sucker); the trade window and deadline (week 9).
- **Seams**: `TradeModels` holds `fit` (the position-fit model), `scout` (team reads; scouting can replace it), `pickValue` (the draft's chart can replace it) and `contract` (contracts and the cap).

## The franchise hub (franchise-loop)

Title → Franchise → a slot or New franchise (saved to a free slot at once) → the hub (`src/client/franchise/hub.ts`): Play a game, Depth chart, League explorer, Roster, Save, Export. Every screen reads and writes the one loaded franchise. Depth chart edits are saved when you leave the chart; explorer views (`extra.explore.views`, save version 2, `explore/saved.ts`) and trades are saved at once. Games use `matchLineups` on that state, so both teams play their saved charts. The explorer's Move to… opens the depth chart on that position's first slot with the player picked out (compared with the starter); a candidate row's ⓘ opens his card. Trade for him is one sheet: your picks and players, `evaluateTrade`'s verdict and reasons live, and Accept runs `executeTrade` (`trade/execute.ts`: players change rosters and leave their old team's stored chart, which refills; pick owners update; a team past 53 releases its named or lowest-rated player, shown in the sheet). The AI never starts a trade.

## Start modes and the draft (`src/franchise/draft/`)

New franchise → how to start: **Preseason** (full rosters, today's behaviour), **Before the draft** (full rosters plus a rookie class; the draft comes first) or **Full draft** (every player in one pool, empty rosters, every team drafts a whole roster in snake order). `startFranchise(seed, mode)`; every number in `DEFAULT_DRAFT_CONFIG` (`draft/config.ts`).

- **Class** (`class.ts`): `rounds × teams × perPick` prospects from `generatePlayerCore` with a rookie age and tier odds, positions in the roster plan's proportions, one seed per prospect. They are free agents until drafted. (The parked scouting branch's hidden-truth layer sits on top of this later.)
- **Order**: rookie draft weakest first by the trade model's team strength, same order every round, traded picks to their owner; full draft a seeded shuffle, snaked. The clock shows the draft phase of the year before the season.
- **AI boards** (`board.ts`): each team's value of each pool player is the trade model's role-free talent value (`talentValue`: its scouts' read through the fit model, position weight, scheme, years left) times seeded board noise; at its pick it takes the best of each position's top player, priced by his role on its roster (starter / backup / depth) and its need (below the roster minimum, below its target, or a surplus that halves per extra). In a full draft a team whose remaining picks only just cover its missing minimums must take one of them. Boards are rebuilt from the franchise, never saved.
- **Moves** (`draft.ts`): `makePick` (the person), `simPicks(n)`, `simToUserPick`, `simRound`, `simRest` (sims pick for the person's team too, except "to my pick"), `suggestPick`. `finishDraft` puts draftees on rosters (rookies get `DraftInfo` and a free jersey), cuts teams back to 53 + 16 (lowest overall plus a share of potential first, never under a position minimum; young cuts to the practice squad), rebuilds depth charts and moves the clock to the preseason.
- **Save**: the draft lives in `extra.draft` (version 4; old saves migrate to `null`), checked on load by `draftErrors`. The draft room saves after every pick or sim, so it resumes at the same pick.
- **Draft room** (`src/client/franchise/draft.ts`): on-the-clock banner, recent picks, sim controls, the explorer's table and chips over the available players, select → Draft or Card. When the last pick is in it finishes the draft and opens the hub.

## What later PRs add

1. **fr-gen**: seeded players (position bodies and rating spreads around the baselines, age and experience, star/starter/role/depth tiers so 32 rosters are balanced but different), a large original name list with a test against a fixture of famous real athletes, fictional origins, auto depth charts.
2. **fr-bridge**: a team's depth chart to the engine's personnel per formation (who's on the field, their engine ratings), and a minimal flow: pick a franchise team and the play screen uses its players' names, numbers and ratings. Quick play stays as is.
3. **fr-save**: IndexedDB (localStorage fallback) save slots, export/import as copy-paste JSON, validated on load.
4. Later (other work): the season sim (schedule, results, injuries, development by `DEV_CURVES`, aging, retirement), scouting (estimates of the true ratings, potential and personality), the draft, contracts and the cap (`contract`), free agency and trades.

## Open questions for J

- Rating display: show the absolute 0–100 numbers, or scouting grades/words instead of numbers?
- `scale` 1: is a +20 starter enough of an edge on the field? Tune with `npm run tune` once fr-bridge lands.
- Roster sizes 53 + 16 and an 18-week season mirror pro football; keep or shorten for a phone session?
- Fullbacks and long snappers aren't positions yet (backs and centres cover them).
- Trades: should AI teams ever imagine a position change (today: never, so it's the player's edge)? Is a 5 % AI margin the right difficulty, or should it scale with a difficulty setting?
