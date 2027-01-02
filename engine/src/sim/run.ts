import type { OffenseRole } from '../config/disk';
import { DEFAULT_FORMATION } from '../config/formation';
import type { ResolvedConfig } from '../config/game';
import type { PlayPoint, RunPlayDef } from '../config/run';
import { clamp, distance } from '../math/vec';
import { diskParams } from './diskParams';
import { fieldLength } from './field';
import { compareIds, holder, type ActivePath, type CarryState, type PlayState, type Stone, diskOf } from './state';
import { drawToRun, engagementOf, namedCarrierOf, runPlayOf } from './trenches';
import { laneRead, lanesOf } from './next/ru_lanes';
import { qbRunner } from './next/mq_runs';
import { setDecision, shrunkEpaEdges } from './learning';

/** The back who carries a designed run: the first running back. */
export const runCarrierOf = (state: Pick<PlayState, 'disks'>): Stone | null =>
  state.disks.filter((d) => d.side === 'offense' && d.role === 'RB').sort((a, b) => compareIds(a.id, b.id))[0] ?? null;

/** Who carries this designed run: the named man (`namedCarrierOf`), else the first back. */
export const designedCarrierOf = (state: Pick<PlayState, 'disks' | 'call'>, config: ResolvedConfig): Stone | null => namedCarrierOf(state, config) ?? runCarrierOf(state);

/** A run play's points turned into a path on the field (mirrored by `dir`, clamped inside the field). */
function playPath(points: PlayPoint[], d: Stone, kind: ActivePath['kind'], defId: string, state: PlayState, dir: 1 | -1, end: ActivePath['end'], config: ResolvedConfig, shift?: { x: number; y: number }): ActivePath {
  const r = diskParams(config, d).radiusYds;
  return {
    kind,
    defId,
    waypoints: points.map((p) => ({
      x: clamp(state.spotX + p.x * dir + (shift?.x ?? 0), r, config.sport.field.widthYds - r),
      y: clamp(state.losY + p.y + (shift?.y ?? 0), r, fieldLength(config.sport) - r),
      speed: p.speed ?? 1,
      breakAtMs: null,
    })),
    index: 0,
    startMs: state.timeMs,
    end,
    afterCatch: 'block',
  };
}

/**
 * A named carrier who isn't the back runs the back's path translated to start where he stands at the snap (his
 * designed spot, or where pre-snap motion left him): the shift from the back's spot (or the default back spot with
 * no back) to his. The back himself has none.
 */
function shiftOf(d: Stone, back: Stone | null, state: PlayState, config: ResolvedConfig): { x: number; y: number } | undefined {
  if (d.id === back?.id) return undefined;
  const from = back?.pos ?? { x: state.spotX, y: state.losY - config.formation.backDepthYds };
  return { x: d.pos.x - from.x, y: d.pos.y - from.y };
}

/**
 * At the snap of a designed run: the QB heads for the mesh, the back runs his
 * path to the mesh and on to the hole, everyone else on offense has no route
 * (the line blocks; receivers block once the back has it).
 */
export function snapRun(state: PlayState, play: RunPlayDef, dir: 1 | -1, config: ResolvedConfig): PlayState {
  const carrier = designedCarrierOf(state, config);
  const back = runCarrierOf(state);
  // A quarterback's own run (`next.mq.designed`) is drawn from the ball's spot already.
  const shift = carrier && !qbRunner(state, config) ? shiftOf(carrier, back, state, config) : undefined;
  const disks = state.disks.map((d): Stone => {
    if (d.side !== 'offense') return d;
    if (d.role === 'QB' && d.id !== carrier?.id) return { ...d, path: play.directSnap || play.qbPath.length === 0 ? null : playPath(play.qbPath, d, 'slide', play.id, state, dir, 'stop', config) };
    if (d.id === carrier?.id) return { ...d, path: playPath(play.backPath, d, 'route', play.id, state, dir, 'continue', config, shift) };
    return { ...d, path: null };
  });
  return { ...state, disks };
}

