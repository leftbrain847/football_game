/**
 * Every ingredient of a play the staffs evaluate (J, 2026-12-26: "EVERY attribute about a player/ play/ formation
 * should always be getting evaluated"; "If x truly drives y and y truly drives a meaningful change to epa … then x
 * should be found and … have plays designed around it"). The player side is `usage/attributes.ts`; this is the same
 * shape for a play.
 *
 * A staff's film says what each WHOLE play earns. This says what each PART earns across the plays that carry it: the
 * men on the field, the QB's depth, a drawn alignment, motion, each slot's route and how deep it goes, the QB's
 * action, a fake, the first read, a run's scheme, side and carrier, a new play's design. So when a rule or a body
 * makes one part pay, the league can find the part, not only the plays that happen to hold it.
 *
 * One list, by construction: the tables below are typed by the types they describe (`PlayProgram` and every gene it
 * holds), so a field added to any of them fails the typecheck here until it is an evaluated ingredient (with the
 * function that reads it off a program) or has a written reason it is not one. `ingredientsOf` runs every evaluated
 * field's reader; nothing is hand-picked. `test/league/ingredients.test.ts` checks the same against real programs.
 *
 * Evidence is the usage film's rule (`binMean`, usage/learn.ts), with a play where that has a man. From the film: a
 * program's residual is what it earned a snap past what its kind (run or pass) earned in the same situations that
 * season. From practice: every idea a staff tried, kept or not, against the other ideas of its kind. An ingredient's
 * line is its plays' snaps, residual, effective number and spread; its worth is their mean past the average play of
 * the kind, shrunk by how many plays stand behind it and worth nothing within `minZ` of its own standard errors of
 * zero. A thousand snaps of one play are one piece of evidence about its ingredients, not a thousand.
 *
 * League-wide, not per staff: the film is public already (every staff's beliefs are read from the league's tape),
 * and one staff's twenty plays and four ideas a year are far too few plays to say anything. What differs by staff is
 * how hard it leans (`Style.trust`, `Style.explore`, through the one chooser).
 *
 * Pure. Nothing here says what works: every number is counted from real snaps.
 */
import { RECEIVER_SLOTS, type Waypoint } from '../../../engine/src';
import { binMean, type BinRule, type HeightLine } from '../usage/learn';
import { conceptTypeOf } from './concept';
import { DEFAULT_FAMILY_CONFIG, depthBand, primaryRoute, routeType, type FamilyConfig } from './family';
import { conceptEntry, designSlots, type ConceptGene, type FormationGene, type PassGene, type PlayProgram, type RouteGene, type RunDesign, type RunGene, type Spot } from './program';

export interface IngredientConfig {
  /** The one switch. Off: no evidence is kept and every idea is drawn exactly as before. */
  enabled: boolean;
  /**
   * How far an ingredient's film is believed (`binMean`), counted in programs, not snaps: shrunk by
   * n / (n + `priorPlayers`), nothing under `minPlayers` programs, nothing within `minZ` standard errors of zero.
   */
  rule: BinRule;
  /**
   * Invention's lean: an idea is the staff's pick among this many drawn the usual way (`leanedIdea`, mutate.ts),
   * through the one chooser. 1 = no lean.
   */
  candidates: number;
  /** A program's faded film under this many snaps is forgotten. */
  forgetSnaps: number;
  /**
   * A program counts by its snaps up to this many (`ingredientLines`): past that, more snaps of the same play say no
   * more about its ingredients, only about that play. Without it the standard book's plays (thousands of snaps each)
   * would drown every invented play that carries the same ingredient, and five such plays would count as about one.
   */
  capSnaps: number;
  /**
   * Practice counts too: every idea the league takes to practice in an offseason, kept or not, is a play measured
   * against the other ideas of its kind (`unitLines`), and its ingredients are credited the same way. Off: the film alone.
   */
  practice: boolean;
  /** A drawn formation: three receivers within this many yards of each other are a bunch. */
  bunchYds: number;
  /** A drawn formation: a man this far behind the line or deeper is in the backfield. */
  backfieldYds: number;
  /** A drawn run: a hole this far from the ball or wider is outside. */
  holeWideYds: number;
  /** How a route's shape and depth are read (the families' own reading). */
  family: FamilyConfig;
}

