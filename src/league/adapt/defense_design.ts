/**
 * The defense designer's model (Q9 part 3, #241 A5 PR 4): a defense as a coach draws it (`DefenseDesign`), its codec,
 * the legality check, and what it compiles to (`defenseProgramOf`, `defenseDesignLayer`: the engine's
 * `formation.defenseSpots` and `defense.duties` / `defense.areas`, #301). It mirrors the offense's `PlayDesign`
 * (./design.ts) and stays sport-neutral: a design is eleven seats, each with a spot and a job (the engine's own `Duty`:
 * guard, cover, watch, pressure), so another sport's defense is the same shape with its own seats and areas.
 *
 * J (2026-12-13): defenders can be placed anywhere and given any job the league's rules allow. So `defenseViolationsOf`
 * holds a design to the league's own formation rules where they speak of a defense (`DEFENSE_RULES`: the number of men
 * and offside, run through the same machinery as the offense's) and to the engine's limits (the field, the engine's own
 * `dutiesOf`, each in plain words). It invents no rule of its own. Nothing is judged on whether it's any good.
 *
 * Seat `i` is the engine's defender `d<i>` (the package's id order: linemen, linebackers, corners, safeties). Spots are
 * `formation.defenseSpots`' frame: x yards toward the offense's right, y yards past the line (0 = on it); a seat with no
 * spot (`at: null`) keeps the package's. Pure, no DOM.
 */
import {
  DEFAULT_GAME_CONFIG,
  COVERAGE_TYPES,
  coverageDefenders,
  createPlay,
  dutiesOf,
  resolveConfig,
  type CoverageType,
  type DeepPartial,
  type DefenseArea,
  type Duty,
  type GameConfig,
  type LayeredConfig,
} from '../../../engine/src';
import { roomOf } from './field';
import { HOUSE_FORMATION_RULES, LEGALITY_GEOMETRY, activeRules, houseOn, type RuleCtx } from './legality/rules';
import type { FormationView, Pt, Violation } from './legality/types';

export const DEFENSE_DESIGN_VERSION = 1;

/** A seat's job: the engine's `Duty` (`guard` one named man, `cover` an area, `watch` a man or the passer, `pressure` the passer). */
export type DefenseDuty = Duty;

/** The duty kinds a design may carry (the engine's). */
export const DEFENSE_DUTY_KINDS: readonly DefenseDuty['kind'][] = ['guard', 'cover', 'watch', 'pressure'];

export interface DefenseMan {
  /** Where he lines up (x across, y past the line); `null`: the package's own spot for this seat. */
  at: Pt | null;
  /** His job; `null`: the call's own job for him. */
  duty: DefenseDuty | null;
}

/** The call a whole defense is: one of the engine's coverages and its blitzers. */
export interface DefenseDesignCall { coverage: CoverageType; blitzers: number }

export interface DefenseDesign {
  /** The schema version (`DEFENSE_DESIGN_VERSION`). */
  v: typeof DEFENSE_DESIGN_VERSION;
  /** `def.<n>`: unique in the franchise, never reused. */
  id: string;
  name: string;
  /** How many times the coach has revised it (0 = as first saved): a shared design that changes gets a new revision. */
  rev: number;
  /** The package to line up in (an id in `formation.defensePackages`); absent: the call's own package. */
  packageId?: string;
  /**
   * The coverage it is played with and how many linebackers the call itself sends (a man with a `pressure` job comes on
   * top of them). With this a design is a whole defense: front, rush and coverage. Absent: whatever was called.
   */
  call?: DefenseDesignCall;
  /** The eleven seats, by the engine's defender order (`d0`…`d10`). */
  men: DefenseMan[];
  /** Areas this design adds to the engine's `defense.areas` for its `cover` duties (a same-named one replaces the engine's). */
  areas?: Record<string, DefenseArea>;
}

export interface DefenseDesignLimits {
  /** Seats in a defense whose package the game doesn't know (a known one has its own count: `defenseSeats`). */
  seats: number;
  /** Most yards past the line a defender may line up. */
  maxDepthYds: number;
  /** Defenders closer than this (yards, centre to centre) stand on each other. */
  minGapYds: number;
  /** Longest design name, in characters. */
  maxName: number;
  /** Most areas a design may add. */
  maxAreas: number;
  /** Most linebackers a design's own call may send. */
  maxBlitzers: number;
}

