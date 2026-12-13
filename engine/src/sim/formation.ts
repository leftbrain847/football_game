import type { DiskRole } from '../config/disk';
import type { DefensePackage } from '../config/formation';
import { techniquesOf } from '../config/defense';
import type { ResolvedConfig } from '../config/game';
import type { Vec } from '../math/vec';
import { depthScale } from './defenseRoles';
import { fieldLength } from './field';
import { compareIds, type Side } from './state';

export interface FormationSpot {
  id: string;
  side: Side;
  role: DiskRole;
  pos: Vec;
  /** A lineman who reported eligible (`formation.eligibleLine`): he runs a route. */
  eligible?: true;
  /** A lineman split out past `line.splitReachYds`: a downfield blocker, not in the trenches. */
  split?: true;
}

/** `count` evenly spaced values from `a` to `b` (just the midpoint when count is 1). */
function spread(a: number, b: number, count: number): number[] {
  if (count === 1) return [(a + b) / 2];
  return Array.from({ length: count }, (_, i) => a + ((b - a) * i) / (count - 1));
}

/** Like `spread`, but a single value sits at `a` (the old receiver rule: a lone player stays outside). */
function spreadFromA(a: number, b: number, count: number): number[] {
  return count === 1 ? [a] : spread(a, b, count);
}

function assertInRange(label: string, value: number, range: { min: number; max: number }): void {
  if (!Number.isInteger(value) || value < range.min || value > range.max) {
    throw new Error(`${label} ${value} is outside ${range.min}–${range.max}`);
  }
}

/** Half the width of the offensive line, centre to centre (0 with one lineman or none). */
export const lineHalfWidth = (config: ResolvedConfig): number => (Math.max(1, config.formation.lineCount) - 1) * config.formation.lineSplitYds * 0.5;

/**
 * The linemen's x, left to right: centred on the ball, or with `formation.unbalanced` the back-side tackle moved
 * outside the play-side one (the centre stays over the ball).
 */
export function lineXsOf(config: ResolvedConfig, cx: number): number[] {
  const f = config.formation;
  if (f.lineCount === 0) return [];
  if (f.lineCount === 1) return [cx];
  const half = lineHalfWidth(config);
  const xs = Array.from({ length: f.lineCount }, (_, i) => cx - half + i * f.lineSplitYds);
  if (!f.unbalanced || f.lineCount < 3) return xs;
  // Move the end man on the short side to the far end of the long side, then recentre so a lineman sits over the ball.
  const moved = f.unbalanced > 0 ? [...xs.slice(1), xs[xs.length - 1]! + f.lineSplitYds] : [xs[0]! - f.lineSplitYds, ...xs.slice(0, -1)];
  const centre = moved.reduce((best, x) => (Math.abs(x - cx) < Math.abs(best - cx) ? x : best), moved[0]!);
  return moved.map((x) => x - (centre - cx));
}

/**
 * The line as it stands (`lineXsOf`), flipped with the offense (`formation.mirror`): built around the mirrored ball
 * and reflected back across `cx`, still left to right.
 */
function lineXsAt(config: ResolvedConfig, cx: number): number[] {
  if (!config.formation.mirror) return lineXsOf(config, cx);
  const at = config.sport.field.widthYds - cx;
  return lineXsOf(config, at).map((x) => cx + (at - x)).reverse();
}

/** y of a player on the line of scrimmage, on `side`. */
const onLine = (config: ResolvedConfig, losY: number, role: DiskRole, side: Side): number => {
  const off = config.sim.losGapYds + config.disks.roles[role].radiusYds;
  return side === 'offense' ? losY - off : losY + off;
};

/**
 * Offense spots: QB behind the ball; the line centred on it; receivers split
 * left/right; per side, wide receivers (outside) then tight ends (inside,
 * just outside the line) are spread from the sideline margin inward; backs
 * beside the QB. Ids: `o0` QB, then receivers `o1…`, then linemen.
 */