/**
 * Ships off (the switch-on is `enabled` here and nothing else; it moves the `long` fingerprint, so it is its own
 * re-pin PR). The rule's numbers are counted in plays: `priorPlayers` 12 and `minPlayers` 6, `minZ` 2 as everywhere.
 * They are smaller than the usage film's 30 and 12 because a league holds far fewer distinct plays than a position
 * holds men (15 to 60 programs in a league of 8 to 16 staffs; with 30 and 12 the film alone believed nothing in eight
 * seasons), and they were kept because a phantom ingredient stays under the bar's own 5% with them (measured:
 * docs/decisions/every_ingredient_evaluated.md). `capSnaps` 100 is a guess at where a play's own film stops being
 * the doubt (a snap's EPA spreads about 1.3, plays differ by about 0.15 a snap: 1.3² / 0.15² is about 75 snaps).
 */
export const DEFAULT_INGREDIENT_CONFIG: IngredientConfig = {
  enabled: false,
  rule: { priorPlayers: 12, minPlayers: 6, minZ: 2 },
  candidates: 4,
  forgetSnaps: 3,
  capSnaps: 100,
  practice: true,
  bunchYds: 3, backfieldYds: 3, holeWideYds: 5,
  family: DEFAULT_FAMILY_CONFIG,
};

/** What the ingredient film does with a field: evaluated (how, and the reader that turns it into ingredients), or the reason it is not one. */
export type FieldUse<T = never> =
  | { evaluated: true; how: string; read?: (p: PlayProgram, cfg: IngredientConfig, part: T) => string[] }
  | { evaluated: false; why: string };
type Fields<T, Part = T> = Record<keyof Required<T>, FieldUse<Part>>;

const count = <T>(xs: readonly T[], x: T): number => xs.filter((y) => y === x).length;

/** A drawn formation's alignment, from its spots: three to a side, a bunch, an empty backfield. */
function alignment(f: FormationGene, cfg: IngredientConfig): string[] {
  const spots = f.spots;
  if (!spots) return [];
  const out = ['set=drawn'];
  const wide = spots.filter((s) => s.y < cfg.backfieldYds);
  if (wide.filter((s) => s.x < 0).length >= 3 || wide.filter((s) => s.x > 0).length >= 3) out.push('trips');
  const near = (a: Spot, b: Spot): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= cfg.bunchYds;
  if (spots.some((a, i) => spots.some((b, j) => j > i && near(a, b) && spots.some((c, k) => k > j && near(a, c) && near(b, c))))) out.push('bunch');
  if (wide.length === spots.length) out.push('empty');
  return out;
}

/** `FormationGene`: who is on the field and where. */
export const FORMATION_FIELDS: Fields<FormationGene> = {
  receivers: { evaluated: true, how: 'the personnel: backs and tight ends among the five (`pers=<backs><tight ends>`)', read: (_p, _c, f) => [`pers=${count(f.receivers, 'RB')}${count(f.receivers, 'TE')}`] },
  qbDepthYds: { evaluated: true, how: 'the QB\'s depth in yards (`qbDepth=`)', read: (_p, _c, f) => [`qbDepth=${Math.round(f.qbDepthYds)}`] },
  spots: { evaluated: true, how: 'a drawn alignment: `set=drawn`, and from the spots `trips` (three to a side), `bunch` (three within `bunchYds`), `empty` (nobody in the backfield)', read: (_p, cfg, f) => alignment(f, cfg) },
  qbSpot: { evaluated: true, how: 'the QB off the ball\'s line (`qbSpot=drawn`: a direct snap\'s look)', read: (_p, _c, f) => (f.qbSpot ? ['qbSpot=drawn'] : []) },
  unbalanced: { evaluated: true, how: 'an unbalanced line (`unbalanced`; which side is the mirror, a call\'s flip)', read: (_p, _c, f) => (f.unbalanced ? ['unbalanced'] : []) },
  line: { evaluated: true, how: 'a drawn line (`line=drawn`)', read: (_p, _c, f) => (f.line ? ['line=drawn'] : []) },
  motions: { evaluated: true, how: 'pre-snap motion: `motion`, and each kind (`motion=jet` …)', read: (_p, _c, f) => { const m = [...new Set((f.motions ?? []).filter((x): x is string => !!x))].sort(); return m.length ? ['motion', ...m.map((x) => `motion=${x}`)] : []; } },
  jerseys: { evaluated: false, why: 'the numbers on the shirts and who reported: the formation rules read them, no snap does (a lineman who goes out is `linePlayer`)' },
};

