import type { DiskRole } from '../config/disk';
import type { ResolvedConfig } from '../config/game';
import type { Vec } from '../math/vec';
import { ballX } from './field';
import type { Side } from './state';

export interface FormationSpot {
  id: string;
  side: Side;
  role: DiskRole;
  pos: Vec;
}

/** `count` evenly spaced values from `a` to `b` (just `a` when count is 1). */
function spread(a: number, b: number, count: number): number[] {
  if (count === 1) return [a];
  return Array.from({ length: count }, (_, i) => a + ((b - a) * i) / (count - 1));
}

function assertInRange(label: string, value: number, range: { min: number; max: number }): void {
  if (!Number.isInteger(value) || value < range.min || value > range.max) {
    throw new Error(`${label} ${value} is outside ${range.min}–${range.max}`);
  }
}

/**
 * Generate offense spots: QB behind the ball; receivers split left/right;
 * per side, wide receivers (outside) then tight ends (inside) are spread from
 * the sideline margin inward; backs stack beside the QB.
 */
function offenseSpots(config: ResolvedConfig, losY: number): FormationSpot[] {
  const f = config.formation;
  const width = config.sport.field.widthYds;
  const cx = ballX(config.sport);
  const lineY = (role: DiskRole): number => losY - config.sim.losGapYds - config.disks.roles[role].radiusYds;

  const spots: FormationSpot[] = [{ id: 'o0', side: 'offense', role: 'QB', pos: { x: cx, y: losY - f.qbDepthYds } }];
  const sides: { WR: string[]; TE: string[] }[] = [
    { WR: [], TE: [] },
    { WR: [], TE: [] },
  ];
  const backs: string[] = [];
  const roles = new Map<string, DiskRole>();
  let wrCount = 0;
  let teCount = 0;

  for (let i = 1; i < f.offenseCount; i++) {
    const role = f.receiverRoles[(i - 1) % f.receiverRoles.length] ?? 'WR';
    const id = `o${i}`;
    roles.set(id, role);
    if (role === 'RB') backs.push(id);
    else if (role === 'WR') sides[wrCount++ % 2]?.WR.push(id);
    else sides[1 - (teCount++ % 2)]?.TE.push(id);
  }

  sides.forEach((side, s) => {
    const dir = s === 0 ? -1 : 1;
    const outerX = s === 0 ? f.sidelineMarginYds : width - f.sidelineMarginYds;
    const inner = side.TE.length > 0 ? f.teSplitYds : f.wrInnerSplitYds;
    const ordered = [...side.WR, ...side.TE];
    const lone = ordered.length === 1 && side.TE.length === 1;
    const xs = lone ? [cx + dir * f.teSplitYds] : spread(outerX, cx + dir * inner, ordered.length);
    ordered.forEach((id, j) => {
      const role = roles.get(id) ?? 'WR';
      const isSlot = role === 'WR' && j > 0;
      spots.push({ id, side: 'offense', role, pos: { x: xs[j] ?? cx, y: lineY(role) - (isSlot ? f.slotDepthYds : 0) } });
    });
  });

  backs.forEach((id, j) => {
    const dir = j % 2 === 0 ? 1 : -1;
    const x = cx + dir * (f.backOffsetYds + Math.floor(j / 2) * f.stackSpacingYds);
    spots.push({ id, side: 'offense', role: 'RB', pos: { x, y: losY - f.backDepthYds } });
  });

  return spots.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
}

/** Split `total` across weights by largest remainder (ties go to earlier bands). */
function apportion(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (sum > 0 ? (total * w) / sum : 0));
  const counts = exact.map(Math.floor);
  const order = exact.map((e, i) => ({ i, r: e - Math.floor(e) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; counts.reduce((a, b) => a + b, 0) < total; k++) {
    const idx = order[k % order.length]?.i ?? 0;
    counts[idx] = (counts[idx] ?? 0) + 1;
  }
  return counts;
}

/** Defenders fill depth bands, each spread evenly across the field. */
function defenseSpots(config: ResolvedConfig, losY: number): FormationSpot[] {
  const f = config.formation;
  const width = config.sport.field.widthYds;
  const counts = apportion(f.defenseCount, f.defenseBands.map((b) => b.weight));
  const spots: FormationSpot[] = [];
  f.defenseBands.forEach((band, b) => {
    const count = counts[b] ?? 0;
    if (count === 0) return;
    const xs =
      count === 1
        ? [ballX(config.sport)]
        : spread(f.defenseSidelineMarginYds, width - f.defenseSidelineMarginYds, count);
    xs.forEach((x) => {
      spots.push({ id: `d${spots.length}`, side: 'defense', role: 'DEF', pos: { x, y: losY + band.depthYds } });
    });
  });
  return spots;
}

/** Formation spots for the configured counts. Throws if a count is out of range. */
export function generateFormation(config: ResolvedConfig, losY: number): FormationSpot[] {
  const f = config.formation;
  assertInRange('offenseCount', f.offenseCount, f.offenseCountRange);
  assertInRange('defenseCount', f.defenseCount, f.defenseCountRange);
  return [...offenseSpots(config, losY), ...defenseSpots(config, losY)];
}
