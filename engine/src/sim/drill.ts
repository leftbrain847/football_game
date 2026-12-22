import type { ResolvedConfig } from '../config/game';
import type { DrillRole } from '../config/drill';
import { nextFloat } from '../math/rng';
import * as det from '../math/det';
import { carrierOf } from './moves';
import { goalLineY } from './field';
import type { DrillState, PlayState, SimEvent, Stone } from './state';

/** Ids of drill tacklers: `w` and the pool slot (never a formation id). */
export const DRILL_ID_PREFIX = 'w';
export const isDrillId = (id: string): boolean => id.startsWith(DRILL_ID_PREFIX);

/** The men the rows are made of: the pool, and with `wholeDefense` the formation's defenders. */
const inRows = (d: Stone, config: ResolvedConfig): boolean => isDrillId(d.id) || (config.drill.wholeDefense && d.side === 'defense');

/** Seeded tries per tackler for a spot `minGapYds` from the rest of his row. */
const GAP_TRIES = 8;

/** Seeded draws in [0, 1) threading the play's rng, and the rng after them. */
function drawer(state: PlayState): { draw: () => number; rng: () => number } {
  let rng = state.rng;
  return {
    draw: () => {
      const r = nextFloat(rng);
      rng = r.state;
      return r.value;
    },
    rng: () => rng,
  };
}

/**
 * Drill rows (`config/drill.ts`) at play creation: the pool's roles drawn by weight, and every man lined up in rows from
 * `firstRowYds` past the line, as many rows as the pool fills. Pure.
 */
export function startDrill(state: PlayState, config: ResolvedConfig): PlayState {
  const D = config.drill;
  if (!D.enabled || D.pool < 1) return state;
  const { draw, rng } = drawer(state);
  const total = D.roles.reduce((a, r) => a + Math.max(0, r.weight), 0);
  const pool: Stone[] = [];
  for (let i = 0; i < D.pool && total > 0; i++) {
    let roll = draw() * total;
    let pick = D.roles[D.roles.length - 1]!;
    for (const r of D.roles) {
      roll -= Math.max(0, r.weight);
      if (roll < 0) {
        pick = r;
        break;
      }
    }
    pool.push(drillStone(`${DRILL_ID_PREFIX}${i}`, pick, { x: config.sport.field.widthYds / 2, y: state.losY - 50 }));
  }
  const drill: DrillState = { startY: state.losY, nextRowY: state.losY + D.firstRowYds, row: 0 };
  return lineUp({ ...state, rng: rng(), drill, disks: [...state.disks, ...pool] }, state.spotX, state.losY, null, config);
}

/**
 * One live tick: waiting men in range of the carrier wake (a `wake` event each); men far behind him, or chasers past
 * `maxChasers`, go back to waiting; and the waiting men behind him are lined up in rows ahead. Pure.
 */
export function drillTick(state: PlayState, config: ResolvedConfig): PlayState {
  const D = config.drill;
  if (!D.enabled || !state.drill || state.phase !== 'live') return state;
  const c = carrierOf(state);
  if (!c) return state;
  // Chasers past `maxChasers` (furthest back first) go back to waiting.
  const chasers = state.disks.filter((d) => inRows(d, config) && !d.dormant && d.pos.y < c.pos.y).sort((a, b) => b.pos.y - a.pos.y || (a.id < b.id ? -1 : 1));
  const extra = new Set(chasers.slice(D.maxChasers).map((d) => d.id));
  let events: SimEvent[] | null = null;
  let changed = false;
  const disks = state.disks.map((d): Stone => {
    if (!inRows(d, config)) return d;
    // Beaten (a move or a missed tackle stunned him): he is done.
    if (D.beatenGiveUp && !d.dormant && d.stunUntilMs !== null && d.stunUntilMs > state.timeMs) {
      changed = true;
      return { ...d, dormant: true, beaten: true, block: null };
    }
    if (!d.dormant && (d.pos.y < c.pos.y - D.dropBehindYds || extra.has(d.id))) {
      changed = true;
      return { ...d, dormant: true, ...(D.beatenGiveUp ? { beaten: true as const } : {}), vel: { x: 0, y: 0 }, stunUntilMs: null, block: null };
    }
    if (d.dormant && !d.beaten && d.pos.y >= c.pos.y) {
      const spec = roleSpec(d, config);
      const dx = d.pos.x - c.pos.x, dy = d.pos.y - c.pos.y;
      if (det.hypot(dx, dy) <= (spec?.wakeRadiusYds ?? 0) || (dy <= D.wakeDepthYds && Math.abs(dx) <= D.wakeWidthYds)) {
        changed = true;
        (events ??= [...state.events]).push({ type: 'wake', playerId: d.id, timeMs: state.timeMs });
        return woken(d);
      }
    }
    return d;
  });
  const s = changed ? { ...state, disks, ...(events ? { events } : {}) } : state;
  return lineUp(s, c.pos.x, c.pos.y, c.pos.y + D.spawnAheadYds, config);
}