export const DEFENSE_DESIGN_LIMITS: DefenseDesignLimits = { seats: 11, maxDepthYds: 30, minGapYds: 1, maxName: 40, maxAreas: 12, maxBlitzers: 3 };

/** The league's formation rules that speak of a defense (`legality/rules.ts` ids): how many men, and nobody past the ball. */
export const DEFENSE_RULES: readonly string[] = ['maxMen', 'offside'];

/** The engine-level reasons, in plain words (`engine.*` rules). `{n}` is a seat or number, `{x}` a name. */
export const DEFENSE_TEXT = {
  seats: 'A defense has {n} players; this one has {x}.',
  package: 'The package "{x}" isn\'t one the game knows.',
  depth: '{x} is more than {n} yards past the line.',
  field: '{x} is off the field: keep him within {n} yards of the ball.',
  spacing: '{x} and {n} are standing on each other.',
  call: 'Its coverage isn\'t one this game knows, or it sends more than {n} linebackers.',
  dropped: '{x}\'s job is one the game can\'t play: the area or the player it names isn\'t there.',
  kind: '{x}\'s job isn\'t one the game knows.',
  name: 'The name is longer than {n} characters.',
} as const;
const say = (t: string, n: string | number, x: string | number): string => t.replace('{n}', String(n)).replace('{x}', String(x));

const r1 = (v: number): number => Math.round(v * 10) / 10 + 0;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** How many men this game puts on defense: the package's own count, or with none named the count every package shares (`seats` when they differ). */
export function defenseSeats(base: GameConfig, packageId: string | undefined, seats: number = DEFENSE_DESIGN_LIMITS.seats): number {
  const men = base.formation.defensePackages.filter((p) => packageId === undefined || p.id === packageId).map((p) => p.counts.DL + p.counts.LB + p.counts.CB + p.counts.S);
  return men.length && men.every((n) => n === men[0]) ? men[0]! : seats;
}

/** A seat's name in messages ("defender 3"; seats are 1-based to the coach). */
export const seatLabel = (i: number): string => `defender ${i + 1}`;
/** The engine's id for seat `i`. */
export const seatId = (i: number): string => `d${i}`;

/** A blank design: the call's own package and jobs everywhere (it changes nothing until a seat is given a spot or a job). */
export function newDefenseDesign(id: string, name = '', lim: DefenseDesignLimits = DEFENSE_DESIGN_LIMITS): DefenseDesign {
  return { v: DEFENSE_DESIGN_VERSION, id, name, rev: 0, men: Array.from({ length: lim.seats }, () => ({ at: null, duty: null })) };
}

// --- Codec ----------------------------------------------------------------------------------------------------------

export interface ReadDefense {
  /** The design as far as it could be read; null when it can't be a design at all (not an object, no id, a newer version). */
  design: DefenseDesign | null;
  /** What was wrong, in plain words (empty: read exactly). A seat's bad job or spot is dropped from the design and listed here. */
  problems: string[];
}

function readDuty(raw: unknown, seat: number, bad: string[]): DefenseDuty | null {
  if (raw === null || raw === undefined) return null;
  const at = seatLabel(seat);
  if (!isObj(raw) || typeof raw['kind'] !== 'string') { bad.push(`${at}: a job that isn't one.`); return null; }
  const kind = raw['kind'];
  if (kind === 'guard') return typeof raw['targetId'] === 'string' ? { kind, targetId: raw['targetId'] } : (bad.push(`${at}: a guard job with nobody to guard.`), null);
  if (kind === 'cover') return typeof raw['area'] === 'string' ? { kind, area: raw['area'] } : (bad.push(`${at}: a cover job with no area.`), null);
  if (kind === 'watch') {
    if (raw['targetId'] === undefined) return { kind };
    return typeof raw['targetId'] === 'string' ? { kind, targetId: raw['targetId'] } : (bad.push(`${at}: a watch job that names no one valid.`), null);
  }
  if (kind === 'pressure') return { kind };
  bad.push(`${at}: the job "${kind}" isn't one this game knows.`);
  return null;
}