/** How open a lane at `x` is: room from the nearest defender not tied up in a block at its spot on the line, less `run.readCostPerYd` per yard off the design. */
function laneScore(state: PlayState, play: RunPlayDef, dir: 1 | -1, x: number, config: ResolvedConfig): number {
  const y = state.losY + play.hole.y;
  // Lanes that develop (`next.ru.lanes`): he reads the grass between the bodies, the way there and who is past it.
  if (state.line?.ru && config.next.ru.lanes.enabled) {
    const me = state.yac ? diskOf(state.disks, state.yac.carrierId) : designedCarrierOf(state, config);
    if (me) return laneRead(state, me, x, (id) => !!engagementOf(state.line, id), config) - config.next.ru.lanes.read.perOff * Math.abs((x - state.spotX) * dir - play.hole.x);
  }
  const free = state.disks.filter((d) => d.side === 'defense' && !engagementOf(state.line, d.id));
  const room = free.reduce((m, d) => Math.min(m, distance(d.pos, { x, y })), config.sport.field.widthYds);
  const off = Math.abs((x - state.spotX) * dir - play.hole.x);
  return room - config.run.readCostPerYd * off;
}

/** A read's kind for the `runLane` decision (config/learning.ts order): 0 the hole, 1 a cutback (left of it), 2 a bounce (right of it). */
export const laneKindOf = (read: number): number => (read < 0 ? 1 : read > 0 ? 2 : 0);

/** The play's read whose lane is at `x` (the nearest: a lane clamped at the sideline still counts as its read). */
function readAt(state: PlayState, play: RunPlayDef, dir: 1 | -1, x: number, config: ResolvedConfig): number {
  const off = (x - state.spotX) * dir - play.hole.x;
  let read = 0, gap = Number.POSITIVE_INFINITY;
  for (const r of state.line?.ru && config.next.ru.lanes.enabled ? lanesOf(play, config) : play.reads) if (Math.abs(r - off) < gap) { gap = Math.abs(r - off); read = r; }
  return read;
}

/** The engine-run carrier's lean by lane kind (`run.learn`), in yards of room; `null` with no record or a person carrying. */
export function laneLean(state: PlayState, carrierId: string | undefined, config: ResolvedConfig): number[] | null {
  const L = config.run.learn;
  const rec = carrierId && config.yac.carrier.control === 'auto' ? state.tendencies?.[carrierId] : undefined;
  if (!rec?.runLane) return null;
  const e = shrunkEpaEdges(rec, 'runLane', L);
  return e.some((x) => x !== 0) ? e.map((x) => Math.max(-L.maxShiftYds, Math.min(L.maxShiftYds, L.yardsPerEpa * x))) : null;
}

const NUDGES = [0, -1, 1] as const;
const ON_THE_SPOT = [0] as const;

/** The best of the play's lanes and its score, each lane moved by the carrier's lean (`laneLean`). */
function bestRead(state: PlayState, play: RunPlayDef, dir: 1 | -1, config: ResolvedConfig, lean: number[] | null): { x: number; score: number; read: number } {
  let bestX = state.spotX + play.hole.x * dir;
  let best = Number.NEGATIVE_INFINITY;
  let read = 0;
  const lanesOn = !!state.line?.ru && config.next.ru.lanes.enabled;
  for (const off of lanesOn ? lanesOf(play, config) : play.reads) {
    const x = clamp(state.spotX + (play.hole.x + off) * dir, 0, config.sport.field.widthYds);
    // He finds the middle of the grass he picked (`next.ru.lanes.read.nudgeYds`), not only the spot on the page.
    for (const by of lanesOn ? NUDGES : ON_THE_SPOT) {
      const at = by === 0 ? x : clamp(x + by * config.next.ru.lanes.read.nudgeYds, 0, config.sport.field.widthYds);
      const score = laneScore(state, play, dir, at, config) + (lean?.[laneKindOf(off)] ?? 0);
      if (score > best) {
        best = score;
        bestX = at;
        read = off;
      }
    }
  }
  return { x: bestX, score: best, read };
}

/**
 * The back's read: of the lanes the play gives him, the one whose spot at the
 * line is furthest from any defender not tied up in a block (each yard off
 * the design costs `run.readCostPerYd`). An engine-run carrier's own record
 * leans it toward the kind of lane that has paid him (`run.learn`, by `carrierId`).
 */