/** `RouteGene`: read as a route's type and depth where a pass names it (`PASS_FIELDS.routes`). */
export const ROUTE_FIELDS: Fields<RouteGene> = {
  waypoints: { evaluated: true, how: 'the route\'s type (`routeType`: go, slant, cross …) and how deep it goes (`depthBand`), by slot' },
  end: { evaluated: true, how: 'part of the route\'s type (a route that settles is a curl)' },
  mirror: { evaluated: false, why: 'how the waypoints are written (as drawn, or toward his sideline), not a choice of its own; known limit: a drawn route on the left reads inside as outside' },
};

/** `Waypoint` (the engine's): the geometry a route's type and depth are read from. */
export const WAYPOINT_FIELDS: Fields<Waypoint> = {
  dx: { evaluated: true, how: 'the route\'s type (which way it breaks)' },
  dy: { evaluated: true, how: 'the route\'s type and its depth' },
  speed: { evaluated: false, why: 'a leg\'s pace: the standard routes\' own, and mastery scales every leg alike; no edit changes one' },
  breakAtMs: { evaluated: false, why: 'a timed break: no program sets one (the engine\'s motions and slides do)' },
};

/** `Spot`: read as the alignment (`FORMATION_FIELDS.spots`). */
export const SPOT_FIELDS: Fields<Spot> = {
  x: { evaluated: true, how: 'the alignment: which side, how near the others' },
  y: { evaluated: true, how: 'the alignment: on the line or in the backfield' },
};

const routeTags = (slot: string, r: RouteGene, cfg: IngredientConfig): string[] => (r.waypoints.length ? [`route.${slot}=${routeType(r, cfg.family)}`, `depth.${slot}=${depthBand(r, cfg.family)}`] : [`route.${slot}=none`]);

/** `PassGene`: the routes, the QB's action, the fake, the reads. */
export const PASS_FIELDS: Fields<PassGene> = {
  routes: {
    evaluated: true, how: 'each slot\'s route type and depth (`route.H=go`, `depth.H=deep`), or that he has none (`route.RB=none`: he stays in)',
    read: (_p, cfg, g) => RECEIVER_SLOTS.flatMap((s) => { const r = g.routes[s]; return r ? routeTags(s, r, cfg) : [`route.${s}=none`]; }),
  },
  qbSlideId: { evaluated: true, how: 'the QB\'s action (`qb=drop`, `qb=bootWeak` …)', read: (_p, _c, g) => [`qb=${g.qbSlideId}`] },
  fakeRunId: { evaluated: true, how: 'play action (`fake`; which run is faked is not told apart)', read: (_p, _c, g) => (g.fakeRunId ? ['fake'] : []) },
  reads: { evaluated: true, how: 'the first read: the primary target\'s slot (`first=Y`)', read: (p) => { const pr = primaryRoute(p); return pr ? [`first=${pr.slot}`] : []; } },
  perPlayer: {
    evaluated: true, how: 'a second man in a slot runs his own route (`route.H.2=…`); the first man\'s is the slot\'s (`routes`)',
    read: (p, cfg, g) => {
      const slots = designSlots(p.formation), seen = new Set<string>(), out: string[] = [];
      (g.perPlayer ?? []).forEach((r, i) => { const s = slots?.[i]; if (!s || !r) return; if (seen.has(s)) out.push(...routeTags(`${s}.2`, r, cfg)); seen.add(s); });
      return out;
    },
  },
  linePlayer: { evaluated: true, how: 'a lineman reports and goes out (`lineOut`)', read: (_p, _c, g) => (g.linePlayer?.some(Boolean) ? ['lineOut'] : []) },
  depth: { evaluated: false, why: 'worked out from the routes (`depthOf`): each route\'s own depth is the ingredient' },
};

