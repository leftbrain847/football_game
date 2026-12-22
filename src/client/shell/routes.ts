/**
 * The shell's places and where each goes (pure: tested). Two bars (J, 2026-12-22, docs/decisions/reorg_2026_12_22.md):
 * outside a franchise, Play · League · Design · Film; inside one, Team · Roster · League · Film · Design, every tab that
 * franchise's (its back arrow leaves it, so Play isn't on that bar).
 */
export type Route = 'play' | 'league' | 'design' | 'film' | 'team' | 'roster';

export interface RouteTab { id: Route; label: string }

/** The bar with no franchise open. League is your franchises. */
export const HOME_ROUTES: readonly RouteTab[] = [
  { id: 'play', label: 'Play' },
  { id: 'league', label: 'League' },
  { id: 'design', label: 'Design' },
  { id: 'film', label: 'Film' },
];

/** The bar inside a franchise. */
export const FRANCHISE_ROUTES: readonly RouteTab[] = [
  { id: 'team', label: 'Team' },
  { id: 'roster', label: 'Roster' },
  { id: 'league', label: 'League' },
  { id: 'film', label: 'Film' },
  { id: 'design', label: 'Design' },
];

/** What opens each place with no franchise open. */
export interface HomeRoutes {
  play: () => void;
  league: () => void;
  design: () => void;
  film: () => void;
}

export interface FranchiseRoutes {
  /** Short name for the rail (the team's abbreviation). */
  label: string;
  team: () => void;
  roster: () => void;
  league: () => void;
  film: () => void;
  design: () => void;
}

export interface ShellState {
  home: HomeRoutes | null;
  franchise: FranchiseRoutes | null;
}

/** The tabs on the bar now. */
export const routesOf = (s: ShellState): readonly RouteTab[] => (s.franchise ? FRANCHISE_ROUTES : HOME_ROUTES);

/** What a tab opens, or null: nothing registered yet, or a place this bar doesn't have. */
export function routeTarget(s: ShellState, r: Route): (() => void) | null {
  if (!routesOf(s).some((t) => t.id === r)) return null;
  if (s.franchise) return s.franchise[r as keyof Omit<FranchiseRoutes, 'label'>];
  return s.home ? s.home[r as keyof HomeRoutes] : null;
}
