/**
 * Field effects (lane FX): what the men do to the turf, worked out from how they move. A hard cut or a plant throws turf
 * the way the foot pushed, a man at speed kicks some up (more in rain and snow), and a tackle lands with a puff and, when
 * it is hard enough, a dent. Pure, and the picture only: the engine never reads any of it. `src/client/game/next/field_fx.ts`
 * draws it with 3d_engine's `createTurfFx`. World metres and seconds of the drawn play throughout.
 */
import type { SimEvent } from '../../../engine/src';
import { luminance } from '../team_paint';
import { lookTurf, type FieldLook } from '../field_look';

export type TurfSurface = 'grass' | 'turf' | 'wet' | 'snow';
/** The field under a sky (src/game/next/wx_weather.ts): wet in rain, white in snow, itself under anything else. */
export const surfaceOf = (sky: string): TurfSurface => (sky === 'rain' ? 'wet' : sky === 'snow' ? 'snow' : 'grass');

export interface FieldFxConfig {
  /** How far behind his velocity the one it is compared with trails, s: a change of velocity this quick is a cut. */
  lagS: number;
  /** A cut: the change (m/s) that starts to show and the change that shows in full, the speed he had, and the least time between two. */
  cut: { fromMps: number; fullMps: number; speedMps: number; everyS: number; least: number };
  /** A stride that kicks something up: metres between two, the speed it starts at and the speed that shows in full. */
  stride: { everyM: number; dry: [number, number]; loose: [number, number] };
  /** A body going down: how long after the hit he lands (s), and the closing speed (m/s, for a 220 lb man) that shows a little and in full. */
  land: { afterS: number; fromMps: number; fullMps: number; least: number; dentFrom: number; trip: number };
  /** His weight against this (lb): heavier men throw more, within these limits. */
  weight: { lb: number; limits: [number, number] };
  /** Farther than this in one frame (m) he was put there, not running. */
  jumpM: number;
  /** Bits are drawn this many times their real size: the game's camera is far off. */
  size: number;
}

export const FIELD_FX: FieldFxConfig = {
  lagS: 0.12,
  cut: { fromMps: 2.2, fullMps: 5, speedMps: 2.6, everyS: 0.38, least: 0.3 },
  stride: { everyM: 2.1, dry: [6.2, 9], loose: [3, 7.5] },
  land: { afterS: 0.36, fromMps: 1.5, fullMps: 9, least: 0.3, dentFrom: 5, trip: 0.4 },
  weight: { lb: 220, limits: [0.6, 1.6] },
  jumpM: 1.5,
  size: 1.7,
};

/** One man this frame: where he is drawn, how fast the play has him moving (world m/s), and his weight (lb; none: the config's). */
export interface FxMan {
  id: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  weightLb?: number;
}

/** Something the turf does: where, the way it is thrown (a unit vector), and how hard (0-1). */
export interface TurfAct {
  kind: 'cut' | 'stride' | 'land';
  id: string;
  x: number;
  z: number;
  dx: number;
  dz: number;
  power: number;
  /** A landing's mark, 0 (none) to 1. */
  dent: number;
}

interface Track { x: number; z: number; sx: number; sz: number; sinceCut: number; ran: number }
interface Falling { id: string; inS: number; dx: number; dz: number; power: number; dent: number }
export interface FxMemory { men: Map<string, Track>; falling: Falling[] }
export const newFxMemory = (): FxMemory => ({ men: new Map(), falling: [] });

const share = (v: number, from: number, full: number): number => Math.min(1, Math.max(0, (v - from) / (full - from)));
const atLeast = (least: number, k: number): number => least + (1 - least) * k;

/**
 * One drawn frame. `live`: the ball is in play (nobody cuts before the snap or after the whistle, but a man already
 * falling still lands). `events`: the engine's since the last frame drawn, each handed over once.
 */