export function readLane(state: PlayState, play: RunPlayDef, dir: 1 | -1, config: ResolvedConfig, carrierId?: string): NonNullable<CarryState['lane']> {
  const { x, read } = bestRead(state, play, dir, config, laneLean(state, carrierId, config));
  // Which lane he picked is kept when he may aim beside its spot (`next.ru.lanes`): x alone could name another.
  return { x, untilY: state.losY + config.run.laneDepthYds, ...(state.line?.ru && config.next.ru.lanes.enabled ? { read } : {}) };
}

/** The state with the carrier's `runLane` decision for the lane at `x` (an engine-run carrier only; the last read stands). */
function noteLane(state: PlayState, play: RunPlayDef, dir: 1 | -1, carrierId: string, lane: Pick<NonNullable<CarryState['lane']>, 'x' | 'read'>, config: ResolvedConfig): PlayState {
  if (config.yac.carrier.control !== 'auto' || state.minds?.[carrierId]) return state;
  return setDecision(state, [carrierId, 'runLane', laneKindOf(lane.read ?? readAt(state, play, dir, lane.x, config))]);
}

/**
 * Until he's through the line the back keeps reading: when a block breaks
 * down and another lane is clearly better (by `run.recutMarginYds`), he cuts to it.
 */
export function rereadLane(state: PlayState, config: ResolvedConfig): PlayState {
  const y = state.yac;
  if (state.phase !== 'live' || !y || y.kind !== 'run' || !y.lane || state.call.type !== 'run') return state;
  const play = runPlayOf(state, config);
  const carrier = diskOf(state.disks, y.carrierId);
  if (!play || !carrier || carrier.pos.y >= y.lane.untilY) return state;
  const dir = state.call.dir;
  const lean = laneLean(state, carrier.id, config);
  const next = bestRead(state, play, dir, config, lean);
  if (next.x === y.lane.x) return state;
  const cur = y.lane.x;
  const gain = next.score - (laneScore(state, play, dir, cur, config) + (lean?.[laneKindOf(y.lane.read ?? readAt(state, play, dir, cur, config))] ?? 0));
  if (!(gain > config.run.recutMarginYds)) return state;
  const lane = { ...y.lane, x: next.x, ...(state.line?.ru && config.next.ru.lanes.enabled ? { read: next.read } : {}) };
  return noteLane({ ...state, yac: { ...y, lane } }, play, dir, carrier.id, lane, config);
}

/** The mesh: once it's time and the back is close enough, the QB hands it to him and the run is on (a missed mesh: the QB keeps it). */
export function handoffTick(state: PlayState, config: ResolvedConfig): PlayState {
  if (state.phase !== 'live' || state.call.type !== 'run' || state.yac) return state;
  const play = runPlayOf(state, config);
  const qb = holder(state);
  const designed = designedCarrierOf(state, config);
  if (!play || !qb || !designed) return state;
  if (play.directSnap) return farSnap(state, designed, config) ?? directSnap(state, play, designed, config);
  const late = state.timeMs - (state.snapTimeMs ?? state.timeMs) - play.handoffAfterMs;
  if (late < 0) return state;
  const R = config.run;
  const gap = distance(qb.pos, designed.pos);
  const self = designed.id === qb.id; // a QB named to carry keeps it: no mesh, no handoff
  const give = self || gap <= R.meshRadiusYds || (late >= R.meshLateMs && gap <= R.meshReachYds);
  if (!give && late < R.keepAfterMs) return state;
  // No mesh at all: the QB keeps it.
  const carrier = give ? designed : qb;
  const lane = readLane(state, play, state.call.dir, config, carrier.id);
  const carry: CarryState = {
    kind: 'run',
    lane,
    carrierId: carrier.id,
    catchMs: state.timeMs,
    catchYards: carrier.pos.y - state.losY,
    targetId: carrier.id,
    odds: null,
    bestY: carrier.pos.y,
    bestMs: state.timeMs,
  };
  const events = give && !self ? [...state.events, { type: 'handoff' as const, fromId: qb.id, toId: designed.id, timeMs: state.timeMs }] : state.events;
  const next: PlayState = noteLane({ ...state, ball: { status: 'held', carrierId: carrier.id }, yac: carry, events }, play, state.call.dir, carrier.id, lane, config);
  return play.scheme === 'draw' ? drawToRun(next, play, state.call.dir, config) : next;
}