/** `RunDesign`: read where a run names it (`RUN_FIELDS.design`). */
export const RUN_DESIGN_FIELDS: Fields<RunDesign> = {
  backPath: { evaluated: true, how: 'a drawn carrier path (`path=drawn`)' },
  hole: { evaluated: true, how: 'where the drawn run goes: `hole=wide` at `holeWideYds` from the ball or wider, else `hole=tight`' },
};

/** `RunGene`: the scheme, its side, who carries. */
export const RUN_FIELDS: Fields<RunGene> = {
  runId: { evaluated: true, how: 'the run scheme (`scheme=power` …); a new play\'s run is its own (`concept=`), not counted twice', read: (p, _c, g) => (p.concept ? [] : [`scheme=${g.runId}`]) },
  side: { evaluated: true, how: 'strong or weak side (`side=`)', read: (_p, _c, g) => [`side=${g.side}`] },
  design: { evaluated: true, how: 'a drawn carrier path and its hole (`path=drawn`, `hole=wide|tight`)', read: (_p, cfg, g) => (g.design ? ['path=drawn', `hole=${Math.abs(g.design.hole.x) >= cfg.holeWideYds ? 'wide' : 'tight'}`] : []) },
  carrierSpot: { evaluated: true, how: 'who carries when it is not the back (`carrier=WR`)', read: (p, _c, g) => (g.carrierSpot !== undefined ? [`carrier=${p.formation.receivers[g.carrierSpot] ?? 'none'}`] : []) },
};

/** `ConceptGene`: one of the engine's new plays. */
export const CONCEPT_FIELDS: Fields<ConceptGene> = {
  play: {
    evaluated: true, how: 'which new play it is (`concept=jetSweep` …) and which of the engine\'s four designs (`design=option|wide|screen|shot`: a jet sweep, an end-around and a reverse are all a receiver carry)',
    read: (p, _c, g) => { const e = conceptEntry(p), type = e ? conceptTypeOf(e) : null; return [`concept=${g.play}`, ...(type ? [`design=${type}`] : [])]; },
  },
  slot: { evaluated: true, how: 'another man takes a receiver carry (`carrySlot=X`)', read: (_p, _c, g) => (g.slot ? [`carrySlot=${g.slot}`] : []) },
};

/** `PlayProgram` itself. */
export const PROGRAM_FIELDS: Fields<PlayProgram> = {
  kind: { evaluated: true, how: 'every ingredient is kept by kind (`run/…`, `pass/…`), and a program\'s residual is against its own kind' },
  formation: { evaluated: true, how: 'by its fields (`FORMATION_FIELDS`)' },
  pass: { evaluated: true, how: 'by its fields (`PASS_FIELDS`)' },
  run: { evaluated: true, how: 'by its fields (`RUN_FIELDS`)' },
  concept: { evaluated: true, how: 'by its fields (`CONCEPT_FIELDS`)' },
  id: { evaluated: false, why: 'which play it is; its own film is kept under it (the staffs\' beliefs)' },
  name: { evaluated: false, why: 'a name' },
  origin: { evaluated: false, why: 'who drew it (the user), not what it is' },
};

/** Every table, by the type it classifies: what the guard walks. */
export const INGREDIENT_TABLES = {
  PlayProgram: PROGRAM_FIELDS, FormationGene: FORMATION_FIELDS, PassGene: PASS_FIELDS, RunGene: RUN_FIELDS, ConceptGene: CONCEPT_FIELDS,
  RouteGene: ROUTE_FIELDS, RunDesign: RUN_DESIGN_FIELDS, Waypoint: WAYPOINT_FIELDS, Spot: SPOT_FIELDS,
} as const;