export function stepFieldFx(m: FxMemory, men: readonly FxMan[], f: { dtS: number; live: boolean; events: readonly SimEvent[]; surface: TurfSurface }, c: FieldFxConfig = FIELD_FX): TurfAct[] {
  const out: TurfAct[] = [];
  if (!(f.dtS > 0)) return out;
  const at = new Map(men.map((p) => [p.id, p]));
  const heavy = (p: FxMan | undefined): number => Math.min(c.weight.limits[1], Math.max(c.weight.limits[0], Math.sqrt((p?.weightLb ?? c.weight.lb) / c.weight.lb)));
  // Who goes down on this tick, from the speeds just before it (the whistle stops everyone at once).
  for (const e of f.events) {
    const who = goesDown(e);
    if (!who || m.falling.some((x) => x.id === who.id)) continue;
    const a = m.men.get(who.id), b = who.by ? m.men.get(who.by) : undefined;
    if (!a) continue;
    const vx = a.sx + (b?.sx ?? 0), vz = a.sz + (b?.sz ?? 0), n = Math.hypot(vx, vz);
    const hit = (b ? Math.hypot(a.sx - b.sx, a.sz - b.sz) : Math.hypot(a.sx, a.sz)) * heavy(at.get(who.id));
    const k = share(hit, c.land.fromMps, c.land.fullMps), soft = b ? 1 : c.land.trip;
    m.falling.push({ id: who.id, inS: c.land.afterS, dx: n > 0.1 ? vx / n : 0, dz: n > 0.1 ? vz / n : 1, power: atLeast(c.land.least, k) * (b ? 1 : 0.7), dent: share(hit, c.land.dentFrom, c.land.fullMps) * soft });
  }
  m.falling = m.falling.filter((x) => {
    x.inS -= f.dtS;
    if (x.inS > 0) return true;
    const p = at.get(x.id);
    if (p) out.push({ kind: 'land', id: x.id, x: p.x, z: p.z, dx: x.dx, dz: x.dz, power: x.power, dent: x.dent });
    return false;
  });
  const follow = 1 - Math.exp(-f.dtS / c.lagS), [slow, fast] = f.surface === 'wet' || f.surface === 'snow' ? c.stride.loose : c.stride.dry;
  for (const p of men) {
    const t = m.men.get(p.id), moved = t ? Math.hypot(p.x - t.x, p.z - t.z) : 0;
    if (!t || moved > c.jumpM) {
      m.men.set(p.id, { x: p.x, z: p.z, sx: p.vx, sz: p.vz, sinceCut: 0, ran: 0 });
      continue;
    }
    const ax = p.vx - t.sx, az = p.vz - t.sz, turn = Math.hypot(ax, az), was = Math.hypot(t.sx, t.sz), now = Math.hypot(p.vx, p.vz);
    t.sinceCut += f.dtS;
    t.x = p.x;
    t.z = p.z;
    if (f.live && turn >= c.cut.fromMps && was >= c.cut.speedMps && t.sinceCut >= c.cut.everyS && !m.falling.some((x) => x.id === p.id)) {
      // The foot pushes the ground away from where he is going next.
      out.push({ kind: 'cut', id: p.id, x: p.x, z: p.z, dx: -ax / turn, dz: -az / turn, power: Math.min(1, atLeast(c.cut.least, share(turn, c.cut.fromMps, c.cut.fullMps)) * heavy(p)), dent: 0 });
      t.sinceCut = 0;
      t.ran = 0;
    } else if (f.live && now >= slow) {
      t.ran += moved;
      if (t.ran >= c.stride.everyM) {
        t.ran = 0;
        out.push({ kind: 'stride', id: p.id, x: p.x, z: p.z, dx: -p.vx / now, dz: -p.vz / now, power: Math.min(1, atLeast(0.35, share(now, slow, fast)) * heavy(p)), dent: 0 });
      }
    } else t.ran = 0;
    t.sx += ax * follow;
    t.sz += az * follow;
  }
  return out;
}

/** Whom an event puts on the ground, and who put him there (none: he went down on his own). */
function goesDown(e: SimEvent): { id: string; by?: string } | null {
  if (e.type === 'tackle') return { id: e.carrierId, by: e.tacklerId };
  if (e.type === 'sack') return { id: e.qbId, by: e.rusherId };
  if (e.type === 'dive' && !e.made) return { id: e.defenderId };
  if (e.type === 'stumble' && e.phase === 'fall') return { id: e.carrierId };
  return null;
}

/** What the turf's bits and marks are drawn in under a look: the surface's own on real grass; on a flat board, the board's color lifted (or darkened), so they read without adding a new color. */
export const BOARD_TINTS = { bit: 0.5, dirt: 0.32, puff: 0.4, mark: 0.16, light: 0.4, white: '#ffffff', black: '#000000' } as const;
export type TurfColors = { bit: string; dirt: string; puff: string; mark: string };
export function turfColors(look: FieldLook, b = BOARD_TINTS): TurfColors | null {
  if (!look.flat) return null;
  const board = lookTurf(look), to = luminance(board) > b.light ? b.black : b.white;
  return { bit: mixHex(board, to, b.bit), dirt: mixHex(board, to, b.dirt), puff: mixHex(board, to, b.puff), mark: mixHex(board, to, b.mark) };
}
function mixHex(a: string, z: string, k: number): string {
  const p = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(p(a, i) + (p(z, i) - p(a, i)) * k).toString(16).padStart(2, '0')).join('')}`;
}

/** The guard: effects are the first thing to go when frames run long, and come back only after a good while. */
export interface FxGuardConfig {
  /** The share of bits drawn at each step down; the last is off. */
  steps: readonly number[];
  /** A frame over this (ms) is long, under `goodMs` is good; one over `mostMs` counts as that long (a lone hitch), and one over `skipMs` (a hidden tab) not at all. */
  longMs: number;
  goodMs: number;
  mostMs: number;
  skipMs: number;
  /** Long for this share of the last frames' time steps down; good for `upS` steps up, twice as long after every step down. */
  smoothS: number;
  downS: number;
  upS: number;
  upMaxS: number;
}
export const FX_GUARD: FxGuardConfig = { steps: [1, 0.45, 0], longMs: 24, goodMs: 19.5, mostMs: 48, skipMs: 250, smoothS: 0.4, downS: 0.5, upS: 4, upMaxS: 64 };
export interface FxGuard { step: number; avgMs: number; longS: number; goodS: number; waitS: number }
export const newFxGuard = (c: FxGuardConfig = FX_GUARD): FxGuard => ({ step: 0, avgMs: c.goodMs, longS: 0, goodS: 0, waitS: c.upS });

/** One real frame of `ms`: the share of effects to draw now. */
export function stepFxGuard(g: FxGuard, ms: number, c: FxGuardConfig = FX_GUARD): number {
  if (ms > 0 && ms <= c.skipMs) {
    const had = Math.min(ms, c.mostMs), s = had / 1000;
    g.avgMs += (had - g.avgMs) * (1 - Math.exp(-s / c.smoothS));
    g.longS = g.avgMs > c.longMs ? g.longS + s : 0;
    g.goodS = g.avgMs < c.goodMs ? g.goodS + s : 0;
    if (g.longS >= c.downS && g.step < c.steps.length - 1) {
      g.step++;
      g.longS = 0;
      g.goodS = 0;
      g.waitS = Math.min(c.upMaxS, g.waitS * 2);
    } else if (g.goodS >= g.waitS && g.step > 0) {
      g.step--;
      g.goodS = 0;
    }
  }
  return c.steps[g.step]!;
}
