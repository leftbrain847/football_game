/**
 * The choices at the line of scrimmage, with the league's verdict on each (Q9 line PR 3, #241). The game screen's route
 * and motion chips ask here which choices the league's rules forbid and why. It goes through the same function the
 * league's step uses (`lineChangeViolations`, on the formation as the program lines up, with the changes already made
 * on this snap folded in as `refuseLineChanges` does), so what is greyed is exactly what the step would refuse.
 * Pure: no clock, no I/O.
 */
import { DEFAULT_MOTIONS, canReceiveHandoff, type DeepPartial, type GameConfig, type LayeredConfig, type PathDef, type PlayState, type ResolvedConfig } from '../../engine/src';
import { applyLineChange, lineChangeViolations, type LineChange } from '../league/adapt/legality/line_change';
import { viewOfProgram } from '../league/adapt/legality/view';
import type { FormationView } from '../league/adapt/legality/types';
import { CARRIER_ROLES, type PlayProgram } from '../league/adapt/program';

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

/** The words and limits of the carrier chips (Q9 part 3, #241). */
export const CARRIER_CHOICES = {
  /** The row's head. */
  head: 'Carrier',
  /** Why a WR/TE cannot take this run (the engine's `canReceiveHandoff`: a mesh run hands only to a back or the QB). */
  noHandoff: 'This run shape hands the ball to a back or the QB only: pick a direct-snap run for him.',
  /** Why a role cannot carry where the league's rules are not in play (quick play: the engine's `run.carrierRoles`). */
  noRole: 'This game lets only its back carry the ball.',
  /** The chips' order of roles after the first back: who may be named, most to least usual. */
  order: ['RB', 'TE', 'WR', 'QB'] as const,
  /** The roles the layer lets carry (the engine's default is the back alone). */
  roles: CARRIER_ROLES,
} as const;

/** One carrier chip: the man's engine id and role, the league's verdict (`reason`), and whether a rule (not the run's shape) forbids him. */
export interface CarrierChoice { id: string; role: string; label: string; reason: string | null; byRule: boolean }

/** The back who carries when none is named: the first back by id (the engine's `runCarrierOf`). */
export const defaultCarrierId = (state: PlayState): string | undefined => state.disks.filter((d) => d.side === 'offense' && d.role === 'RB').map((d) => d.id).sort()[0];

/**
 * The men who may be named to carry the called run, the first back first, each with the league's verdict: the rules
 * (the same `lineChangeViolations` the step uses, on the `carrier` change), then the engine's `canReceiveHandoff` for
 * this run's shape. Quick play and the rest hold only the engine's limits, so a role its `run.carrierRoles` lacks is
 * greyed there. Empty for a pass. `nameOf` words each man's chip.
 */
export function carrierChoices(ctx: LineContext, nameOf: (diskId: string, role: string) => string): CarrierChoice[] {
  const call = ctx.state.call;
  if (call.type !== 'run') return [];
  const def = ctx.config.run.plays.find((r) => r.id === call.runId);
  const first = defaultCarrierId(ctx.state);
  const men = ctx.state.disks.filter((d) => d.side === 'offense' && (CARRIER_CHOICES.roles as readonly string[]).includes(d.role));
  const rank = (role: string): number => CARRIER_CHOICES.order.indexOf(role as (typeof CARRIER_CHOICES.order)[number]);
  men.sort((a, b) => (a.id === first ? -1 : b.id === first ? 1 : rank(a.role) - rank(b.role) || (a.id < b.id ? -1 : 1)));
  return men.map((d) => {
    let reason: string | null = null, byRule = false;
    if (!ctx.league && !(ctx.config.run.carrierRoles as string[]).includes(d.role)) { reason = CARRIER_CHOICES.noRole; byRule = true; }
    else if (d.id !== first) { reason = whyRefused(ctx, { type: 'carrier', carrierId: d.id }); byRule = reason !== null; }
    if (reason === null && def && !canReceiveHandoff(def, d.role as never)) reason = CARRIER_CHOICES.noHandoff;
    return { id: d.id, role: d.role, label: nameOf(d.id, d.role), reason, byRule };
  });
}

/** Whether the carrier row shows: the rules (or the engine's limits) let some man besides the first back carry. A man refused only by the run's shape still counts, greyed with its reason. */
export const carrierRowShown = (choices: readonly CarrierChoice[], firstId: string | undefined): boolean => choices.some((c) => c.id !== firstId && !c.byRule);

/** The layer that lets a named non-back carry (`run.carrierRoles`), as `compileProgram` adds it for a designed carrier. */
export const carrierLayer = (): DeepPartial<LayeredConfig> => ({ run: { carrierRoles: [...CARRIER_CHOICES.roles] } }) as DeepPartial<LayeredConfig>;

/**
 * The layers a snap needs for the carrier you named: one (`carrierLayer`) only for a non-back, and only when the call's
 * design does not already name a carrier (its program's layer has it). No named man, or a back: none, so a default snap's layers stay as they were.
 */
export const carrierLayers = (chosenRole: string | null, designCarrierId: string | undefined): DeepPartial<LayeredConfig>[] =>
  chosenRole !== null && chosenRole !== 'RB' && designCarrierId === undefined ? [carrierLayer()] : [];