function readAll<T>(table: Fields<T>, p: PlayProgram, cfg: IngredientConfig, part: T | undefined): string[] {
  if (!part) return [];
  const out: string[] = [];
  for (const k of Object.keys(table).sort() as (keyof Required<T>)[]) { const u = table[k]; if (u.evaluated && u.read) out.push(...u.read(p, cfg, part)); }
  return out;
}

/**
 * The one list: every ingredient a program carries, each `<kind>/<ingredient>` (a run's `side=weak` and a pass's
 * `pers=12` are told apart from the other kind's). Every evaluated field's reader, in the tables' order; no doubles.
 */
export function ingredientsOf(p: PlayProgram, cfg: IngredientConfig = DEFAULT_INGREDIENT_CONFIG): string[] {
  const tags = [
    ...readAll(FORMATION_FIELDS, p, cfg, p.formation),
    ...(p.kind === 'pass' ? readAll(PASS_FIELDS, p, cfg, p.pass) : readAll(RUN_FIELDS, p, cfg, p.run)),
    ...readAll(CONCEPT_FIELDS, p, cfg, p.concept),
  ];
  return [...new Set(tags)].map((t) => `${p.kind}/${t}`);
}

/** Each program's film against its kind: `[snaps, Σ residual EPA (hundredths)]`, by program id. Faded like every belief. */
export type Residuals = Record<string, [number, number]>;

const r = (x: number, d: number): number => { const f = Math.pow(10, d); return Math.round(x * f) / f || 0; };

/**
 * Fold a season's film into the programs' residuals. A program's residual for the season: its EPA in each situation
 * it was called in, less its snaps there times what its kind (run or pass) earned a snap there across the league, so
 * a play called on third and long is not marked down for the down. Tries (scored in points) are left out. Old
 * residuals fade by `keep`, as the beliefs do; a program the league no longer remembers (`programOf` gives none) is
 * dropped. `sits`: the tape's `<play>@<situation>` lines.
 */
export function foldResiduals(prev: Readonly<Residuals> | undefined, sits: Readonly<Record<string, readonly number[]>>, programOf: (pid: string) => PlayProgram | undefined, keep: number, cfg: IngredientConfig = DEFAULT_INGREDIENT_CONFIG, skipSit = 'try'): Residuals {
  const out: Residuals = {};
  for (const pid of Object.keys(prev ?? {}).sort()) { const b = prev![pid]!; if (programOf(pid) && b[0] * keep >= cfg.forgetSnaps) out[pid] = [b[0] * keep, b[1] * keep]; }
  const lines: { pid: string; key: string; n: number; e: number }[] = [], mean = new Map<string, [number, number]>();
  for (const k of Object.keys(sits).sort()) {
    const at = k.lastIndexOf('@'), pid = k.slice(0, at), sit = k.slice(at + 1), p = at > 0 ? programOf(pid) : undefined, l = sits[k]!;
    if (!p || sit === skipSit || !(l[0]! > 0)) continue;
    const key = `${p.kind}|${sit}`, m = mean.get(key) ?? [0, 0];
    mean.set(key, [m[0] + l[0]!, m[1] + (l[5] ?? 0)]);
    lines.push({ pid, key, n: l[0]!, e: l[5] ?? 0 });
  }
  for (const { pid, key, n, e } of lines) { const m = mean.get(key)!, o = out[pid] ?? [0, 0]; out[pid] = [o[0] + n, o[1] + e - (n * m[1]) / m[0]]; }
  for (const pid of Object.keys(out)) out[pid] = [r(out[pid]![0], 1), r(out[pid]![1], 2)];
  return out;
}

