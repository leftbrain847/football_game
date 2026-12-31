/**
 * Seams to other franchise work. The explorer works without them; each lights up when its owner registers it:
 * - `franchise`: the loaded franchise (fr-save). Until then, a generated league from a fixed seed.
 * - `face`: a player's face (faces): `row` in the table's name column, `thumb` on the player card.
 * - `moveTo`: list a player at another position (his card's Move to…; the owner saves it and redraws).
 * - `tradeFor`: open the trade screen for a player (trades).
 * - `signOrCut`: sign a free agent or cut your own man (the franchise's; ../franchise/moves.ts).
 * - `shopHim`: ask every team what it would give for one of your own (trades).
 * - `follow`: follow a player's career (careers); any player in the league.
 * - `production`: the Roster Grader's read of his production (src/client/nfldata/grade.ts).
 * `null` from a hook means "not available for this player" (e.g. trading for your own player).
 */
import { generateFranchise, type FranchiseState, type Player, type Position } from '../../franchise';

/** Follow state of a player, and the toggle (saved by its owner). */
export interface FollowHook {
  is: (id: string) => boolean;
  toggle: (id: string) => void;
}

export interface ExploreHooks {
  franchise: () => FranchiseState;
  face?: (p: Player, size: 'row' | 'thumb') => Node | null;
  moveTo?: (p: Player, pos: Position) => void;
  /** Open the trade sheet over `host` (the explorer). */
  tradeFor?: (p: Player, host: HTMLElement) => void;
  /** Ask the other teams about one of the user's own men, over `host`. */
  shopHim?: (p: Player, host: HTMLElement) => void;
  /** True while the league sim owns the franchise: Trade for him is greyed with the reason. */
  tradeBusy?: () => boolean;
  /** Calls `f` when the sim starts or stops; returns the unsubscribe. */
  onTradeBusy?: (f: () => void) => () => void;
  /** Sign him (a free agent) or cut him (yours): the button's words and what it opens; null: neither. For a free agent, in place of Trade for him. */
  signOrCut?: (p: Player) => { label: string; open: () => void } | null;
  follow?: FollowHook;
  /** How far he is at a position he was moved to ("240 of 600 snaps at RB"); null: at his own, or learned. */
  learning?: (id: string) => string | null;
  /** He is hurt right now, in words ("Out 3 weeks: hamstring strain"); null: he isn't. */
  hurt?: (id: string) => string | null;
  /** The player's production as the Roster Grader reads it (by the role he played); null: none to show. */
  production?: (p: Player) => Node | null;
}

/** Seed of the stand-in league shown until a saved franchise can be loaded. */
export const STAND_IN_SEED = 2026;

let standIn: FranchiseState | null = null;
const hooks: ExploreHooks = {
  franchise: () => {
    if (!standIn) { const s = generateFranchise(STAND_IN_SEED); standIn = { ...s, userTeamId: s.league.teams[0]?.id ?? null }; }
    return standIn;
  },
};

export const exploreHooks = (): Readonly<ExploreHooks> => hooks;

/** Register (or replace) hooks: called by the screens that own them. */
export function registerExploreHooks(h: Partial<ExploreHooks>): void { Object.assign(hooks, h); }