/**
 * Whether a named carrier of this role can be given a designed run: the same rule `handoffTick` plays. A direct snap
 * (`directSnap`) goes to him at once; a QB keeps it (`self`); a back meets the QB at the mesh. Any other man on a mesh
 * play stands on the line, past `meshReachYds`, so the QB keeps it. Pure; nothing calls it yet.
 */
export const canReceiveHandoff = (play: Pick<RunPlayDef, 'directSnap'>, carrierRole: OffenseRole): boolean => !!play.directSnap || carrierRole === 'QB' || carrierRole === 'RB';

/** A direct snap: the carrier has it from the first live tick. */
function directSnap(state: PlayState, play: RunPlayDef, designed: Stone, config: ResolvedConfig): PlayState {
  const dir = state.call.type === 'run' ? state.call.dir : 1;
  const lane = readLane(state, play, dir, config, designed.id);
  const carry: CarryState = {
    kind: 'run',
    lane,
    carrierId: designed.id,
    catchMs: state.timeMs,
    catchYards: designed.pos.y - state.losY,
    targetId: designed.id,
    odds: null,
    bestY: designed.pos.y,
    bestMs: state.timeMs,
  };
  return noteLane({ ...state, ball: { status: 'held', carrierId: designed.id }, yac: carry, events: [...state.events, { type: 'directSnap', toId: designed.id, timeMs: state.timeMs }] }, play, dir, designed.id, lane, config);
}

/**
 * A direct snap to a man further from the ball than a passer usually stands (`next.pb.farSnap`; the standard depth, not where
 * this formation put its passer, who may be split out wide): it is in the air for the extra
 * distance at a toss's speed (`yac.lateral.speedYdsPerS`), everyone sees it, and he has it when it arrives (`snapArrives`).
 * `null`: near enough that it is there at once, as any snap is.
 */
function farSnap(state: PlayState, designed: Stone, config: ResolvedConfig): PlayState | null {
  if (!config.next.pb.enabled || !config.next.pb.farSnap) return null;
  const from = { x: state.spotX, y: state.losY }, tick = config.sim.tickMs;
  const extra = distance(from, designed.pos) - DEFAULT_FORMATION.qbDepthYds;
  const ms = Math.floor((1000 * Math.max(0, extra)) / config.yac.lateral.speedYdsPerS / tick) * tick;
  if (ms === 0) return null;
  const to = { ...designed.pos }, now = state.timeMs;
  return { ...state, ball: { status: 'inFlight', from, to, targetId: designed.id, style: config.qb.defaultThrowStyle, lateral: { kind: 'run', lane: null, catchMs: now, catchYards: to.y - state.losY, targetId: designed.id, odds: null, fromId: designed.id, snap: true }, launchMs: now, arriveMs: now + ms } };
}

/**
 * The far snap gets there: he has it as from any direct snap, and it is played as a ball caught out there is, not as a run between the
 * blockers (`yac.far`: the line's work is over, nobody has a gap to fit or a run to read, everyone goes for him).
 */
export function snapArrives(state: PlayState, config: ResolvedConfig): PlayState {
  const play = runPlayOf(state, config), designed = state.ball.status === 'inFlight' ? diskOf(state.disks, state.ball.targetId) : undefined;
  if (!play || !designed) return state;
  const s = directSnap(state, play, designed, config);
  if (!s.line?.rf) return { ...s, yac: { ...s.yac!, far: true } };
  const { rf: _fits, ...line } = s.line;
  void _fits;
  return { ...s, line, yac: { ...s.yac!, far: true } };
}

/** Play action: the back carries out the run's fake (its path, without the ball) instead of a route. */
export function snapFake(state: PlayState, config: ResolvedConfig): PlayState {
  const fake = state.call.type === 'pass' ? state.call.fake : undefined;
  const play = fake ? config.run.plays.find((p) => p.id === fake.runId) : undefined;
  const back = runCarrierOf(state);
  if (!fake || !play || !back) return state;
  return { ...state, disks: state.disks.map((d) => (d.id === back.id ? { ...d, path: playPath(play.backPath, d, 'route', play.id, state, fake.dir, 'continue', config) } : d)) };
}