function offenseSpots(config: ResolvedConfig, losY: number, cx: number): FormationSpot[] {
  const f = config.formation;
  const width = config.sport.field.widthYds;
  const lineXs = lineXsOf(config, cx);
  // Each side's edge of the line (an unbalanced line has a long side): tight ends line up outside it.
  const edge = (dir: -1 | 1) =>
    lineXs.length === 0 ? f.teSplitYds : f.unbalanced ? Math.abs((dir < 0 ? lineXs[0]! : lineXs[lineXs.length - 1]!) - cx) + f.teSplitYds : lineHalfWidth(config) + f.teSplitYds;
  const lineY = (role: DiskRole): number => onLine(config, losY, role, 'offense');

  const qb = f.qbSpot ? { x: cx + f.qbSpot.x, y: losY - f.qbSpot.y } : { x: cx, y: losY - f.qbDepthYds };
  const spots: FormationSpot[] = [{ id: 'o0', side: 'offense', role: 'QB', pos: qb }];
  const sides: { WR: string[]; TE: string[] }[] = [
    { WR: [], TE: [] },
    { WR: [], TE: [] },
  ];
  const backs: string[] = [];
  const roles = new Map<string, DiskRole>();
  let wrCount = 0;
  let teCount = 0;

  const receivers = f.offenseCount - 1 - f.lineCount;
  for (let i = 1; i <= receivers; i++) {
    const role = f.receiverRoles[(i - 1) % f.receiverRoles.length] ?? 'WR';
    const id = `o${i}`;
    roles.set(id, role);
    if (role === 'RB') backs.push(id);
    else if (role === 'WR') sides[wrCount++ % 2]?.WR.push(id);
    else sides[1 - (teCount++ % 2)]?.TE.push(id);
  }

  sides.forEach((side, s) => {
    const dir = s === 0 ? -1 : 1;
    const lineHalf = edge(dir);
    const outerX = s === 0 ? f.sidelineMarginYds : width - f.sidelineMarginYds;
    const inner = side.TE.length > 0 ? lineHalf : Math.max(f.wrInnerSplitYds, lineHalf + f.lineSplitYds);
    const ordered = [...side.WR, ...side.TE];
    const lone = ordered.length === 1 && side.TE.length === 1;
    const xs = lone ? [cx + dir * lineHalf] : spreadFromA(outerX, cx + dir * inner, ordered.length);
    ordered.forEach((id, j) => {
      const role = roles.get(id) ?? 'WR';
      const isSlot = role === 'WR' && j > 0;
      spots.push({ id, side: 'offense', role, pos: { x: xs[j] ?? cx, y: lineY(role) - (isSlot ? f.slotDepthYds : 0) } });
    });
  });

  backs.forEach((id, j) => {
    const at = f.backSpots?.[j];
    if (at) {
      spots.push({ id, side: 'offense', role: 'RB', pos: { x: cx + at.x, y: losY - at.y } });
      return;
    }
    const dir = j % 2 === 0 ? 1 : -1;
    const x = cx + dir * (f.backOffsetYds + Math.floor(j / 2) * f.stackSpacingYds);
    spots.push({ id, side: 'offense', role: 'RB', pos: { x, y: losY - f.backDepthYds } });
  });

  // A designed formation: each receiver given a spot stands there (a wide man on the hash keeps the sideline margin, as
  // receivers align by the numbers).
  if (f.receiverSpots) {
    for (const sp of spots) {
      const at = sp.side === 'offense' && sp.role !== 'QB' ? f.receiverSpots[Number(sp.id.slice(1)) - 1] : undefined;
      if (at) sp.pos = { x: Math.min(width - f.sidelineMarginYds, Math.max(f.sidelineMarginYds, cx + at.x)), y: at.y <= 0 ? lineY(sp.role) : losY - at.y };
    }
  }

  lineXs.forEach((x, i) => {
    const at = f.lineSpots?.[i];
    const spot: FormationSpot = { id: `o${receivers + 1 + i}`, side: 'offense', role: 'OL', pos: { x, y: lineY('OL') } };
    if (at) {
      // A designed line: each lineman where he's drawn (in bounds by the formation margin), on the line or off it.
      spot.pos = { x: Math.min(width - f.sidelineMarginYds, Math.max(f.sidelineMarginYds, cx + at.x)), y: at.y <= 0 ? lineY('OL') : losY - at.y };
      if (Math.abs(spot.pos.x - cx) > config.line.splitReachYds) spot.split = true;
    }
    if (f.eligibleLine?.includes(i)) spot.eligible = true;
    spots.push(spot);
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

/** Generic defenders fill depth bands, each spread evenly across the field (small-sided play). */
function bandSpots(config: ResolvedConfig, losY: number, cx: number): FormationSpot[] {
  const f = config.formation;
  const width = config.sport.field.widthYds;
  const counts = apportion(f.defenseCount, f.defenseBands.map((b) => b.weight));
  const spots: FormationSpot[] = [];
  f.defenseBands.forEach((band, b) => {
    const count = counts[b] ?? 0;
    if (count === 0) return;
    const xs = count === 1 ? [cx] : spread(f.defenseSidelineMarginYds, width - f.defenseSidelineMarginYds, count);
    xs.forEach((x) => {
      spots.push({ id: `d${spots.length}`, side: 'defense', role: 'DEF', pos: { x, y: losY + band.depthYds } });
    });
  });
  return spots;
}

/**
 * Receivers corners line up over, in order: the widest on each side
 * (left, then right), then the next widest on each side, and so on.
 * Backs in the backfield don't count.
 */
function coverOrder(offense: FormationSpot[], cx: number): FormationSpot[] {
  const split = offense.filter((o) => o.role === 'WR' || o.role === 'TE' || o.eligible || o.split);
  const side = (left: boolean) =>
    split.filter((o) => (o.pos.x < cx) === left).sort((a, b) => Math.abs(b.pos.x - cx) - Math.abs(a.pos.x - cx) || compareIds(a.id, b.id));
  const left = side(true);
  const right = side(false);
  const out: FormationSpot[] = [];
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const l = left[i];
    const r = right[i];
    if (l) out.push(l);
    if (r) out.push(r);
  }
  return out;
}

/**
 * A personnel package: linemen across the offensive line, linebackers in the
 * box, corners over the receivers (widest first; inside ones a little
 * shallower), safeties deep either side of the ball. Ids `d0…` in that order.
 */
function packageSpots(config: ResolvedConfig, pkg: DefensePackage, losY: number, cx: number, offense: FormationSpot[]): FormationSpot[] {
  const a = config.formation.defenseAlignment;
  const width = config.sport.field.widthYds;
  const spots: FormationSpot[] = [];
  const add = (role: DiskRole, x: number, y: number) => spots.push({ id: `d${spots.length}`, side: 'defense', role, pos: { x, y } });
  // Near the goal everyone off the line plays shallower (`defense.compress`).
  const k = depthScale(losY, config);

  // Linemen across the offense's actual line (an unbalanced line pulls them to its long side).
  const line = lineXsAt(config, cx);
  const dlHalf = lineHalfWidth(config) + a.dlWidenYds;
  // A designed line: over the linemen in the trenches as they stand (split ones get a corner, below).
  const held = config.formation.lineSpots ? offense.filter((o) => o.role === 'OL' && !o.split && !o.eligible).map((o) => o.pos.x) : [];
  // Never narrower than the standard front (a lone center still faces four men across the usual width).
  const mid = held.length ? (Math.min(...held) + Math.max(...held)) / 2 : cx;
  const half = held.length ? Math.max(dlHalf, (Math.max(...held) - Math.min(...held)) / 2 + a.dlWidenYds) : dlHalf;
  const left = held.length ? mid - half : config.formation.unbalanced ? (line[0] ?? cx) - a.dlWidenYds : cx - dlHalf;
  const right = held.length ? mid + half : config.formation.unbalanced ? (line[line.length - 1] ?? cx) + a.dlWidenYds : cx + dlHalf;
  for (const x of spread(left, right, pkg.counts.DL)) add('DL', x, onLine(config, losY, 'DL', 'defense'));
  for (const x of spread(cx - a.lbSpanYds / 2, cx + a.lbSpanYds / 2, pkg.counts.LB)) add('LB', x, losY + k * a.lbDepthYds);

  // A run blitz rolls a safety into the box (`defense.runBlitz`).
  const t = techniquesOf(config, config.defense.coverage);
  const over = coverOrder(offense, cx);
  const margin = config.formation.defenseSidelineMarginYds;
  const extra = spread(margin, width - margin, Math.max(1, pkg.counts.CB));
  for (let i = 0; i < pkg.counts.CB; i++) {
    const r = over[i];
    const inside = r !== undefined && over.slice(0, i).some((o) => (o.pos.x < cx) === (r.pos.x < cx));
    if (r) add('CB', r.pos.x, losY + k * (inside ? a.slotCbDepthYds : a.cbDepthYds));
    else add('CB', extra[i] ?? cx, losY + k * a.cbDepthYds);
  }
  const sx = pkg.counts.S === 2 ? [cx - a.safetySplitYds, cx + a.safetySplitYds] : spread(cx - a.safetySplitYds, cx + a.safetySplitYds, pkg.counts.S);
  sx.forEach((x, i) => {
    // Run blitz: the last safety (the right one) rolls down into the box.
    if (t.runBlitz && sx.length >= 2 && i === sx.length - 1) add('S', cx + config.defense.runBlitz.boxOffsetYds, losY + k * config.defense.runBlitz.boxDepthYds);
    else add('S', x, losY + k * a.safetyDepthYds);
  });
  return shaded(config, spots);
}

/**
 * A designed defense (`formation.defenseSpots`): each defender given a spot stands there, on the field and on his side
 * of the ball (never nearer the line than his own alignment on it). Null or absent entries (and non-finite ones) keep
 * the package's spot; no designed spots is the same array back.
 */
function designedDefense(config: ResolvedConfig, spots: FormationSpot[], losY: number, cx: number): FormationSpot[] {
  const d = config.formation.defenseSpots;
  if (!d) return spots;
  const width = config.sport.field.widthYds;
  const length = fieldLength(config.sport);
  return spots.map((s) => {
    const at = d[Number(s.id.slice(1))];
    if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return s;
    const r = config.disks.roles[s.role].radiusYds;
    const y = Math.min(length - r, Math.max(onLine(config, losY, s.role, 'defense'), losY + at.y));
    return { ...s, pos: { x: Math.min(width - r, Math.max(r, cx + at.x)), y } };
  });
}

/** The whole defense slid across the field (`defense.shade`): zero is the same spots, untouched. */
function shaded(config: ResolvedConfig, spots: FormationSpot[]): FormationSpot[] {
  const { yds, maxYds } = config.defense.shade;
  const cap = Math.max(0, maxYds); // a negative cap is no cap on the shift's size: no shift
  const dx = Math.max(-cap, Math.min(cap, yds));
  if (!Number.isFinite(dx) || dx === 0) return spots;
  const margin = config.formation.defenseSidelineMarginYds;
  const far = config.sport.field.widthYds - margin;
  return spots.map((s) => ({ ...s, pos: { x: Math.max(Math.min(s.pos.x, margin), Math.min(Math.max(s.pos.x, far), s.pos.x + dx)), y: s.pos.y } }));
}

/**
 * The offense flipped (`formation.mirror`): lined up around the mirrored ball (`width − spotX`), so the near sideline
 * is the far one, then each spot reflected back across the ball. A man over the ball stays exactly on it.
 */
function mirroredOffense(config: ResolvedConfig, losY: number, spotX: number): FormationSpot[] {
  const at = config.sport.field.widthYds - spotX;
  return offenseSpots(config, losY, at).map((s) => ({ ...s, pos: { x: spotX + (at - s.pos.x), y: s.pos.y } }));
}

/** The selected package, or `null` for generic defenders. Throws on an unknown id. */
export function defensePackage(config: ResolvedConfig): DefensePackage | null {
  const id = config.formation.defensePackageId;
  if (id === null) return null;
  const pkg = config.formation.defensePackages.find((p) => p.id === id);
  if (!pkg) throw new Error(`Unknown defense package "${id}"`);
  return pkg;
}

/** Formation spots for the configured personnel, around the ball at `spotX`. Throws if a count is out of range. */
export function generateFormation(config: ResolvedConfig, losY: number, spotX: number): FormationSpot[] {
  const f = config.formation;
  assertInRange('offenseCount', f.offenseCount, f.offenseCountRange);
  if (!Number.isInteger(f.lineCount) || f.lineCount < 0 || f.lineCount > f.offenseCount - 1) {
    throw new Error(`lineCount ${f.lineCount} must be 0–${f.offenseCount - 1}`);
  }
  const offense = f.mirror ? mirroredOffense(config, losY, spotX) : offenseSpots(config, losY, spotX);
  const pkg = defensePackage(config);
  if (!pkg) {
    assertInRange('defenseCount', f.defenseCount, f.defenseCountRange);
    return [...offense, ...designedDefense(config, shaded(config, bandSpots(config, losY, spotX)), losY, spotX)];
  }
  assertInRange(`defense package "${pkg.id}" count`, pkg.counts.DL + pkg.counts.LB + pkg.counts.CB + pkg.counts.S, f.defenseCountRange);
  return [...offense, ...designedDefense(config, packageSpots(config, pkg, losY, spotX, offense), losY, spotX)];
}
