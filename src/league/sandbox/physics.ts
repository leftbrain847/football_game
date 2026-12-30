/**
 * Physics: the physical constants the engine actually reads, each one dial with today's value as its standard and
 * limits widened 3× around it. A dial at its standard writes nothing, so an untouched league plays bit for bit as
 * before. Ball flight (gravity, air, spiral: `qb.flight`), wind (`qb.wind`, seeded gusts, on kicks too) and height
 * (`body.height`) are new to the engine, each off at its standard. The bounce of a loose ball is the one thing it
 * doesn't model (the recovery chance stands in for it). Pure.
 */
import { DEFAULT_GAME_CONFIG, DISK_ROLES, FLIGHT_STANDARD, HEIGHT_FULL, type DeepPartial, type GameConfig } from '../../../engine/src';
import { widened } from './dist';
import { SANDBOX_LIMITS } from './config';

export type PhysicsId =
  | 'topSpeed' | 'traction' | 'catchRadius' | 'throwSpeed' | 'throwScatter' | 'tackleForce' | 'massEffect' | 'momentum'
  | 'fumbles' | 'looseBall' | 'lateralSpeed' | 'fieldLength' | 'fieldWidth' | 'endZone' | 'windSpeed' | 'windToward' | 'windGusts'
  | 'heightReach' | 'heightHighPoint' | 'heightBat' | 'heightLeverage' | 'heightStride' | 'gravity' | 'air' | 'spiral';

export interface PhysicsSpec {
  id: PhysicsId;
  group: 'Players' | 'Ball' | 'Flight' | 'Contact' | 'Height' | 'Field' | 'Wind';
  label: string;
  help: string;
  unit: string;
  /** Today's value (a scale is 1). */
  standard: number;
  /** The range a person would plan for, before widening. */
  planned: [number, number];
  /** Where it stops meaning anything (kept by the limits). */
  floor: number;
  ceiling?: number;
  step: number;
  /** The engine settings for a value (only called away from the standard). */
  write: (v: number) => DeepPartial<GameConfig>;
  /** Where the value shows in a league's rules, and how to read it back (for the rules log). */
  at: { path: string[]; value: (x: number) => number };
}

const G = DEFAULT_GAME_CONFIG;
const roles = (f: (r: (typeof DISK_ROLES)[number]) => object): DeepPartial<GameConfig> => ({ disks: { roles: Object.fromEntries(DISK_ROLES.map((r) => [r, f(r)])) } }) as DeepPartial<GameConfig>;
const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;
const p1 = (v: number): number => Math.min(1, Math.max(0, v));
const F = G.sport.field, SER = G.sport.series;
/** A height strength: 0 (today: height counts only on contested catches, engine `sim/next/ct_catch.ts`) to 1× (`HEIGHT_FULL`), widened 3×. */
const heightDial = (id: PhysicsId, key: 'catchPerInch' | 'highPointPerInch' | 'leveragePerInch' | 'stridePerInch', full: number, label: string, help: string): PhysicsSpec => ({
  id, group: 'Height', label, help, unit: '×', standard: 0, planned: [0, 1], floor: 0, step: 0.05,
  at: { path: ['body', 'height', key], value: (x) => x / full },
  write: (v) => ({ body: { height: { [key]: r6(full * v) } } }) as DeepPartial<GameConfig>,
});

