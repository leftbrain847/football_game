# Design system

One look across the whole game: dark, quiet, numbers first, one gold accent. Everything here is CSS classes and small DOM helpers, so it works under the host's `'self'`-only CSP: no inline styles, nothing loaded from another origin.

## Files

| Path | What |
| --- | --- |
| `src/client/ds/tokens.css` | every token, in one `:root` block (the old `--c-* --sp-* --fs-* --fw-*` names and aliases such as `--bg`, `--accent` all still resolve; a test holds that) |
| `src/client/ds/fonts.css` | the one `@font-face`: Inter (variable, weight 100–900, optical size), latin and latin-ext, from `src/client/fonts/` |
| `src/client/fonts/` | the woff2 files, `Inter-OFL.txt` (SIL Open Font License 1.1), `inter_licence.ts` (the same text for the Licences screen) |
| `src/client/ds/components.ts` + `.css` | the components below |
| `src/client/ds/data.ts` | pure helpers: number formats, sparkline geometry, table sorting (tested in `test/client/ds.test.ts`) |
| `src/client/shell/` | the app shell: bottom nav on phones, side rail from 900 px |

`styles.css` imports fonts, tokens and components first; screen stylesheets (`title.css`, `franchise.css`, `game.css`, …) use the tokens only.

## Tokens

- **Surfaces:** `--c-bg` (#07090c) and `--c-surface-1…4`, each a step lighter. Lines `--c-line`, `-2`, `-3`. Ink `--c-ink` (text), `-2` (secondary), `-3` (labels), `-4` (disabled).
- **Accent:** one, gold `--c-accent` (#f5c644) with `-2`, `-soft`, `-line`, `--c-accent-ink` for text on it. Use it for the one primary action and the selected state, not for decoration.
- **Status:** `--c-good`, `--c-bad`, `--c-warn`, `--c-info`. Reserved for state, always with a word or icon, never as a chart series.
- **Type:** `--font-sans` (Inter, then system fallbacks). Sizes `--fs-2xs` … `--fs-4xl`, `--fs-display` (fluid). Weights `--fw-regular` 400 … `--fw-black` 860. Tracking `--tracking-display/-title/-body/-label`. Numbers use `.num` / `.tnum` (tabular figures, `--font-features-num`).
- **Space:** `--sp-0…16` on a 4 px base. Radii `--r-xs…--r-pill`. Elevation `--e-1…3`.
- **Motion:** `--dur-*`, `--ease-*`. Under `prefers-reduced-motion: reduce` every transition and animation collapses to near zero (end of `styles.css`).
- **Layout:** `--page-max` (40 rem reading column), `--page-wide`, `--tap` / `--tap-lg` (44/52 px minimum targets), `--nav-h`, `--rail-w`, safe-area insets.

## Chart palette

Categorical `--viz-1…8` in fixed order (never cycled; a ninth series folds into `--viz-other`), sequential `--viz-seq-1…7` (one hue), diverging `--viz-neg … --viz-mid … --viz-pos`, and the chart surface, grid, axis and label inks. The categorical set `#338ced, #e76624, #00a888, #d28e05, #e24d8b, #0aac23, #9887ef, #eb6263` was run through the dataviz validator in dark mode on the chart surface `#12161d` and passes every check (lightness band, chroma, colourblind separation of neighbours, normal-vision floor, contrast). Text never wears a series colour. One axis per chart.

## Components (`src/client/ds/components.ts`)

- `pageHeader({ kicker, title, sub, actions, crumbs, big })`, `breadcrumb(crumbs)`
- `section({ title, sub, aside, className }, children)`, `card(children, { onClick, label })`, `grid(children)`
- `statTile({ label, value, unit, delta, spark, note, onClick, hero })`, `statRow(tiles)`; `delta` shows `+0.12` / `−3` with a good/bad tone (`goodWhen: 'down'` for things like points allowed)
- `segmented(items, on, pick, label)`, `setting(title, help, control)`
- `dataTable({ columns, rows, sort, onRow, rowClass, caption, limit })`: sticky header, click to sort (numbers high-first, text A-first, empties last), stable
- `skeleton(lines)` (loading), `facts(pairs)`, `button(label, onClick, kind)`
- From `data.ts`: `fmtInt`, `fmtNum` (real minus sign), `fmtDelta`, `fmtPct`, `sparkline(values, { area, dot, tone, label })` (SVG as data, classes only)

Existing helpers in `src/client/kit.ts` (`page`, `appBar`, tiles, empty states, tabs, sheets) are restyled to the same tokens and stay the way most screens are built.

## Shell

`installShell()` (from `main.ts`) adds the nav: Play · League · Team · Explore · Design. The shell imports no screens; screens register callbacks:

- `setShellHome(home, franchises)`: the title screen and the franchise list.
- `setShellFranchise({ label, team, league, explore, design })`: the hub registers its own openers when a franchise opens (`null` when it closes). Without a franchise, every tab but Play opens the franchise list.
- `markRoute(route)`: a screen marks which tab it belongs to.

Full-screen tools hide the nav (`.game`, `.intro`, `.xp`, `.dc`, `.te` as the root of `#app`). **Insight:** League opens the League section, whose Story tab is `mountLeague` (src/client/insight); Explore opens `mountExplore` over this league's plays on this device (`insightExplore` in `src/client/franchise/hub.ts`, the source built with `storeSource`). The player table stays on the hub as the League explorer tile.

## Rules

- Classes, never `style=` attributes or inline `<style>`; SVG built as data (`svg.ts`).
- Player text goes in as text.
- New colours come from tokens; a new chart colour is a new validated palette, not a hex in a screen.
- Phone first (390 px), then check 1280 px with the side rail.
- Fonts: Inter only, self-hosted. It is under the SIL OFL 1.1 (an asset, not an npm dependency); its licence is shown on the Licences screen. Removing it is one line: drop the `fonts.css` import in `styles.css` (the system fallbacks take over).

## Accessibility

- **Contrast:** text inks (`--c-ink`, `-2`, `-3`), the accent and the status colours read at 4.5:1 or better on the page and on surfaces 1–3; ink on the accent and on the selected fill too; the focus ring is 3:1 on every surface. `test/client/ds.test.ts` computes these from `tokens.css`, so a token change that breaks one fails the build. `--c-ink-4` is for disabled and decorative text only.
- **Focus:** every button, input, link and `[tabindex]` element shows a 2 px gold ring on keyboard focus (`:focus-visible`).
- **Targets:** 44 px (`--tap`) for anything you tap. Compact chips and tabs draw at 36 px and take a 44 px tap through an invisible band (`::after`).
- **Motion:** `prefers-reduced-motion: reduce` turns animations and transitions off (held by a test).
- **States:** `emptyState(...)` (kit) for nothing yet, `skeleton(...)` for loading (the franchise list shows one while a franchise is built or read), toasts (`role="status"`) for errors after an action.

## The game screen on a phone held sideways

From 280 to 560 px tall in landscape the field fills the screen: one row along the top (leave, Controls, the score bug with its situation beside it, sound, settings); the pickers and route chips dock as a panel on the right while the 3D canvas and its overlay narrow to the space beside it (`viewport()` in `src/client/game/screen.ts` reads the canvas's box, so the camera frames the play there); the dial sits under the left thumb (`dialLandscape`), Hike and the defender's button under the right; sheets open as a centred card. Below 280 px it asks to turn the phone upright.