/** Read a design from parsed JSON (a save, a shared file): never throws; what can't be read is dropped and listed in `problems`. */
export function readDefenseDesign(raw: unknown): ReadDefense {
  const problems: string[] = [];
  if (!isObj(raw)) return { design: null, problems: ['Not a defense design.'] };
  if (typeof raw['id'] !== 'string' || !raw['id']) return { design: null, problems: ['A defense design needs an id.'] };
  if (raw['v'] !== DEFENSE_DESIGN_VERSION) return { design: null, problems: [`A defense design of version ${String(raw['v'])}: this game reads version ${DEFENSE_DESIGN_VERSION}.`] };
  if (!Array.isArray(raw['men'])) return { design: null, problems: ['A defense design needs its men.'] };
  const men = (raw['men'] as unknown[]).map((m, i): DefenseMan => {
    const o = isObj(m) ? m : {};
    const at = o['at'];
    let spot: Pt | null = null;
    if (isObj(at) && num(at['x']) && num(at['y'])) spot = { x: at['x'], y: at['y'] };
    else if (at !== null && at !== undefined) problems.push(`${seatLabel(i)}: a spot that isn't a place on the field.`);
    return { at: spot, duty: readDuty(o['duty'], i, problems) };
  });
  const d: DefenseDesign = { v: DEFENSE_DESIGN_VERSION, id: raw['id'], name: typeof raw['name'] === 'string' ? raw['name'] : '', rev: num(raw['rev']) && raw['rev'] >= 0 ? Math.floor(raw['rev']) : 0, men };
  if (typeof raw['packageId'] === 'string') d.packageId = raw['packageId'];
  if (raw['call'] !== undefined) {
    const c = raw['call'];
    if (isObj(c) && (COVERAGE_TYPES as readonly unknown[]).includes(c['coverage']) && num(c['blitzers']) && Number.isInteger(c['blitzers']) && c['blitzers'] >= 0 && c['blitzers'] <= DEFENSE_DESIGN_LIMITS.maxBlitzers) d.call = { coverage: c['coverage'] as CoverageType, blitzers: c['blitzers'] };
    else problems.push(say(DEFENSE_TEXT.call, DEFENSE_DESIGN_LIMITS.maxBlitzers, ''));
  }
  if (isObj(raw['areas'])) {
    const areas: Record<string, DefenseArea> = {};
    for (const [k, a] of Object.entries(raw['areas'])) {
      if (isObj(a) && num(a['x']) && num(a['y']) && typeof a['deep'] === 'boolean') areas[k] = { x: a['x'], y: a['y'], deep: a['deep'] };
      else problems.push(`The area "${k}" isn't one: it needs x, y and deep.`);
    }
    if (Object.keys(areas).length) d.areas = areas;
  }
  return { design: d, problems };
}

/** The design as JSON text (a save, a shared file). */
export const encodeDefenseDesign = (d: DefenseDesign): string => JSON.stringify(d);

/** A design from JSON text: never throws (bad text is `design: null` with the reason). */
export function decodeDefenseDesign(text: string): ReadDefense {
  try { return readDefenseDesign(JSON.parse(text) as unknown); } catch { return { design: null, problems: ['Not a defense design (the text isn\'t JSON).'] }; }
}

// --- The engine's inputs ----------------------------------------------------------------------------------------------

/** What a design compiles to: the engine's `formation.defenseSpots`, `defense.duties` and `defense.areas`, as #301 reads them. */
export interface DefenseProgram {
  id: string;
  rev: number;
  /** The package to line up in; absent: the call's. */
  packageId?: string;
  /** The coverage and blitzers it is played with; absent: the call's. */
  call?: DefenseDesignCall;
  /** Each seat's spot (`formation.defenseSpots`; null: the package's). Empty when no seat has one. */
  spots: ({ x: number; y: number } | null)[];
  /** Jobs by defender id (`defense.duties`). */
  duties: Record<string, DefenseDuty>;
  /** Areas the design adds (`defense.areas`). */
  areas: Record<string, DefenseArea>;
}