export const PHYSICS: readonly PhysicsSpec[] = [
  { id: 'topSpeed', at: { path: ['disks','roles','QB','maxSpeed'], value: (x) => x / G.disks.roles.QB.maxSpeed }, group: 'Players', label: 'Top speed', unit: '×', standard: 1, planned: [0.5, 2], floor: 0.05, step: 0.05, help: 'Every player’s top speed.', write: (v) => roles((r) => ({ maxSpeed: r6(G.disks.roles[r].maxSpeed * v) })) },
  { id: 'traction', at: { path: ['disks','roles','QB','accel'], value: (x) => x / G.disks.roles.QB.accel }, group: 'Players', label: 'Traction', unit: '×', standard: 1, planned: [0.3, 2], floor: 0.05, step: 0.05, help: 'Grip on the turf: how fast players speed up, stop and turn. Low is ice or mud.', write: (v) => roles((r) => ({ accel: r6(G.disks.roles[r].accel * v), turnRate: r6(G.disks.roles[r].turnRate * v) })) },
  { id: 'catchRadius', at: { path: ['disks','roles','QB','catchRadiusYds'], value: (x) => x / G.disks.roles.QB.catchRadiusYds }, group: 'Ball', label: 'Catch reach', unit: '×', standard: 1, planned: [0.3, 2], floor: 0.05, step: 0.05, help: 'How far a player can reach for a ball.', write: (v) => roles((r) => ({ catchRadiusYds: r6(G.disks.roles[r].catchRadiusYds * v) })) },
  { id: 'throwSpeed', at: { path: ['qb','ballSpeed'], value: (x) => x }, group: 'Ball', label: 'Throw speed', unit: 'yd/s', standard: G.qb.ballSpeed, planned: [10, 40], floor: 2, step: 1, help: 'How fast a pass travels (less drag, a lighter ball: faster).', write: (v) => ({ qb: { ballSpeed: v } }) },
  { id: 'throwScatter', at: { path: ['qb','accuracy','baseErrorYds'], value: (x) => x / G.qb.accuracy.baseErrorYds }, group: 'Ball', label: 'Throw scatter', unit: '×', standard: 1, planned: [0, 3], floor: 0, step: 0.05, help: 'How far a throw lands from where it was aimed.', write: (v) => ({ qb: { accuracy: { baseErrorYds: r6(G.qb.accuracy.baseErrorYds * v), errorPerYd: r6(G.qb.accuracy.errorPerYd * v) } } }) },
  { id: 'lateralSpeed', at: { path: ['yac','lateral','speedYdsPerS'], value: (x) => x }, group: 'Ball', label: 'Lateral toss speed', unit: 'yd/s', standard: G.yac.lateral.speedYdsPerS, planned: [8, 35], floor: 1, step: 1, help: 'How fast a pitch to a teammate travels.', write: (v) => ({ yac: { lateral: { speedYdsPerS: v } } }) },
  { id: 'tackleForce', at: { path: ['yac','tackle','minChance'], value: (x) => x / G.yac.tackle.minChance }, group: 'Contact', label: 'Tackle force', unit: '×', standard: 1, planned: [0.3, 2], floor: 0, step: 0.05, help: 'How often a defender in reach brings the carrier down (a chance: it never passes certain).', write: (v) => ({ yac: { tackle: { chancePerTick: r6(p1(G.yac.tackle.chancePerTick * v)), minChance: r6(p1(G.yac.tackle.minChance * v)), maxChance: r6(p1(G.yac.tackle.maxChance * Math.max(1, v))) } } }) },
  { id: 'massEffect', at: { path: ['body','lbPerUnit'], value: (x) => G.body.lbPerUnit / x }, group: 'Contact', label: 'Weight matters', unit: '×', standard: 1, planned: [0, 3], floor: 0, step: 0.05, help: 'How much a pound counts in blocks, tackles and falls (0: weight means nothing).', write: (v) => ({ body: { lbPerUnit: v <= 0 ? 1e9 : r6(G.body.lbPerUnit / v) } }) },
  { id: 'momentum', at: { path: ['yac','tackle','fallForwardYds'], value: (x) => x / G.yac.tackle.fallForwardYds }, group: 'Contact', label: 'Momentum transfer', unit: '×', standard: 1, planned: [0, 3], floor: 0, step: 0.05, help: 'Yards a carrier carries through the hit as he goes down.', write: (v) => ({ yac: { tackle: { fallForwardYds: r6(G.yac.tackle.fallForwardYds * v), momentumS: r6(G.yac.tackle.momentumS * v), maxFallYds: r6(G.yac.tackle.maxFallYds * Math.max(1, v)) } } }) },
  { id: 'fumbles', at: { path: ['yac','fumbles','chancePerTackle'], value: (x) => x / G.yac.fumbles.chancePerTackle }, group: 'Contact', label: 'Fumbles on contact', unit: '×', standard: 1, planned: [0, 5], floor: 0, step: 0.1, help: 'How often a tackle knocks the ball loose.', write: (v) => ({ yac: { fumbles: { chancePerTackle: r6(p1(G.yac.fumbles.chancePerTackle * v)) } } }) },
  { id: 'looseBall', at: { path: ['yac','fumbles','offenseRecoveryChance'], value: (x) => x }, group: 'Contact', label: 'Loose ball to the offense', unit: '', standard: G.yac.fumbles.offenseRecoveryChance, planned: [0, 1], floor: 0, ceiling: 1, step: 0.05, help: 'Chance the offense falls on its own fumble (the engine has no bounce: this is the bounce).', write: (v) => ({ yac: { fumbles: { offenseRecoveryChance: p1(v) } } }) },
  heightDial('heightReach', 'catchPerInch', HEIGHT_FULL.catchPerInch, 'Height: catch reach', 'Taller players reach further for a ball, shorter ones less (per inch from the position’s usual height). 0: only the little it counts already, on contested catches.'),
  heightDial('heightHighPoint', 'highPointPerInch', HEIGHT_FULL.highPointPerInch, 'Height: jump balls', 'In a contested catch, the taller man wins the high point more often.'),
  { id: 'heightBat', group: 'Height', label: 'Height: batted passes', help: 'A defender at the line who is taller than the passer, in the throw’s lane, can bat it down.', unit: '×', standard: 0, planned: [0, 1], floor: 0, step: 0.05,
    at: { path: ['body', 'height', 'bat', 'perInch'], value: (x) => x / HEIGHT_FULL.batPerInch },
    write: (v) => ({ body: { height: { bat: { perInch: r6(HEIGHT_FULL.batPerInch * v) } } } }) },
  heightDial('heightLeverage', 'leveragePerInch', HEIGHT_FULL.leveragePerInch, 'Height: tackle leverage', 'A taller carrier carries his weight higher and goes down easier; low men win.'),
  heightDial('heightStride', 'stridePerInch', HEIGHT_FULL.stridePerInch, 'Height: stride', 'Longer legs, a little more top speed (and shorter, less).'),
  { id: 'gravity', group: 'Flight', label: 'Gravity', unit: '× Earth', standard: 1, planned: [1 / 6, 2], floor: 0.02, step: 0.01,
    help: 'Passes keep their arc, so in low gravity they hang longer and go further (the Moon is 0.17); in high gravity long balls come down short. Kicks carry with it.',
    at: { path: ['qb', 'flight', 'gravityYdsPerS2'], value: (x) => x / FLIGHT_STANDARD.gravity },
    write: (v) => ({ qb: { flight: { gravityYdsPerS2: r6(FLIGHT_STANDARD.gravity * v) } } }) as DeepPartial<GameConfig> },
  { id: 'air', group: 'Flight', label: 'Air', unit: '×', standard: 1, planned: [0, 3], floor: 0, step: 0.05,
    help: 'Drag on the ball: thicker air slows long throws and kicks; 0 is no air at all (a faster ball that no wind can touch).',
    at: { path: ['qb', 'flight', 'air'], value: (x) => x },
    write: (v) => ({ qb: { flight: { air: v } } }) as DeepPartial<GameConfig> },
  { id: 'spiral', group: 'Flight', label: 'Spiral', unit: '×', standard: 1, planned: [0.3, 2], floor: 0.05, step: 0.05,
    help: 'How tight the spin is: a tight spiral holds its line and cuts the wind; a wobbler sprays and gets blown about.',
    at: { path: ['qb', 'flight', 'spiral'], value: (x) => x },
    write: (v) => ({ qb: { flight: { spiral: v } } }) as DeepPartial<GameConfig> },
  { id: 'fieldLength', at: { path: ['sport','field','lengthYds'], value: (x) => x }, group: 'Field', label: 'Field length', unit: 'yds', standard: F.lengthYds, planned: [60, 160], floor: 30, step: 5, help: 'Goal line to goal line. Drive starts, kickoffs and touchbacks move with it.', write: (v) => {
    const k = v / F.lengthYds, spot = (y: number): number => Math.max(5, Math.min(v - 5, Math.round(y * k)));
    return { sport: { field: { lengthYds: v }, series: { startYardsToGoal: spot(SER.startYardsToGoal), kickoffYardsToGoal: spot(SER.kickoffYardsToGoal), touchbackYardsToGoal: spot(SER.touchbackYardsToGoal) } }, specialTeams: { kickoff: { touchbackYardsToGoal: spot(G.specialTeams.kickoff.touchbackYardsToGoal) } } };
  } },
  { id: 'fieldWidth', at: { path: ['sport','field','widthYds'], value: (x) => x }, group: 'Field', label: 'Field width', unit: 'yds', standard: F.widthYds, planned: [35, 80], floor: 20, step: 1, help: 'Sideline to sideline.', write: (v) => ({ sport: { field: { widthYds: v } } }) },
  { id: 'endZone', at: { path: ['sport','field','endZoneYds'], value: (x) => x }, group: 'Field', label: 'End zone depth', unit: 'yds', standard: F.endZoneYds, planned: [5, 20], floor: 1, step: 1, help: 'How deep each end zone is.', write: (v) => ({ sport: { field: { endZoneYds: v } } }) },
  { id: 'windSpeed', at: { path: ['qb','wind','speedYdsPerS'], value: (x) => x }, group: 'Wind', label: 'Wind', unit: 'yd/s', standard: 0, planned: [0, 15], floor: 0, step: 0.5, help: 'Pushes every pass while it’s in the air. 15 is a gale.', write: (v) => ({ qb: { wind: { speedYdsPerS: v, towardDeg: 90, gustShare: 0, pushShare: 0.5 } } }) },
  { id: 'windToward', at: { path: ['qb','wind','towardDeg'], value: (x) => x }, group: 'Wind', label: 'Wind blows toward', unit: '°', standard: 90, planned: [0, 360], floor: 0, ceiling: 360, step: 15, help: '0 = downfield with the offense, 90 = across to its right, 180 = into its face.', write: (v) => ({ qb: { wind: { towardDeg: v } } }) },
  { id: 'windGusts', at: { path: ['qb','wind','gustShare'], value: (x) => x }, group: 'Wind', label: 'Gusts', unit: '±', standard: 0, planned: [0, 1], floor: 0, step: 0.05, help: 'How much each throw’s push varies (seeded per throw).', write: (v) => ({ qb: { wind: { gustShare: v } } }) },
];

