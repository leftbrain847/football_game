# Team editor

- **Team editor** (2026-12-02): `src/client/teams/` (menu → Create a team / League teams / My teams). The form is generated from `TEAM_SCHEMA` (`controls.ts` picks each field's control; a test fails if a field has none). Previews are SVG built as data in `draw.ts` (`svg.ts` mounts them; no style attributes, text as text). Saved teams live in localStorage (`store.ts`). The template's dice sample stays reachable as "Sample run" until the game screen replaces it.
