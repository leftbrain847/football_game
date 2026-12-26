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
  type PlayerInput,
  type ReceiverRole,
  type ReceiverSlot,
  type Waypoint,
} from '../../../engine/src';
import { PB_PLAYS, PB_RUNS, type PbPlayDef } from '../../../engine/src/config/next/pb';
import { seeded } from '../../teams';
import { gauss } from '../../franchise/generate';

export interface RouteGene {
  waypoints: Waypoint[];
  end: PathEnd;
  /** `false`: dx is toward the offense's right, as drawn (a designed route). Absent: mirrored, + toward his sideline. */
  mirror?: false;
}

/** A spot in a designed formation: x yards from the ball toward the offense's right, y yards behind the line (0 = on it). */
export interface Spot { x: number; y: number }

export interface FormationGene {
  /** The five eligible players besides the QB, in the engine's receiver order (two backs = a fullback set). */
  receivers: ReceiverRole[];
  /** QB depth behind the ball, in yards (1 = under centre, 5 = shotgun, 7 = pistol-deep). */
  qbDepthYds: number;
  /** A designed formation: each receiver's spot, in `receivers` order (absent: the engine's parametric spots). */
  spots?: Spot[];
  /** The QB's spot instead of straight behind the ball at `qbDepthYds` (a direct snap's wildcat look). */
  qbSpot?: Spot;
  /** Unbalanced line (`formation.unbalanced`). */
  unbalanced?: -1 | 1;
  /**
   * A designed play's jersey numbers and reports (the formation rules read them; the engine doesn't): the QB's, and
   * each receiver's in `receivers` order. Absent: every man wears his position group's usual number, nobody reported.
   */
  jerseys?: { qb: number; men: number[]; reported: boolean[]; line?: number[]; lineReported?: boolean[] };
  /** A drawn line: each lineman's spot, left to right (the engine's `formation.lineSpots`). Absent: the line as built. */
  line?: { spots: Spot[] };
  /**
   * A designed play's pre-snap motions, in `receivers` order: an engine motion id (`jet`, `shiftIn`, `shiftOut`, `orbit`)
   * or null for a man who stays. Absent: nobody goes in motion (every program before motion existed). The snap turns
   * these into `setMotion` inputs (`motionsOf`), so they are logged and replay.
   */
  motions?: (string | null)[];
}

export interface PassGene {
  routes: Partial<Record<ReceiverSlot, RouteGene>>;
  /** From the QB slide library, or `bootWeak` / `bootStrong`. */
  qbSlideId: string;
  /** Play action: the back fakes this run (`null` = none). */
  fakeRunId: string | null;
  reads: ReceiverSlot[];
  depth: 'short' | 'medium' | 'deep';
  /**
   * A designed play's routes by receiver (`formation.receivers` order; `null` = he blocks), ahead of `routes`: two men
   * in one slot (two slot receivers, two tight ends) each run their own. `routes` still holds one per slot, so films,
   * families and mutations read it as they always have.
   */
  perPlayer?: (RouteGene | null)[];
  /** Linemen who report eligible and go out: each lineman's route, left to right (`null` = he blocks). */
  linePlayer?: (RouteGene | null)[];
}

/** A designed run's carrier path: points from the ball (x toward the play side, y past the line), and its hole. */
export interface RunDesign { backPath: { x: number; y: number; speed?: number }[]; hole: { x: number; y: number } }

export interface RunGene {
  runId: string;
  side: 'strong' | 'weak';
  /** The carrier's own path (absent: the scheme's); blocking and timing stay the scheme's. */
  design?: RunDesign;
  /**
   * A non-back carries it: his index among the formation's receivers (`o<i+1>`; the engine's `carrierId`). Absent: the
   * first back (today's path, bit for bit). Only set when the design names a WR/TE; `compileProgram` then lets that role carry.
   */
  carrierSpot?: number;
}

/**
 * A new play (the engine's `next.pb`: read option, RPO, jet sweep, end-around, reverse, screens, the play-action shot).
 * The program is the engine's own entry: its option, receiver carry, screen or shot is taken from `PB_PLAYS` as it is,
 * so nothing about how the play works is written twice. What the staff owns is the rest of the program: who is on the
 * field, the side of a run, the other receivers' routes, and (a receiver carry) which man takes it.
 */