/** The design as the engine reads it. A design that names nothing (no spot, job, package or area) is an empty program. */
export function defenseProgramOf(d: DefenseDesign): DefenseProgram {
  const spots = d.men.map((m) => (m.at ? { x: r1(m.at.x), y: r1(m.at.y) } : null));
  const duties: Record<string, DefenseDuty> = {};
  d.men.forEach((m, i) => { if (m.duty) duties[seatId(i)] = { ...m.duty }; });
  const areas: Record<string, DefenseArea> = {};
  for (const [k, a] of Object.entries(d.areas ?? {})) areas[k] = { ...a };
  return { id: d.id, rev: d.rev, ...(d.packageId !== undefined ? { packageId: d.packageId } : {}), ...(d.call ? { call: { ...d.call } } : {}), spots: spots.some((s) => s) ? spots : [], duties, areas };
}

/**
 * The config layer a defense design is on its snap: `formation.defenseSpots`, `formation.defensePackageId`,
 * `defense.duties` and `defense.areas` (and `defense.coverage` and `defense.rush.blitzers` for a design with its own `call`), only the parts it names; `null` when it names nothing (so no layer, and
 * nothing is logged). Plain JSON (spots are finite), so it goes in the play log's layer text and replays.
 */
export function defenseDesignLayer(p: DefenseProgram): DeepPartial<LayeredConfig> | null {
  const formation: Record<string, unknown> = {};
  if (p.spots.length) formation['defenseSpots'] = p.spots.map((s) => (s ? { x: s.x, y: s.y } : null));
  if (p.packageId !== undefined) formation['defensePackageId'] = p.packageId;
  const defense: Record<string, unknown> = {};
  if (p.call) { defense['coverage'] = p.call.coverage; defense['rush'] = { blitzers: p.call.blitzers }; }
  if (Object.keys(p.duties).length) defense['duties'] = Object.fromEntries(Object.entries(p.duties).map(([k, v]) => [k, { ...v }]));
  if (Object.keys(p.areas).length) defense['areas'] = Object.fromEntries(Object.entries(p.areas).map(([k, v]) => [k, { ...v }]));
  const out: Record<string, unknown> = {};
  if (Object.keys(formation).length) out['formation'] = formation;
  if (Object.keys(defense).length) out['defense'] = defense;
  return Object.keys(out).length ? (out as DeepPartial<LayeredConfig>) : null;
}

// --- Legality -------------------------------------------------------------------------------------------------------

/**
 * The defense as the league's formation rules read it: each seat a man at his spot, mirrored so that "past the ball"
 * (toward the offense) is `y > 0` as it is for the offense's `offside` rule. A seat with no spot keeps the package's,
 * which is always legal: it is put a yard off the ball.
 */
export function defenseView(d: DefenseDesign): FormationView {
  return {
    kind: 'pass',
    men: d.men.map((m, i) => ({
      key: seatId(i), label: seatLabel(i), role: 'OL' as const, number: 0, reported: false, catches: false,
      at: m.at ? { x: m.at.x, y: -m.at.y } : { x: 0, y: -1 },
    })),
  };
}

/** The league's rules that speak of a defense (`DEFENSE_RULES`), run on a defense's view. Each is the league's own check, so a commissioner's change to one changes it for both sides. */
export function checkDefenseRules(v: FormationView, cfg: GameConfig['formationRules'] = DEFAULT_GAME_CONFIG.formationRules): Violation[] {
  const house = Object.fromEntries(HOUSE_FORMATION_RULES.map((h) => [h.id, houseOn(cfg, h.id)]));
  const out: Violation[] = [];
  for (const a of activeRules(cfg)) {
    if (!DEFENSE_RULES.includes(a.id) || !a.rule.check) continue;
    const ctx: RuleCtx = { value: a.value, house, geo: LEGALITY_GEOMETRY };
    for (const x of a.rule.check(v, ctx)) out.push({ rule: a.id, ...x });
  }
  return out;
}

/** Fresh snap the engine's own checks run on: the default offense, the ball in the middle. */
const FRESH = { seed: 1, down: 1, distance: 10, yardsToGoal: 60 } as const;

/**
 * Everything that makes a defense design illegal: the league's rules that speak of a defense (`base.formationRules`,
 * `DEFENSE_RULES`) and the engine's own limits (`engine: true`), each in plain words with the seats it is about. The
 * engine's own check decides which jobs it can play: the design's layer goes on a fresh snap and `dutiesOf` says which
 * it keeps. Empty: it's legal and it can be used.
 */
