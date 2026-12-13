/**
 * The choices at the line of scrimmage, with the league's verdict on each (Q9 line PR 3, #241). The game screen's route
 * and motion chips ask here which choices the league's rules forbid and why. It goes through the same function the
 * league's step uses (`lineChangeViolations`, on the formation as the program lines up, with the changes already made
 * on this snap folded in as `refuseLineChanges` does), so what is greyed is exactly what the step would refuse.
 * Pure: no clock, no I/O.
 */
import { DEFAULT_MOTIONS, type GameConfig, type PathDef, type PlayState, type ResolvedConfig } from '../../engine/src';
import { applyLineChange, lineChangeViolations, type LineChange } from '../league/adapt/legality/line_change';
import { viewOfProgram } from '../league/adapt/legality/view';
import type { FormationView } from '../league/adapt/legality/types';
import type { PlayProgram } from '../league/adapt/program';

/** One chip: its id (`null` clears a motion), its words, and why it is greyed (null: it is allowed). */
export interface LineChoice { id: string | null; label: string; reason: string | null }

/** The snap as the checker needs it. */
export interface LineContext {
  /** The called play's program (a design from the book, or the base book's play); none for an unknown play. */
  program: PlayProgram | undefined;
  /** The game's config (`formationRules` are the league's rules). */
  base: GameConfig;
  /** The play as it is now, and its resolved config (the engine's own limits). */
  state: PlayState;
  config: ResolvedConfig;
  /** The route and motion changes already made on this snap, in order. */
  made: readonly LineChange[];
  /** A league game: the league's rules apply. Quick play and the rest: only the engine's limits (as its sim ignores them). */
  league: boolean;
}

/** The words for a chip that clears a motion. */
export const NO_MOTION_LABEL = 'No motion';

function viewNow(ctx: LineContext): FormationView | null {
  if (!ctx.league || !ctx.program) return null;
  const lib = ctx.config.motions.entries;
  return ctx.made.reduce((v, c) => applyLineChange(v, c, lib), viewOfProgram(ctx.program, ctx.base));
}

/** Why one change is refused (the league's rules and the engine's limits), or null when it is legal. */
export function whyRefused(ctx: LineContext, change: LineChange): string | null {
  const view = viewNow(ctx) ?? { kind: 'pass' as const, men: [] };
  const vs = lineChangeViolations(view, change, ctx.base.formationRules, { state: ctx.state, config: ctx.config });
  return vs.length ? vs.map((v) => v.text).join(' ') : null;
}

/** The route chips for one receiver: each of `routes` (the ones in his tree), with the league's reason when it is forbidden. */
export function routeChoices(ctx: LineContext, diskId: string, routes: readonly { id: string; label: string }[]): LineChoice[] {
  return routes.map((r) => ({ id: r.id, label: r.label, reason: whyRefused(ctx, { type: 'setRoute', diskId, routeId: r.id }) }));
}

/** The motion chips for one receiver: "No motion", then each motion the engine has (`entries`: its library, nothing invented). */
export function motionChoices(ctx: LineContext, diskId: string, entries: readonly Pick<PathDef, 'id' | 'label'>[] = DEFAULT_MOTIONS.entries): LineChoice[] {
  const all: { id: string | null; label: string }[] = [{ id: null, label: NO_MOTION_LABEL }, ...entries.map((m) => ({ id: m.id, label: m.label }))];
  return all.map((m) => ({ ...m, reason: whyRefused(ctx, { type: 'setMotion', diskId, motionId: m.id }) }));
}