/** The same man, awake (no `dormant` key at all, so his shape matches every other stone's). */
function woken(d: Stone): Stone {
  const out = { ...d };
  delete out.dormant;
  return out;
}

function roleSpec(d: Stone, config: ResolvedConfig): DrillRole | undefined {
  return config.drill.roles.find((r) => r.role === d.role);
}

/**
 * Line up rows from the waiting men behind `fromY` while the next row's depth is short of `untilY` and the goal line;
 * each row takes as many as it wants, if that many are free. `untilY` null: at creation, until the pool is used up.
 */
function lineUp(state: PlayState, aimX: number, fromY: number, untilY: number | null, config: ResolvedConfig): PlayState {
  const D = config.drill;
  const drill = state.drill;
  if (!drill) return state;
  const free = state.disks.filter((d) => inRows(d, config) && d.dormant && d.pos.y < fromY - (untilY === null ? 0 : D.recycleBehindYds)).map((d) => d.id);
  if (free.length === 0) return state;
  const width = config.sport.field.widthYds;
  // During the carry rows stop short of the goal line; at creation the men the field can't hold stand in the end zone.
  const atStart = untilY === null;
  const goal = goalLineY(config.sport);
  const endLine = goal + config.sport.field.endZoneYds - D.jitterYds - 1;
  const { draw, rng } = drawer(state);
  let { nextRowY, row } = drill;
  if (untilY !== null) nextRowY = Math.max(nextRowY, fromY + D.minAheadYds);
  const placed = new Map<string, { x: number; y: number }>();
  const lo = D.sidelineMarginYds, hi = width - D.sidelineMarginYds;
  while (free.length > 0 && (atStart || nextRowY < untilY!) && nextRowY < (atStart ? endLine : goal - D.jitterYds)) {
    const hundreds = Math.floor(Math.max(0, nextRowY - drill.startY - D.firstRowYds) / 100);
    const want = Math.min(D.perRow.max, D.perRow.base + D.perRow.per100Yds * hundreds);
    // In the end zone (creation only): the rest are packed into rows of the most a row holds.
    const inEndZone = nextRowY >= goal - D.jitterYds;
    const count = inEndZone ? Math.min(free.length, Math.max(1, Math.ceil(D.perRow.max))) : Math.max(1, Math.floor(want) + (draw() < want - Math.floor(want) ? 1 : 0));
    if (free.length < count && !atStart) break;
    row++;
    const xs: number[] = [];
    if (D.aimEvery > 0 && row % D.aimEvery === 0) xs.push(Math.min(hi, Math.max(lo, aimX + (draw() * 2 - 1) * D.aimSpreadYds)));
    while (xs.length < count) {
      let best = lo + draw() * (hi - lo), bestGap = gapTo(xs, best);
      for (let t = 1; t < GAP_TRIES && bestGap < D.minGapYds; t++) {
        const x = lo + draw() * (hi - lo), g = gapTo(xs, x);
        if (g > bestGap) {
          best = x;
          bestGap = g;
        }
      }
      xs.push(best);
    }
    for (const x of xs) {
      const id = free.shift();
      if (!id) break;
      placed.set(id, { x, y: nextRowY + (draw() * 2 - 1) * D.jitterYds });
    }
    nextRowY = inEndZone ? Math.min(endLine, nextRowY + Math.max(2, (endLine - goal) / 3)) : nextRowY + Math.max(D.rowGapMinYds, D.rowGapYds - D.rowGapPer100Yds * hundreds);
    // The end line itself takes whoever is left, in one last row.
    if (atStart && nextRowY >= endLine && free.length > 0) {
      for (let i = 0; free.length > 0; i++) placed.set(free.shift()!, { x: lo + ((i + 0.5) / Math.max(1, free.length + i + 1)) * (hi - lo), y: endLine });
    }
  }
  if (placed.size === 0) return state;
  const disks = state.disks.map((d): Stone => {
    const p = placed.get(d.id);
    if (!p) return d;
    const { beaten: _done, ...man } = d;
    return { ...man, pos: p, home: { x: p.x, y: p.y }, vel: { x: 0, y: 0 }, facing: -Math.PI / 2, stunUntilMs: null, dormant: true };
  });
  return { ...state, rng: rng(), disks, drill: { ...drill, nextRowY, row } };
}

const gapTo = (xs: readonly number[], x: number): number => xs.reduce((m, o) => Math.min(m, Math.abs(o - x)), Number.POSITIVE_INFINITY);

/** A waiting drill tackler, facing the offense. */
function drillStone(id: string, spec: DrillRole, pos: { x: number; y: number }): Stone {
  const base: Stone = {
    id, side: 'defense', role: spec.role, ratings: spec.ratings, routeTree: null, pos, vel: { x: 0, y: 0 }, facing: -Math.PI / 2, home: { x: pos.x, y: pos.y },
    routeId: null, motionId: null, path: null, crossedLos: false, block: null, stunUntilMs: null, shedUntilMs: null, dormant: true,
  };
  return spec.body ? { ...base, body: spec.body } : base;
}
