/**
 * Every body size (`next.bz`, lane BZ): what being far bigger or smaller than any real player does. Every helper gives
 * its neutral value (the same number, 0 or 1, and no random roll) with the feature off or for an ordinary body, so
 * those snaps are bit for bit as before. A game that already sets its own size strengths keeps them, so size never counts
 * twice: with a wider `body.maxUnits` (sandbox, gauntlet) pounds already count past the usual clamp in blocks, tackles,
 * falls and contact moves, so the weight laws here stand down; `body.height`'s strengths replace the matching height law.
 */
import { DEFAULT_BODY, type Body } from '../../config/body';
import type { DiskParams } from '../../config/disk';
import type { ResolvedConfig } from '../../config/game';
import type { NextBzConfig } from '../../config/next/bz';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import type { PlayState, Stone } from '../state';

type Who = { role: Stone['role']; body?: Body };
type Sized = { body?: Body };
/** The parts of a config read here; a bare `{ body }` counts as off. */
export type SizeConfig = Pick<ResolvedConfig, 'body'> & { next?: Pick<ResolvedConfig['next'], 'bz'> };

const IN_PER_YD = 36;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** Over the band: v / its top; under it: v / its bottom; inside (or not a size at all): 1. */
const share = (v: number, b: { min: number; max: number }): number => (!(v > 0) || !Number.isFinite(v) ? 1 : v > b.max ? v / b.max : v < b.min ? v / b.min : 1);
const pow = (x: number, p: number): number => (x === 1 || p === 0 ? 1 : det.exp(p * det.log(x)));

/** Is the feature on? */
export const sizesOn = (config: SizeConfig): boolean => config.next?.bz.enabled === true;

/** His height and weight shares past the ordinary band; `null` when he plays as before. */
export function sizeShares(p: Sized, config: SizeConfig): { h: number; w: number } | null {
  const Z = config.next?.bz;
  if (!Z?.enabled || !p.body) return null;
  const h = share(p.body.heightIn, Z.ordinary.heightIn), w = share(p.body.weightLb, Z.ordinary.weightLb);
  return h === 1 && w === 1 ? null : { h, w };
}

/** How much the game counts a pound (`body.lbPerUnit`; the sandbox's "weight matters" 0× makes it next to nothing). */
const weightMatters = (config: SizeConfig): number => clamp(DEFAULT_BODY.lbPerUnit / config.body.lbPerUnit, 0, 2);
/** Does the game count pounds past the usual clamp itself? */
const countsPounds = (config: SizeConfig): boolean => config.body.maxUnits > DEFAULT_BODY.maxUnits;
/** Log of his weight share in contact (0 for an ordinary man), as far as the game counts weight and doesn't already. */
const lnW = (p: Sized, config: SizeConfig): number => {
  const s = sizeShares(p, config);
  return s && s.w !== 1 && !countsPounds(config) ? det.log(s.w) * weightMatters(config) : 0;
};
/** Log of his height share (0 for an ordinary man). */
const lnH = (p: Sized, config: SizeConfig): number => {
  const s = sizeShares(p, config);
  return s && s.h !== 1 ? det.log(s.h) : 0;
};

/** Top speed, acceleration, turning and catch reach for his size (the same object for an ordinary man). */
export function sizedParams(params: Readonly<DiskParams>, p: Who, config: SizeConfig): Readonly<DiskParams> {
  const s = sizeShares(p, config);
  if (!s) return params;
  const Z = config.next!.bz, M = Z.move, H = config.body.height;
  const load = Math.max(1, pow(s.w, Math.min(1, weightMatters(config))) / pow(s.h, M.loadHeightPower));
  const law = (l: NextBzConfig['move']['speed']): number => clamp(pow(s.h, l.height) * pow(load, l.load), l.min, l.max);
  return Object.freeze({
    ...params,
    maxSpeed: H.stridePerInch === 0 ? params.maxSpeed * law(M.speed) : params.maxSpeed,
    accel: params.accel * law(M.accel),
    turnRate: params.turnRate * law(M.turn),
    catchRadiusYds: H.catchPerInch === 0 ? params.catchRadiusYds * Math.max(Z.catch.minScale, pow(s.h, Z.catch.reachPower)) : params.catchRadiusYds,
  });
}

/**
 * His body radius (yd), or `null` for an ordinary man: `ordinaryRadius` (what a body of ordinary weight gets) grown by
 * √(weight share / height share), never wider than he is tall. Room is his real size, however much weight matters.
 */
export function sizedRadius(p: Who, config: SizeConfig, ordinaryRadius: (b: Body) => number): number | null {
  const s = sizeShares(p, config);
  if (!s) return null;
  const Z = config.next!.bz, O = Z.ordinary.weightLb, b = p.body!;
  const edge = ordinaryRadius({ heightIn: b.heightIn, weightLb: clamp(b.weightLb, O.min, O.max) });
  return Math.min(edge * Math.sqrt(s.w / s.h), Z.room.maxRadiusYds, b.heightIn > 0 ? b.heightIn / IN_PER_YD / 2 : Infinity);
}

/** Mass units on top of the clamped ones (`body.maxUnits`); 0 where the game has widened that clamp itself. */
export function extraMassUnits(p: Sized, config: SizeConfig): number {
  const l = lnW(p, config);
  return l === 0 ? 0 : config.next!.bz.massUnitsPerLog * l;
}

