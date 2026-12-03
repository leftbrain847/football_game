/**
 * Plays as small programs. A program is everything a staff decides about one play: the formation (who is on the field
 * and where the QB stands), each receiver's route as waypoints, the QB's drop or boot, a play-action fake, the read
 * order, or for a run, the run scheme and its side. `compileProgram` turns one into an engine config layer for the
 * snap it's called on; nothing in the engine knows a program exists.
 *
 * Execution depends on mastery: a staff that has run a play for seasons runs it crisp; a new one comes out ragged
 * (routes off by a seeded amount, a step slow). That is the only effect of mastery: the engine plays what it's given.
 */
import {
  DEFAULT_PLAYS,
  DEFAULT_ROUTES,
  DEFAULT_RUN_PLAYS,
  EXTRA_RUN_PLAYS,
  RECEIVER_SLOTS,
  type DeepPartial,
  type LayeredConfig,
  type PassPlayDef,
  type PathDef,
  type PathEnd,
  type ReceiverRole,
  type ReceiverSlot,
  type Waypoint,
} from '../../../engine/src';
import { seeded } from '../../teams';
import { gauss } from '../../franchise/generate';

export interface RouteGene { waypoints: Waypoint[]; end: PathEnd }

export interface FormationGene {
  /** The five eligible players besides the QB, in the engine's receiver order (two backs = a fullback set). */
  receivers: ReceiverRole[];
  /** QB depth behind the ball, in yards (1 = under centre, 5 = shotgun, 7 = pistol-deep). */
  qbDepthYds: number;
}

export interface PassGene {
  routes: Partial<Record<ReceiverSlot, RouteGene>>;
  /** From the QB slide library, or `bootWeak` / `bootStrong`. */
  qbSlideId: string;
  /** Play action: the back fakes this run (`null` = none). */
  fakeRunId: string | null;
  reads: ReceiverSlot[];
  depth: 'short' | 'medium' | 'deep';
}

export interface RunGene { runId: string; side: 'strong' | 'weak' }

export interface PlayProgram {
  /** Unique in the league (`base.<id>` for the starting book; `<team>.<n>` for one a staff invented). */
  id: string;
  name: string;
  kind: 'pass' | 'run';
  formation: FormationGene;
  pass?: PassGene;
  run?: RunGene;
}

export interface MasteryConfig {
  /** Route waypoint error at mastery 0, in yards (sd); shrinks to 0 at mastery 1. */
  routeSd: number;
  /** Route speed at mastery 0, as a share of full speed (1 at mastery 1). */
  speedAt0: number;
}

export const DEFAULT_MASTERY_CONFIG: MasteryConfig = { routeSd: 1.2, speedAt0: 0.9 };

/** The engine's default formation, as a gene. */
export const BASE_FORMATION: FormationGene = { receivers: ['WR', 'WR', 'TE', 'WR', 'RB'], qbDepthYds: 5 };

/** Every run the staffs can draw on (the default book's and the extra primitives). */
export const RUN_LIBRARY = [...DEFAULT_RUN_PLAYS, ...EXTRA_RUN_PLAYS];
export const ROUTE_LIBRARY: readonly PathDef[] = DEFAULT_ROUTES.entries;

const routeById = (id: string): PathDef | undefined => ROUTE_LIBRARY.find((r) => r.id === id);

/** The engine's default book as programs: the league's starting point. */
export function baseBook(): PlayProgram[] {
  return DEFAULT_PLAYS.entries.map((p): PlayProgram => {
    if (p.type === 'run') return { id: `base.${p.id}`, name: p.label, kind: 'run', formation: BASE_FORMATION, run: { runId: p.runId, side: p.side } };
    const def = p as PassPlayDef, routes: PassGene['routes'] = {};
    for (const [slot, rid] of Object.entries(def.routes) as [ReceiverSlot, string][]) {
      const r = routeById(rid);
      if (r) routes[slot] = { waypoints: r.waypoints.map((w) => ({ ...w })), end: r.end };
    }
    return {
      id: `base.${p.id}`, name: p.label, kind: 'pass', formation: BASE_FORMATION,
      pass: { routes, qbSlideId: def.qbSlideId ?? 'drop', fakeRunId: def.fake?.runId ?? null, reads: def.reads ?? [...RECEIVER_SLOTS], depth: def.depth ?? 'medium' },
    };
  });
}

const r2 = (v: number): number => Math.round(v * 100) / 100;

/**
 * The config layer for one snap of `p`: the play as the only entry of the book (called by the id `p.id`), its routes,
 * the run primitives it may use, and its formation. `mastery` (0–1) and `seed` set how cleanly it's run.
 */
export function compileProgram(p: PlayProgram, mastery: number, seed: number, cfg: MasteryConfig = DEFAULT_MASTERY_CONFIG): DeepPartial<LayeredConfig> {
  const formation = { receiverRoles: [...p.formation.receivers, ...BASE_FORMATION.receivers], qbDepthYds: p.formation.qbDepthYds };
  const runs = { plays: RUN_LIBRARY };
  if (p.kind === 'run' && p.run) {
    return { formation, run: runs, plays: { entries: [{ id: p.id, label: p.name, type: 'run', runId: p.run.runId, side: p.run.side }] } } as DeepPartial<LayeredConfig>;
  }
  const g = p.pass!, rand = seeded(seed), m = Math.max(0, Math.min(1, mastery));
  const sd = cfg.routeSd * (1 - m), speed = cfg.speedAt0 + (1 - cfg.speedAt0) * m;
  const routes: PathDef[] = [], ids: PassPlayDef['routes'] = {};
  for (const slot of RECEIVER_SLOTS) {
    const r = g.routes[slot];
    if (!r) continue;
    const id = `${p.id}#${slot}`;
    ids[slot] = id;
    routes.push({
      id, label: id, mirror: true, end: r.end,
      waypoints: r.waypoints.map((w) => ({ ...w, dx: r2(w.dx + gauss(rand) * sd), dy: r2(w.dy + gauss(rand) * sd), speed: r2((w.speed ?? 1) * speed) })),
    });
  }
  const def: PassPlayDef = { id: p.id, label: p.name, type: 'pass', routes: ids, qbSlideId: g.qbSlideId, fake: g.fakeRunId ? { runId: g.fakeRunId } : null, depth: g.depth, reads: g.reads };
  return { formation, run: runs, routes: { entries: [...ROUTE_LIBRARY, ...routes] }, plays: { entries: [def] } } as DeepPartial<LayeredConfig>;
}