/**
 * Each ingredient's line from the programs' residuals (the usage film's four numbers, `binMean`'s): snaps W, Σ
 * residual E (hundredths), the effective number of programs n = (Σw)² / Σw², and Q = Σ (a program's residual)².
 *
 * A program counts by its snaps up to `capSnaps`, and its residual is taken against the average program of its kind
 * counted the same way (the capped mean of every run, or of every pass): so an ingredient is measured against the
 * plays that lack it, an ingredient every play carries is worth exactly nothing, and plays that are in books because
 * they won practice do not make everything unusual about them look good.
 * `tagsOf`: a program's ingredients (`ingredientsOf`; a test hands in a phantom).
 */
export function ingredientLines(res: Readonly<Residuals>, programOf: (pid: string) => PlayProgram | undefined, tagsOf: (p: PlayProgram) => readonly string[], capSnaps = Infinity): Record<string, HeightLine> {
  const units: PlayUnit[] = [];
  for (const pid of Object.keys(res).sort()) {
    const p = programOf(pid), [w0, e0] = res[pid]!;
    if (!p || !(w0 > 0)) continue;
    const w = Math.min(w0, capSnaps);
    units.push({ p, w, e: (e0 * w) / w0 });
  }
  return unitLines(units, tagsOf);
}

/** One play's evidence: its snaps (the weight it counts by) and what it earned over them (EPA, hundredths). */
export interface PlayUnit { p: PlayProgram; w: number; e: number }

/**
 * Ingredient lines from plays that were measured alike (`ingredientLines`' sums): each play against the average play
 * of its kind among them, by its weight. The film's programs go through it, and so does an offseason's practice: every
 * idea the league took to practice, kept or not, against the other ideas of its kind (the same practice snaps for
 * all). Practice is where the losers are: the film only ever shows the ideas that won.
 */
export function unitLines(units: readonly PlayUnit[], tagsOf: (p: PlayProgram) => readonly string[]): Record<string, HeightLine> {
  const kind: Record<string, [number, number]> = {};
  for (const u of units) { const k = (kind[u.p.kind] ??= [0, 0]); k[0] += u.w; k[1] += u.e; }
  const sums: Record<string, [number, number, number, number]> = {};
  for (const u of units) {
    if (!(u.w > 0)) continue;
    const k = kind[u.p.kind]!, e = u.e - (u.w * k[1]) / k[0];
    for (const t of tagsOf(u.p)) { const s = (sums[t] ??= [0, 0, 0, 0]); s[0] += u.w; s[1] += e; s[2] += u.w * u.w; s[3] += e * e; }
  }
  const out: Record<string, HeightLine> = {};
  for (const t of Object.keys(sums).sort()) { const [w, e, ww, q] = sums[t]!; out[t] = [w, e, ww > 0 ? (w * w) / ww : 0, q]; }
  return out;
}

/** Lines added number by number, `a` faded by `keep` first (old practice fades as old film does); thin lines are forgotten. */
export function addLines(a: Readonly<Record<string, HeightLine>> | undefined, b: Readonly<Record<string, HeightLine>>, keep = 1, forget = 0): Record<string, HeightLine> {
  const out: Record<string, HeightLine> = {};
  for (const t of [...new Set([...Object.keys(a ?? {}), ...Object.keys(b)])].sort()) {
    const x = a?.[t], y = b[t];
    const l = [0, 1, 2, 3].map((i) => r((x?.[i] ?? 0) * keep + (y?.[i] ?? 0), 2)) as HeightLine;
    if (l[0] > forget) out[t] = l;
  }
  return out;
}

/** What the film says each ingredient is worth, EPA a snap (`binMean`); only the ones it believes (the rest are worth nothing). */
export function ingredientWorth(lines: Readonly<Record<string, HeightLine>>, rule: BinRule = DEFAULT_INGREDIENT_CONFIG.rule): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of Object.keys(lines).sort()) { const v = binMean(lines[t]!, rule); if (v) out[t] = r(v, 4); }
  return out;
}

/** A program's worth by its ingredients: the believed ones summed (EPA a snap past an average play of its kind). */
export const worthOf = (tags: readonly string[], worth: Readonly<Record<string, number>>): number => tags.reduce((a, t) => a + (worth[t] ?? 0), 0);