/** The rusher's bulk against his blockers' average, on the log scale × `block.shedPerLog` (0 when all are ordinary). */
function bulkEdge(rusher: Sized, blockers: readonly Sized[], config: SizeConfig): number {
  if (!sizesOn(config) || blockers.length === 0) return 0;
  const B = config.next!.bz.block;
  const lnBulk = (p: Sized): number => lnW(p, config) + B.perSmallHeightLog * Math.min(0, lnH(p, config));
  const r = lnBulk(rusher), bs = blockers.map(lnBulk);
  if (r === 0 && bs.every((b) => b === 0)) return 0;
  return B.shedPerLog * (r - det.log(bs.reduce((a, b) => a + det.exp(b), 0) / bs.length));
}

/** Times a block's shed rate for the men in it: a giant runs over a child, and no child sheds a giant. */
export function bulkShed(rusher: Sized, blockers: readonly Sized[], config: SizeConfig): number {
  const e = bulkEdge(rusher, blockers, config);
  return e === 0 ? 1 : det.exp(e);
}

/** A person's rush move, for the same men. */
export const bulkMove = (chance: number, rusher: Sized, blockers: readonly Sized[], config: SizeConfig): number => shifted(chance, bulkEdge(rusher, blockers, config));

/** How tall he is drawn holding or catching a ball, against an ordinary man (view only: `view/renderView.ts`). */
export const tallness = (p: Sized | undefined, config: SizeConfig): number => (p ? sizeShares(p, config)?.h ?? 1 : 1);

/** Times his arms' reach. */
export function armScale(p: Sized, config: SizeConfig): number {
  const s = sizeShares(p, config);
  return s ? pow(s.h, config.next!.bz.armPower) : 1;
}

/** Added to his score for a ball in the air. */
export function highPointExtra(p: Sized, config: SizeConfig): number {
  if (config.body.height.highPointPerInch !== 0) return 0;
  const l = lnH(p, config);
  return l === 0 ? 0 : config.next!.bz.catch.highPointPerLog * l;
}

/** A chance moved by `shift` log-odds (0 and 1 stay put). */
function shifted(chance: number, shift: number): number {
  if (shift === 0 || chance <= 0 || chance >= 1) return chance;
  return 1 / (1 + ((1 - chance) / chance) * det.exp(-shift));
}

/** A tackle's or a sack's chance for the two men's sizes. */
export function sizedTackle(chance: number, tackler: Sized, carrier: Sized, config: SizeConfig): number {
  if (!sizesOn(config)) return chance;
  const T = config.next!.bz.tackle;
  return shifted(chance, T.perWeightLog * (lnW(tackler, config) - lnW(carrier, config)) + T.perSmallHeightLog * Math.min(0, lnH(tackler, config)));
}

/** A hurdle's chance for the two men's heights. */
export function sizedHurdle(chance: number, carrier: Sized, tackler: Sized, config: SizeConfig): number {
  if (!sizesOn(config)) return chance;
  return shifted(chance, config.next!.bz.hurdlePerLog * (lnH(carrier, config) - lnH(tackler, config)));
}

/** Yards added to where the carrier's fall takes him. */
export function sizedFall(tackler: Sized, carrier: Sized, config: SizeConfig): number {
  if (!sizesOn(config)) return 0;
  const Z = config.next!.bz, F = Z.fall, s = sizeShares(carrier, config);
  const tallYds = s && s.h > 1 ? (carrier.body!.heightIn - Z.ordinary.heightIn.max) / IN_PER_YD : 0;
  return clamp(F.perWeightLog * (lnW(carrier, config) - lnW(tackler, config)) + F.perTallYd * tallYds, -F.maxYds, F.maxYds);
}

/** Times the shove a beaten tackler takes. */
export function shoveScale(carrier: Sized, tackler: Sized, config: SizeConfig): number {
  const d = lnW(carrier, config) - lnW(tackler, config);
  if (d === 0) return 1;
  const S = config.next!.bz.shove;
  return clamp(det.exp(S.power * d), S.min, S.max);
}

/**
 * A pass batted at the line by a man far taller than the passer (or the line, over a very short passer). Rolls only
 * where one of the two is past the ordinary band and the gap is past `bat.freeIn`. Never on a lateral.
 */
export function sizedBat(state: PlayState, qb: Stone, to: { x: number; y: number }, config: ResolvedConfig): { id: string | null; rng: number } {
  let rng = state.rng;
  if (!sizesOn(config) || config.body.height.bat.perInch > 0) return { id: null, rng };
  const B = config.next.bz.bat, N = config.body.neutral;
  const dx = to.x - qb.pos.x, dy = to.y - qb.pos.y, len = det.hypot(dx, dy);
  if (len === 0) return { id: null, rng };
  const cosLane = det.cos((B.laneDeg * Math.PI) / 180), qbIn = qb.body?.heightIn ?? N[qb.role].heightIn;
  const odd = sizeShares(qb, config) !== null;
  for (const d of state.disks) {
    if (d.side !== 'defense' || (!odd && !sizeShares(d, config))) continue;
    const over = (d.body?.heightIn ?? N[d.role].heightIn) - qbIn - B.freeIn;
    if (!(over > 0)) continue;
    const ox = d.pos.x - qb.pos.x, oy = d.pos.y - qb.pos.y, gap = det.hypot(ox, oy);
    if (gap > B.reachYds || gap === 0 || (ox * dx + oy * dy) / (gap * len) < cosLane) continue;
    const roll = nextFloat(rng);
    rng = roll.state;
    if (roll.value < Math.min(B.maxChance, B.perInch * over)) return { id: d.id, rng };
  }
  return { id: null, rng };
}