export interface ConceptGene {
  /** The engine's entry this play is (its id in `PB_PLAYS`: `readOption`, `jetSweep`, `rbScreen` …). */
  play: string;
  /** A receiver carry by another man: his slot, in place of the entry's. */
  slot?: ReceiverSlot;
}

/** The engine's entry a program's concept names, or undefined (no concept, or one this engine doesn't know). */
export const conceptEntry = (p: Pick<PlayProgram, 'concept'> | null | undefined): PbPlayDef | undefined => (p?.concept ? PB_PLAYS.find((e) => e.id === p.concept!.play) : undefined);

export interface PlayProgram {
  /** Unique in the league (`base.<id>` for the starting book; `<team>.<n>` for one a staff invented). */
  id: string;
  name: string;
  kind: 'pass' | 'run';
  formation: FormationGene;
  pass?: PassGene;
  run?: RunGene;
  /**
   * One of the engine's new plays (absent on every program before them: such a program compiles and plays exactly as it
   * always has). `kind` stays what the call is: a run (read option, receiver carries) or a pass (RPO, screens, the shot).
   * It only plays as one where the league's rules have New plays on (`next.pb.enabled`); elsewhere it is benched.
   */
  concept?: ConceptGene;
  /** Drawn up by the user in the play designer (ids `user.<n>`); absent for the league's own. */
  origin?: 'user';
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
 * A lineman who reports eligible and runs a route catches like a big man: the engine's OL role has no catch reach (0),
 * so he gets these as his own disk params (`disks.overrides` by his id). Between a QB's (1.5 yd, 0.3) and a back's
 * (3.9 yd, 0.55); a tight end has 5.1 yd and 0.65.
 */
export const LINE_RECEIVER = { catchRadiusYds: 3, contestAttribute: 0.35 } as const;

/** The roles a program may name as its carrier (the engine's `run.carrierRoles` when it names one). */
export const CARRIER_ROLES = ['RB', 'QB', 'WR', 'TE'] as const;

/** The engine id of the man a program names to carry its run (`o<spot+1>`), or undefined: the first back carries. */
export const carrierIdOf = (p: PlayProgram | null | undefined): string | undefined => (p?.kind === 'run' && p.run?.carrierSpot !== undefined ? `o${p.run.carrierSpot + 1}` : undefined);

/** The pre-snap motions a program's design drew, as the engine's `setMotion` inputs (receiver `i` is disk `o<i+1>`); none for a program without any. */
export const motionsOf = (p: PlayProgram | null | undefined): { diskId: string; motionId: string }[] =>
  (p?.formation.motions ?? []).flatMap((m, i) => (m ? [{ diskId: `o${i + 1}`, motionId: m }] : []));

/**
 * The sim's own inputs for a snap of this play: the call at tick 0 (naming the carrier when the program does), then each
 * designed motion (`setMotion`, tick 0, after the call), the snap at tick 1. Without motions it is the call and the snap, as ever.
 */
export const callInputs = (playId: string, carrierId?: string, motions: readonly { diskId: string; motionId: string }[] = []): { tick: number; input: PlayerInput }[] => [
  { tick: 0, input: { type: 'callPlay', playId, ...(carrierId !== undefined ? { carrierId } : {}) } },
  ...motions.map((m) => ({ tick: 0, input: { type: 'setMotion', diskId: m.diskId, motionId: m.motionId } as PlayerInput })),
  { tick: 1, input: { type: 'snap' } },
];

/**
 * Inputs with the program's carrier named on their call (a screen that plays the snap live calls the play by id
 * alone; the snap still has the carrier the design names). Inputs that name one, or a play with none, are returned as given.
 */
export function withCarrier<T extends { tick: number; input: PlayerInput }>(inputs: readonly T[], carrierId: string | undefined): readonly T[] {
  if (carrierId === undefined) return inputs;
  return inputs.map((x) => (x.input.type === 'callPlay' && x.input.carrierId === undefined ? { ...x, input: { ...x.input, carrierId } } : x));
}

/**
 * The config layer for one snap of `p`: the play as the only entry of the book (called by the id `p.id`), its routes,
 * the run primitives it may use, and its formation. `mastery` (0–1) and `seed` set how cleanly it's run.
 */
export function compileProgram(p: PlayProgram, mastery: number, seed: number, cfg: MasteryConfig = DEFAULT_MASTERY_CONFIG): DeepPartial<LayeredConfig> {
  const formation: Record<string, unknown> = { receiverRoles: [...p.formation.receivers, ...BASE_FORMATION.receivers], qbDepthYds: p.formation.qbDepthYds };
  // A designed formation (only when drawn: the league's own programs compile exactly as they always have).
  if (p.formation.spots) formation['receiverSpots'] = p.formation.spots.map((s) => ({ x: s.x, y: s.y }));
  if (p.formation.qbSpot) formation['qbSpot'] = { x: p.formation.qbSpot.x, y: p.formation.qbSpot.y };
  if (p.formation.unbalanced) formation['unbalanced'] = p.formation.unbalanced;
  if (p.formation.line) formation['lineSpots'] = p.formation.line.spots.map((s) => ({ x: s.x, y: s.y }));
  // A named non-back carrier: let his role carry (`run.carrierRoles`); the engine's default is the back alone.
  const who = p.kind === 'run' && p.run?.carrierSpot !== undefined ? { carrierRoles: [...CARRIER_ROLES] } : {};
  const entry = conceptEntry(p);
  // A new play's layer: the engine's entry under this program's id, in the book and in `next.pb.entries` (where the
  // engine looks its option, carry, screen or shot up), with the runs it names.
  const withConcept = (def: PbPlayDef, rest: Record<string, unknown>): DeepPartial<LayeredConfig> =>
    ({ formation, ...rest, run: { plays: [...RUN_LIBRARY, ...PB_RUNS], ...who }, plays: { entries: [def] }, next: { pb: { entries: [def] } } }) as DeepPartial<LayeredConfig>;
  if (entry && entry.type === 'run' && p.kind === 'run' && p.run) {
    const wide = entry.wide ? { wide: { ...entry.wide, slot: p.concept!.slot ?? entry.wide.slot } } : {};
    return withConcept({ ...entry, ...wide, id: p.id, label: p.name, side: p.run.side }, {});
  }
  const runs = { plays: RUN_LIBRARY, ...who };
  if (p.kind === 'run' && p.run) {
    const d = p.run.design, scheme = RUN_LIBRARY.find((r) => r.id === p.run!.runId);
    if (d && scheme) {
      // A drawn carrier path: the scheme's blocking and timing, his own path and hole. A handoff starts at the scheme's
      // mesh (where the QB meets him); a direct snap starts where he stands.
      const id = `${p.id}~run`, mesh = scheme.directSnap ? [] : scheme.backPath.slice(0, 1);
      const def = { ...scheme, id, label: p.name, hole: { ...d.hole }, backPath: [...mesh, ...d.backPath].map((q) => ({ ...q })) };
      return { formation, run: { plays: [...RUN_LIBRARY, def], ...who }, plays: { entries: [{ id: p.id, label: p.name, type: 'run', runId: id, side: p.run.side }] } } as DeepPartial<LayeredConfig>;
    }
    return { formation, run: runs, plays: { entries: [{ id: p.id, label: p.name, type: 'run', runId: p.run.runId, side: p.run.side }] } } as DeepPartial<LayeredConfig>;
  }
  const g = p.pass!, rand = seeded(seed), m = Math.max(0, Math.min(1, mastery));
  const sd = cfg.routeSd * (1 - m), speed = cfg.speedAt0 + (1 - cfg.speedAt0) * m;
  const routes: PathDef[] = [], ids: PassPlayDef['routes'] = {};
  const path = (id: string, r: RouteGene): PathDef => ({
    id, label: id, mirror: r.mirror ?? true, end: r.end,
    waypoints: r.waypoints.map((w) => ({ ...w, dx: r2(w.dx + gauss(rand) * sd), dy: r2(w.dy + gauss(rand) * sd), speed: r2((w.speed ?? 1) * speed) })),
  });
  for (const slot of RECEIVER_SLOTS) {
    const r = g.routes[slot];
    if (!r) continue;
    const id = `${p.id}#${slot}`;
    ids[slot] = id;
    routes.push(path(id, r));
  }
  const def: PassPlayDef = { id: p.id, label: p.name, type: 'pass', routes: ids, qbSlideId: g.qbSlideId, fake: g.fakeRunId ? { runId: g.fakeRunId } : null, depth: g.depth, reads: g.reads };
  if (entry && entry.type === 'pass') {
    // The engine's option, screen or shot on this program's own routes (a screen's man has his path, never a route).
    const { option, optionRunId, screen, shot } = entry;
    if (screen) delete ids[screen.target];
    const own: PbPlayDef = { ...def, ...(option ? { option } : {}), ...(optionRunId ? { optionRunId } : {}), ...(screen ? { screen } : {}), ...(shot ? { shot } : {}) };
    return withConcept(own, { routes: { entries: [...ROUTE_LIBRARY, ...routes.filter((r) => !screen || r.id !== `${p.id}#${screen.target}`)] } });
  }
  if (g.perPlayer) {
    // Each man his own route (receiver `o<i+1>`); a man with none blocks, whatever his slot's route.
    const byId: Record<string, string | null> = {};
    g.perPlayer.forEach((r, i) => {
      const id = `${p.id}#${i}`;
      if (r) routes.push(path(id, r));
      byId[`o${i + 1}`] = r ? id : null;
    });
    // Linemen going out (ids after the five receivers): eligible, each on his own route.
    const eligible: number[] = [];
    g.linePlayer?.forEach((r, i) => {
      if (!r) return;
      const id = `${p.id}#L${i}`;
      routes.push(path(id, r));
      byId[`o${p.formation.receivers.length + 1 + i}`] = id;
      eligible.push(i);
    });
    if (eligible.length) {
      formation['eligibleLine'] = eligible;
      // A lineman's role has no hands (catch reach 0): one who goes out gets a big man's (`LINE_RECEIVER`), by his id.
      const overrides: Record<string, unknown> = {};
      for (const i of eligible) overrides[`o${p.formation.receivers.length + 1 + i}`] = { ...LINE_RECEIVER };
      def.routesById = byId;
      return { formation, disks: { overrides }, run: runs, routes: { entries: [...ROUTE_LIBRARY, ...routes] }, plays: { entries: [def] } } as DeepPartial<LayeredConfig>;
    }
    def.routesById = byId;
  }
  return { formation, run: runs, routes: { entries: [...ROUTE_LIBRARY, ...routes] }, plays: { entries: [def] } } as DeepPartial<LayeredConfig>;
}

/**
 * Each receiver's slot in a designed formation (`spots`), the engine's rule (`slotsOf`): the first back is `RB`, the
 * first tight end `Y`, the widest wide receiver each side `X` (left) and `Z` (right), everyone else `H` (or `Y`/`RB`
 * for a second tight end or back). Ties go to the earlier receiver. Null without spots.
 */
export function designSlots(f: FormationGene): ReceiverSlot[] | null {
  const spots = f.spots;
  if (!spots) return null;
  const out: (ReceiverSlot | null)[] = f.receivers.map(() => null);
  const first = (role: ReceiverRole): number => f.receivers.indexOf(role);
  if (first('RB') >= 0) out[first('RB')] = 'RB';
  if (first('TE') >= 0) out[first('TE')] = 'Y';
  const widest = (left: boolean): number => {
    let best = -1;
    f.receivers.forEach((r, i) => {
      const x = spots[i]?.x ?? 0;
      if (r !== 'WR' || (x < 0) !== left) return;
      if (best < 0 || Math.abs(x) > Math.abs(spots[best]!.x)) best = i;
    });
    return best;
  };
  const x = widest(true), z = widest(false);
  if (x >= 0) out[x] = 'X';
  if (z >= 0) out[z] = 'Z';
  return out.map((s, i) => s ?? (f.receivers[i] === 'TE' ? 'Y' : f.receivers[i] === 'RB' ? 'RB' : 'H'));
}

/** A designed pass's `routes` by slot, from its per-player routes: each slot runs its first man's route (what films and families read). */
export function slotRoutesOf(f: FormationGene, perPlayer: readonly (RouteGene | null)[]): PassGene['routes'] {
  const slots = designSlots(f), out: PassGene['routes'] = {};
  if (!slots) return out;
  perPlayer.forEach((r, i) => { const s = slots[i]!; if (r && !out[s]) out[s] = { ...r, waypoints: r.waypoints.map((w) => ({ ...w })) }; });
  return out;
}
