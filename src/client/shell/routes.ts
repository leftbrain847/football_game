/**
 * The shell's places and where each goes (pure: tested). With a franchise open, every tab is that franchise's;
 * without one, Play is the title screen and the rest open the franchise list (a league, a team, plays to explore
 * and design all live in a franchise).
 *
 * League and Explore: the franchise's hub passes its own openers. The League section's new front page and the
 * Explore lens (src/client/insight: `mountLeague(root, ctx)`, `mountExplore(root, ctx)`) plug in there, in the
 * hub's `league` and `explore` openers; until they exist, League opens today's league screen and Explore the
 * league explorer.
 */
export type Route = 'play' | 'league' | 'team' | 'explore' | 'design';

export const SHELL_ROUTES: readonly { id: Route; label: string }[] = [
  { id: 'play', label: 'Play' },
  { id: 'league', label: 'League' },
  { id: 'team', label: 'Team' },
  { id: 'explore', label: 'Explore' },
  { id: 'design', label: 'Design' },
];

export interface FranchiseRoutes {
  /** Short name for the rail (the team's abbreviation). */
  label: string;
  team: () => void;
  league: () => void;
  explore: () => void;
  design: () => void;
}

export interface ShellState {
  home: (() => void) | null;
  franchises: (() => void) | null;
  franchise: FranchiseRoutes | null;
}

/** What a tab opens, or null if nothing is registered yet. */
export function routeTarget(s: ShellState, r: Route): (() => void) | null {
  if (r === 'play') return s.home;
  const f = s.franchise;
  if (!f) return s.franchises;
  return f[r];
}