export function defenseViolationsOf(d: DefenseDesign, base: GameConfig = DEFAULT_GAME_CONFIG, lim: DefenseDesignLimits = DEFENSE_DESIGN_LIMITS): Violation[] {
  const out: Violation[] = [];
  const eng = (rule: string, text: string, players: string[] = []): void => { out.push({ rule, text, players, engine: true }); };
  const seats = defenseSeats(base, d.packageId, lim.seats);
  if (d.men.length !== seats) return [{ rule: 'engine.seats', text: say(DEFENSE_TEXT.seats, seats, d.men.length), players: [], engine: true }];
  if (d.name.length > lim.maxName) eng('engine.name', say(DEFENSE_TEXT.name, lim.maxName, ''));
  if (d.packageId !== undefined && !base.formation.defensePackages.some((p) => p.id === d.packageId)) eng('engine.package', say(DEFENSE_TEXT.package, d.packageId, d.packageId));
  if (d.call && !((COVERAGE_TYPES as readonly unknown[]).includes(d.call.coverage) && Number.isInteger(d.call.blitzers) && d.call.blitzers >= 0 && d.call.blitzers <= lim.maxBlitzers)) eng('engine.call', say(DEFENSE_TEXT.call, lim.maxBlitzers, ''));
  const room = roomOf(base);
  d.men.forEach((m, i) => {
    if (!m.at) return;
    if (Math.abs(m.at.x) > room + 0.05) eng('engine.field', say(DEFENSE_TEXT.field, Math.floor(room), seatLabel(i)), [seatId(i)]);
    if (m.at.y > lim.maxDepthYds) eng('engine.depth', say(DEFENSE_TEXT.depth, lim.maxDepthYds, seatLabel(i)), [seatId(i)]);
  });
  const placed = d.men.map((m, i) => ({ i, at: m.at })).filter((s): s is { i: number; at: Pt } => s.at !== null);
  for (let a = 0; a < placed.length; a++) {
    for (let b = a + 1; b < placed.length; b++) {
      const p = placed[a]!, q = placed[b]!;
      if ((p.at.x - q.at.x) ** 2 + (p.at.y - q.at.y) ** 2 < lim.minGapYds ** 2) eng('engine.spacing', say(DEFENSE_TEXT.spacing, seatLabel(q.i), seatLabel(p.i)), [seatId(p.i), seatId(q.i)]);
    }
  }
  // The jobs: the engine's own `dutiesOf` on a fresh snap with the design's layer says which it would play.
  const jobs = d.men.map((m, i) => ({ m, i })).filter(({ m }) => m.duty && m.duty.kind !== 'pressure');
  if (jobs.length) {
    const layer = defenseDesignLayer(defenseProgramOf(d));
    const cfg = resolveConfig(base, ...(layer ? [layer] : []));
    if (!d.packageId || cfg.formation.defensePackages.some((p) => p.id === d.packageId)) {
      const play = createPlay(cfg, FRESH);
      const coverage = coverageDefenders(play, cfg), kept = dutiesOf(play.disks, coverage, cfg);
      for (const { m, i } of jobs) {
        const kind = m.duty!.kind;
        if (!DEFENSE_DUTY_KINDS.includes(kind)) eng('engine.duty', say(DEFENSE_TEXT.kind, '', seatLabel(i)), [seatId(i)]);
        else if (!kept.has(seatId(i))) eng('engine.duty', say(DEFENSE_TEXT.dropped, '', seatLabel(i)), [seatId(i)]);
      }
    }
  }
  const rules = checkDefenseRules(defenseView(d), base.formationRules);
  const seen = new Set<string>();
  return [...rules, ...out].filter((v) => (seen.has(v.text) ? false : (seen.add(v.text), true)));
}

/** Everything that makes a design illegal, in plain words (empty: it's legal). */
export const defenseLegalityOf = (d: DefenseDesign, base: GameConfig = DEFAULT_GAME_CONFIG): string[] => defenseViolationsOf(d, base).map((v) => v.text);

export const isDefenseLegal = (d: DefenseDesign, base?: GameConfig): boolean => defenseLegalityOf(d, base).length === 0;