export const physicsSpec = (id: PhysicsId): PhysicsSpec => PHYSICS.find((p) => p.id === id)!;

/** The widest a dial may go: its planned range widened 3× around today's value, held to where it means something. */
export function physicsLimits(id: PhysicsId): [number, number] {
  const p = physicsSpec(id);
  const [lo, hi] = widened(p.standard, p.planned[0], p.planned[1], SANDBOX_LIMITS.factor, p.floor, p.ceiling);
  return [Math.round(lo * 100) / 100, Math.round(hi * 100) / 100];
}

export type PhysicsValues = Partial<Record<PhysicsId, number>>;

/** Values a person set, without any at the standard and held inside the limits. */
export function trimPhysics(v: PhysicsValues): PhysicsValues {
  const out: PhysicsValues = {};
  for (const p of PHYSICS) {
    const x = v[p.id];
    if (typeof x !== 'number' || !Number.isFinite(x)) continue;
    const [lo, hi] = physicsLimits(p.id);
    const c = Math.min(hi, Math.max(lo, x));
    if (c !== p.standard) out[p.id] = c;
  }
  // Direction and gusts mean nothing without wind.
  if (!out.windSpeed) { delete out.windToward; delete out.windGusts; }
  return out;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
function merge(a: Obj, b: Obj): Obj {
  const out: Obj = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = isObj(v) && isObj(out[k]) ? merge(out[k] as Obj, v) : v;
  return out;
}

/** The engine settings for a set of dials (`{}` when every dial is at its standard). */
export function physicsLayer(values: PhysicsValues): DeepPartial<GameConfig> {
  const v = trimPhysics(values);
  let out: Obj = {};
  for (const p of PHYSICS) if (v[p.id] !== undefined) out = merge(out, p.write(v[p.id]!) as Obj);
  return out as DeepPartial<GameConfig>;
}

const get = (o: unknown, path: readonly string[]): unknown => path.reduce<unknown>((x, k) => (isObj(x) ? x[k] : undefined), o);

/** The dials as a league's rules have them (dials at the standard left out). */
export function physicsOfRules(rules: DeepPartial<GameConfig>): PhysicsValues {
  const out: PhysicsValues = {};
  for (const p of PHYSICS) {
    const x = get(rules, p.at.path);
    if (typeof x === 'number' && Number.isFinite(x)) { const v = Math.round(p.at.value(x) * 100) / 100; if (v !== p.standard) out[p.id] = v; }
  }
  if (!out.windSpeed) { delete out.windToward; delete out.windGusts; }
  return out;
}

/** A dial's value in words. */
export const physicsWords = (p: PhysicsSpec, v: number): string => (p.unit === '×' ? `${Math.round(v * 100) / 100}×` : `${Math.round(v * 100) / 100}${p.unit ? ` ${p.unit}` : ''}`);
