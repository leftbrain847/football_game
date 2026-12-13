/**
 * The play designer's model: a play as the user draws it (`PlayDesign`), the legality check, and the program it
 * compiles to (`programOf`: a `PlayProgram` with origin `user`, run by the engine and the league like any other).
 *
 * J: "If it's legal it ships and there's no such thing as broken." So `violationsOf` checks only the league's formation
 * rules (`./legality`: the standard rules as the commissioner left them, plus any house rules; docs/play-legality.md)
 * and the engine's own limits (five players besides the QB and the line, in bounds from either hash, one man per spot,
 * the snap goes to the QB unless it's a direct-snap run, a run needs a back to carry it, route length), each in plain
 * words with the players involved. Nothing is judged on whether it's any good: the league finds out.
 *
 * Coordinates are the field from the ball: x yards toward the offense's right, y yards downfield (negative = the
 * backfield; 0 = on the line). Drawn routes and run paths are points on that field, as drawn. Pure, no DOM.
 */
import {
  DEFAULT_GAME_CONFIG,
  DEFAULT_MOTIONS,
  DEFAULT_QB_SLIDES,
  canSetMotion,
  createPlay,
  canReceiveHandoff,
  generateFormation,
  lineXsOf,
  resolveConfig,
  type GameConfig,
  type PathEnd,
  type ReceiverRole,
  type ReceiverSlot,
} from '../../../engine/src';
import { roomOf } from './field';
import { depthOf } from './mutate';
import { ROUTE_LIBRARY, RUN_LIBRARY, designSlots, slotRoutesOf, type PlayProgram, type RouteGene } from './program';
import { checkFormation } from './legality/rules';
import { defaultNumber, lineLabel } from './legality/view';
import { LINE_CHANGE_TEXT, motionVector } from './legality/line_change';
import type { FormationView, LinedUp, Pt, Violation } from './legality/types';

export type { Pt, Violation };

export type DesignRoute = { kind: 'library'; id: string } | { kind: 'drawn'; points: Pt[]; end: PathEnd };

export interface DesignMan {
  role: ReceiverRole;
  /** His spot: y 0 = on the line, ≤ −1 = off it. */
  at: Pt;
  route: DesignRoute | null;
  /** Jersey number (0–99). Absent: his position group's usual one (`manNumber`). */
  number?: number;
  /** Reported a change of eligibility (a man wearing 50–79 or 90–99 who goes out for a pass). */
  reported?: boolean;
  /** His pre-snap motion: an engine motion id (`MOTION_IDS`). Absent: he stays put (every design from before motion). */
  motion?: string;
}

/** The pre-snap motions a designer offers: the engine's motion library (jet, shiftOut, shiftIn, orbit). */
export const MOTION_IDS: readonly string[] = DEFAULT_MOTIONS.entries.map((m) => m.id);

/** A lineman as drawn: anywhere on the field; blocks (the scheme's assignment from where he stands) or reports eligible and runs a route. */
export interface DesignLineman {
  at: Pt;
  /** Jersey number. Absent: the usual one for his place (72, 66, 55, 64, 77 left to right). */
  number?: number;
  /** Reported a change of eligibility (he wears 50–79, so he must to catch a pass). */
  reported?: boolean;
  /** His route (he goes out for a pass); `null`: he blocks. */
  route: DesignRoute | null;
}

/** QB actions the designer offers: the engine's QB slide library, absolute (left is always the offense's left). */
export const QB_ACTIONS = ['drop', 'hold', 'bootLeft', 'bootRight', 'slideLeft', 'slideRight'] as const;
export type QbAction = (typeof QB_ACTIONS)[number];

export interface PlayDesign {
  /** `user.<n>`: unique in the franchise, never reused. */
  id: string;
  name: string;
  kind: 'pass' | 'run';
  /** The five eligibles besides the QB (the line is the engine's five). */
  men: DesignMan[];
  qb: Pt;
  /** The QB's jersey number. Absent: 12. */
  qbNumber?: number;
  unbalanced: -1 | 0 | 1;
  /** The five linemen as drawn, left to right (absent: the engine's line, balanced or unbalanced, everyone blocking). */
  line?: DesignLineman[];
  pass: { action: QbAction; fake: string | null; reads: number[] };
  /** `scheme`: a run from the engine's library (its blocking and timing); `dir`: −1 left, +1 right; `path`: the carrier's, as drawn (null: the scheme's). */
  run: { scheme: string; dir: -1 | 1; carrier: number; path: Pt[] | null };
}

export interface DesignLimits {
  /** Players closer than this (yards, centre to centre) stand on each other. */
  minGapYds: number;
  /** Linemen closer than this to each other stand on each other (they line up shoulder to shoulder, 1.6 apart). */
  lineGapYds: number;
  /** A man in the backfield is at least this far off the line (yards); closer is half on it. */
  offLineYds: number;
  /** The QB is at least this far behind the ball (yards; under centre). */
  qbMinDepthYds: number;
  /** A QB further than this from straight behind the ball (yards) is split out: only a direct snap reaches him. */
  qbOffsetYds: number;
  /** Players stay this far inside the sideline from either hash (yards). */
  sidelineYds: number;
  /** Most points in a drawn route or path. */
  maxPoints: number;
  /** Most yards deep a man may line up (the diagram's limit). */
  maxDepthYds: number;
  /** Longest play name, in characters. */
  maxName: number;
}

export const DESIGN_LIMITS: DesignLimits = { lineGapYds: 1.2, minGapYds: 1.5, offLineYds: 1, qbMinDepthYds: 1, qbOffsetYds: 0.5, sidelineYds: 1, maxPoints: 8, maxDepthYds: 15, maxName: 40 };

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** How far from the ball a receiver may line up (yards): the engine's sideline margin with the ball in the middle (field.ts, the rule invented plays' routes are held to too). */
export { roomOf };
/** How far from the ball the QB may line up: in bounds from the far hash (the engine doesn't move him in). */
export const qbRoomOf = (base: GameConfig = DEFAULT_GAME_CONFIG, lim: DesignLimits = DESIGN_LIMITS): number => base.sport.field.widthYds / 2 - base.sport.field.hashFromCenterYds - lim.sidelineYds;

/** The engine's default formation as a design (where its spots put each man), so a new play starts from something real. */
export function starterMen(base: GameConfig = DEFAULT_GAME_CONFIG): DesignMan[] {
  const cfg = resolveConfig(base), losY = 30, cx = cfg.sport.field.widthYds / 2;
  const spots = generateFormation(cfg, losY, cx).filter((s) => s.side === 'offense' && s.role !== 'QB' && s.role !== 'OL');
  return spots.slice(0, 5).map((s) => {
    // The engine sets a man on the line just off the ball (about a yard); a slot a yard further back.
    const back = losY - s.pos.y;
    const room = roomOf(base), x = Math.max(-room, Math.min(room, s.pos.x - cx));
    return { role: s.role as ReceiverRole, at: { x: Math.trunc(x * 10) / 10, y: back < 1.5 ? 0 : -r1(back) }, route: null };
  });
}

/**
 * A new play: the engine's formation, everyone blocking, a drop (pass) or inside zone to the right (run). Where the
 * engine's formation covers a man up on the line (its tight end inside a receiver), the outside man steps a yard off
 * so all five are eligible.
 */
export function newDesign(id: string, kind: 'pass' | 'run', name = ''): PlayDesign {
  const d: PlayDesign = { id, name, kind, men: starterMen(), qb: { x: 0, y: -5 }, unbalanced: 0, pass: { action: 'drop', fake: null, reads: [] }, run: { scheme: 'insideZone', dir: 1, carrier: 0, path: null } };
  for (const left of [true, false]) {
    const line = d.men.filter((m) => onLine(m) && (m.at.x < 0) === left).sort((a, b) => Math.abs(b.at.x) - Math.abs(a.at.x));
    if (line.length > 1 && d.men.filter(onLine).length > 2) line[0]!.at = { ...line[0]!.at, y: -1 };
  }
  d.run.carrier = Math.max(0, d.men.findIndex((m) => m.role === 'RB'));
  return d;
}

/** "WR 2", "TE", "RB": each man's name in messages (numbered when his position has more than one). */
export function manLabel(d: PlayDesign, i: number): string {
  const role = d.men[i]?.role ?? 'WR';
  const same = d.men.map((m, j) => (m.role === role ? j : -1)).filter((j) => j >= 0);
  return same.length > 1 ? `${role} ${same.indexOf(i) + 1}` : role;
}

/** Which men are on the line (y 0). */
const onLine = (m: DesignMan): boolean => m.at.y === 0;

/** Men on the line who aren't the end man on their side: covered up, so ineligible to catch a pass. */
export function coveredMen(d: PlayDesign): number[] {
  const out: number[] = [];
  for (const left of [true, false]) {
    const line = d.men.map((m, i) => ({ m, i })).filter(({ m }) => onLine(m) && (m.at.x < 0) === left).sort((a, b) => Math.abs(b.m.at.x) - Math.abs(a.m.at.x));
    for (const { i } of line.slice(1)) out.push(i);
  }
  return out.sort((a, b) => a - b);
}

const isDirect = (scheme: string): boolean => !!RUN_LIBRARY.find((r) => r.id === scheme)?.directSnap;

/** His jersey number: as set, else his position group's usual one (by order among the five). */
export function manNumber(d: PlayDesign, i: number): number {
  const m = d.men[i];
  if (!m) return 0;
  if (m.number !== undefined) return m.number;
  const n = d.men.slice(0, i).filter((o) => o.role === m.role).length;
  return defaultNumber(m.role, n);
}

/** The five linemen as the design has them: as drawn, else the engine's line (blocking, usual numbers). */
export function linemenOf(d: PlayDesign, base: GameConfig = DEFAULT_GAME_CONFIG): DesignLineman[] {
  return d.line ? d.line.map((l) => ({ ...l, at: { ...l.at } })) : lineSpots(d, base).map((at) => ({ at, route: null }));
}

/** A typed jersey number: one or two digits (0–99); blank or anything else = the usual one (`undefined`). */
export function parseNumber(text: string): number | undefined {
  const t = text.trim();
  return /^\d{1,2}$/.test(t) ? Number(t) : undefined;
}

/** A man or lineman with his number set, or back to the usual one (`undefined`). */
export function withNumber<T extends { number?: number }>(x: T, n: number | undefined): T {
  const { number: _old, ...rest } = x;
  return (n === undefined ? rest : { ...rest, number: n }) as T;
}

/** A lineman's number. */
export const linemanNumber = (d: PlayDesign, i: number): number => d.line?.[i]?.number ?? defaultNumber('OL', i);

/** The design with its line drawn (the engine's line as the start), so linemen can be moved one by one. */
export const withLine = (d: PlayDesign, base: GameConfig = DEFAULT_GAME_CONFIG): PlayDesign => (d.line ? d : { ...d, line: linemenOf(d, base) });

/** The QB's number. */
export const qbNumber = (d: PlayDesign): number => d.qbNumber ?? defaultNumber('QB', 0);

/** Who takes the snap: the carrier on a direct-snap run, else the QB (`qb` or `m<i>`). */
export const snapTaker = (d: PlayDesign): string => (d.kind === 'run' && isDirect(d.run.scheme) ? `m${d.run.carrier}` : 'qb');

/** The engine's five linemen for this design (balanced or unbalanced), left to right, on the line. */
export function lineSpots(d: Pick<PlayDesign, 'unbalanced' | 'line'>, base: GameConfig = DEFAULT_GAME_CONFIG): Pt[] {
  if (d.line) return d.line.map((l) => ({ ...l.at }));
  return lineXsOf(resolveConfig(base, { formation: { unbalanced: d.unbalanced } }), 0).map((x) => ({ x: r1(x), y: 0 }));
}

/** The design as the formation rules read it: the QB, the five linemen and the five others, with numbers and jobs. */
export function viewOfDesign(d: PlayDesign, base: GameConfig = DEFAULT_GAME_CONFIG): FormationView {
  const taker = snapTaker(d);
  const line = lineSpots(d, base);
  const men: LinedUp[] = [
    { key: 'qb', label: 'the QB', role: 'QB', number: qbNumber(d), reported: false, at: d.qb, catches: false, ...(taker === 'qb' ? { takesSnap: true } : {}) },
    ...linemenOf(d, base).map((l, i): LinedUp => ({ key: `ol${i}`, label: lineLabel(i, line.length), role: 'OL', number: linemanNumber(d, i), reported: !!l.reported, at: l.at, catches: d.kind === 'pass' && !!l.route })),
    ...d.men.map((m, i): LinedUp => ({
      key: `m${i}`, label: manLabel(d, i), role: m.role, number: manNumber(d, i), reported: !!m.reported, at: m.at,
      catches: d.kind === 'pass' && (!!m.route || d.pass.reads.includes(i)), ...(motionVector(m.motion ?? null) ? { motion: motionVector(m.motion!)! } : {}), ...(taker === `m${i}` ? { takesSnap: true } : {}), ...(d.kind === 'run' && d.run.carrier === i ? { carries: true } : {}),
    })),
  ];
  return { kind: d.kind, men };
}

/**
 * Everything that makes a design illegal: the league's formation rules (`base.formationRules`: the standard rules,
 * changed and added to by the commissioner) and the engine's own limits (`engine: true`), each in plain words with the
 * players it is about. Empty: it's legal and it ships.
 */
export function violationsOf(d: PlayDesign, base: GameConfig = DEFAULT_GAME_CONFIG, lim: DesignLimits = DESIGN_LIMITS): Violation[] {
  const out: Violation[] = [];
  const eng = (rule: string, text: string, players: string[] = []): void => { out.push({ rule, text, players, engine: true }); };
  if (d.men.length !== 5) return [{ rule: 'engine.five', text: `A play has five players besides the QB and the line; this one has ${d.men.length}.`, players: [], engine: true }];
  d.men.forEach((m, i) => { if (!['WR', 'TE', 'RB'].includes(m.role)) eng('engine.roles', `${manLabel(d, i)} has to be a WR, TE or RB.`, [`m${i}`]); });
  const label = (i: number): string => manLabel(d, i);
  d.men.forEach((m, i) => { if (m.at.y < -lim.maxDepthYds) eng('engine.depth', `${label(i)} is more than ${lim.maxDepthYds} yards deep.`, [`m${i}`]); });
  d.men.forEach((m, i) => { const n = m.number; if (n !== undefined && (!Number.isInteger(n) || n < 0 || n > 99)) eng('engine.number', `${label(i)}'s number has to be 0 to 99.`, [`m${i}`]); });
  if (d.qb.y > -lim.qbMinDepthYds) eng('engine.qbDepth', `The QB has to be at least ${lim.qbMinDepthYds} yard behind the ball (under center).`, ['qb']);
  // On the field (with the ball in the middle; on a hash a wide man keeps the sideline margin, as receivers align by the numbers).
  const room = roomOf(base);
  d.men.forEach((m, i) => { if (Math.abs(m.at.x) > room + 0.05) eng('engine.field', `${label(i)} is off the field: keep him within ${Math.floor(room)} yards of the ball.`, [`m${i}`]); });
  if (Math.abs(d.qb.x) > qbRoomOf(base, lim) + 0.05) eng('engine.field', `The QB is out of bounds when the ball is on the far hash: keep him within ${Math.floor(qbRoomOf(base, lim))} yards of the ball.`, ['qb']);
  // One man per spot (the linemen included).
  const line = lineSpots(d, base);
  const who: { key: string; name: string; p: Pt }[] = [{ key: 'qb', name: 'the QB', p: d.qb }, ...d.men.map((m, i) => ({ key: `m${i}`, name: label(i), p: m.at }))];
  for (let a = 0; a < who.length; a++) {
    for (let b = a + 1; b < who.length; b++) {
      const dx = who[a]!.p.x - who[b]!.p.x, dy = who[a]!.p.y - who[b]!.p.y;
      if (dx * dx + dy * dy < lim.minGapYds * lim.minGapYds) eng('engine.spacing', `${who[a]!.name} and ${who[b]!.name} are standing on each other.`, [who[a]!.key, who[b]!.key]);
    }
    const p = who[a]!.p;
    const on = line.findIndex((l) => Math.abs(l.x - p.x) < lim.minGapYds && Math.abs(l.y - p.y) < lim.minGapYds);
    if (on >= 0) eng('engine.spacing', `${who[a]!.name === 'the QB' ? 'The QB' : who[a]!.name} is standing on a lineman.`, [who[a]!.key, `ol${on}`]);
  }
  if (d.line) {
    if (d.line.length !== 5) eng('engine.line', `The line has five men; this one has ${d.line.length}.`);
    d.line.forEach((l, i) => {
      const k = `ol${i}`, n = lineLabel(i);
      if (Math.abs(l.at.x) > room + 0.05) eng('engine.field', `${n} is off the field: keep him within ${Math.floor(room)} yards of the ball.`, [k]);
      if (l.at.y < -lim.maxDepthYds) eng('engine.depth', `${n} is more than ${lim.maxDepthYds} yards deep.`, [k]);
      if (l.number !== undefined && (!Number.isInteger(l.number) || l.number < 0 || l.number > 99)) eng('engine.number', `${n}'s number has to be 0 to 99.`, [k]);
      for (let j = i + 1; j < d.line!.length; j++) {
        const o = d.line![j]!;
        if ((o.at.x - l.at.x) ** 2 + (o.at.y - l.at.y) ** 2 < lim.lineGapYds ** 2) eng('engine.spacing', `${n} and ${lineLabel(j)} are standing on each other.`, [k, `ol${j}`]);
      }
      const r = l.route;
      if (r && r.kind === 'library' && !ROUTE_LIBRARY.some((x) => x.id === r.id)) eng('engine.route', `${n}'s route isn't one the game knows.`, [k]);
      if (r && r.kind === 'drawn' && (r.points.length === 0 || r.points.length > lim.maxPoints)) eng('engine.route', `${n}'s route needs 1 to ${lim.maxPoints} points.`, [k]);
    });
    if (d.qb.y > -lim.minGapYds && d.line.some((l) => Math.abs(l.at.x - d.qb.x) < lim.minGapYds && Math.abs(l.at.y - d.qb.y) < lim.minGapYds)) eng('engine.spacing', 'The QB is standing on a lineman.', ['qb']);
  }
  // Motion: the engine's own limits (a known motion, an eligible man), by `canSetMotion` on the play as created; the league's rule (`motion`) is read off the view below.
  if (d.men.some((m) => m.motion !== undefined)) {
    const cfg = resolveConfig(base), fresh = createPlay(cfg, { seed: 1, down: 1, distance: 10, yardsToGoal: 60 });
    d.men.forEach((m, i) => {
      if (m.motion === undefined) return;
      const c = canSetMotion(fresh, `o${i + 1}`, m.motion, cfg);
      if (!c.ok) eng('engine.motion', `${label(i)}'s motion: ${LINE_CHANGE_TEXT[c.reason]}`, [`m${i}`]);
    });
  }
  // The snap.
  const direct = d.kind === 'run' && isDirect(d.run.scheme);
  if (Math.abs(d.qb.x) > lim.qbOffsetYds && !direct) eng('engine.snap', 'The ball is snapped to the QB: with him split out, only a direct-snap run works. Put him behind the center or pick a direct-snap run.', ['qb']);
  // Routes the engine can run.
  d.men.forEach((m, i) => {
    const r = m.route;
    if (!r) return;
    if (r.kind === 'library' && !ROUTE_LIBRARY.some((x) => x.id === r.id)) eng('engine.route', `${label(i)}'s route isn't one the game knows.`, [`m${i}`]);
    if (r.kind === 'drawn' && r.points.length === 0) eng('engine.route', `${label(i)}'s route has no points: draw it or pick one.`, [`m${i}`]);
    if (r.kind === 'drawn' && r.points.length > lim.maxPoints) eng('engine.route', `${label(i)}'s route has more than ${lim.maxPoints} points.`, [`m${i}`]);
  });
  if (d.kind === 'pass') {
    if (d.pass.fake !== null && !RUN_LIBRARY.some((r) => r.id === d.pass.fake && !r.directSnap)) eng('engine.fake', 'The play-action fake has to be a handoff run.');
    if (!QB_ACTIONS.includes(d.pass.action)) eng('engine.qbAction', `The QB action "${d.pass.action}" isn't one the game knows.`, ['qb']);
    for (const i of d.pass.reads) if (!d.men[i]) eng('engine.reads', 'A read names a player who isn\'t on the field.');
  } else {
    if (!RUN_LIBRARY.some((r) => r.id === d.run.scheme)) eng('engine.run', `The run "${d.run.scheme}" isn't one the game knows.`);
    const c = d.men[d.run.carrier];
    if (!c) eng('engine.carrier', 'The run has no ball carrier: pick one of the five.');
    else if (c.role !== 'RB' && !canReceiveHandoff(RUN_LIBRARY.find((r) => r.id === d.run.scheme) ?? { directSnap: false }, c.role)) eng('engine.carrier', `This run shape can't hand to him (${label(d.run.carrier)}): pick a direct-snap run (directPower) or the QB.`, [`m${d.run.carrier}`]);
    if (d.run.path && d.run.path.length === 0) eng('engine.path', 'The run path has no points: draw it or use the scheme\'s.');
    if (d.run.path && d.run.path.length > lim.maxPoints) eng('engine.path', `The run path has more than ${lim.maxPoints} points.`);
  }
  const rules = checkFormation(viewOfDesign(d, base), base.formationRules);
  const seen = new Set<string>();
  return [...rules, ...out].filter((v) => (seen.has(v.text) ? false : (seen.add(v.text), true)));
}

/** Everything that makes a design illegal, in plain words (empty: it's legal and it ships). */
export const legalityOf = (d: PlayDesign, base: GameConfig = DEFAULT_GAME_CONFIG, lim: DesignLimits = DESIGN_LIMITS): string[] => violationsOf(d, base, lim).map((v) => v.text);

export const isLegal = (d: PlayDesign, base?: GameConfig): boolean => legalityOf(d, base).length === 0;

/** The strong side of a design, the engine's rule (`strongSideOf`): the tight end's side; else the side with more split receivers; right on a tie. */
export function strongOf(d: Pick<PlayDesign, 'men'>): 1 | -1 {
  const te = d.men.find((m) => m.role === 'TE');
  if (te) return te.at.x < 0 ? -1 : 1;
  const split = d.men.filter((m) => m.role !== 'RB');
  const left = split.filter((m) => m.at.x < 0).length;
  return left > split.length - left ? -1 : 1;
}

/** A man's route as the program carries it: a library route as it is (mirrored to his side), a drawn one as drawn. */
function routeGene(m: DesignMan): RouteGene | null {
  const r = m.route;
  if (!r) return null;
  if (r.kind === 'library') {
    const lib = ROUTE_LIBRARY.find((x) => x.id === r.id);
    return lib ? { waypoints: lib.waypoints.map((w) => ({ ...w })), end: lib.end } : null;
  }
  return { waypoints: r.points.map((p) => ({ dx: r1(p.x - m.at.x), dy: r1(p.y - m.at.y) })), end: r.end, mirror: false };
}

/** Where a path first reaches the line (y 0), or its last point. */
function holeOf(path: readonly Pt[]): Pt {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!;
    if (a.y < 0 && b.y >= 0) { const t = (0 - a.y) / (b.y - a.y); return { x: r1(a.x + (b.x - a.x) * t), y: 0 }; }
  }
  return path[path.length - 1] ?? { x: 0, y: 0 };
}

/**
 * The design as a league program (origin `user`). A run puts the carrier first among the backs (the engine hands it
 * to the first back) and turns the drawn direction into the strong or weak side of this formation.
 */
export function programOf(d: PlayDesign): PlayProgram {
  let men = d.men.map((m) => ({ ...m }));
  const reads = [...d.pass.reads];
  let carrierSpot: number | undefined;
  if (d.kind === 'run') {
    const first = men.findIndex((m) => m.role === 'RB');
    if (first >= 0 && d.run.carrier !== first && men[d.run.carrier]?.role === 'RB') {
      const c = d.run.carrier;
      [men[first], men[c]] = [men[c]!, men[first]!];
      men = [...men];
    }
    // A non-back carrier: no swap, the engine is told which man (`carrierSpot`).
    else if (d.run.carrier !== first && men[d.run.carrier] && men[d.run.carrier]!.role !== 'RB') carrierSpot = d.run.carrier;
  }
  const formation: PlayProgram['formation'] = {
    receivers: men.map((m) => m.role),
    qbDepthYds: r1(-d.qb.y),
    spots: men.map((m) => ({ x: r1(m.at.x) + 0, y: r1(-m.at.y) + 0 })),
    ...(Math.abs(d.qb.x) > DESIGN_LIMITS.qbOffsetYds ? { qbSpot: { x: r1(d.qb.x), y: r1(-d.qb.y) } } : {}),
    ...(d.unbalanced ? { unbalanced: d.unbalanced } : {}),
  };
  // A drawn line: each lineman's spot (the engine's `formation.lineSpots`).
  if (d.line) formation.line = { spots: d.line.map((l) => ({ x: r1(l.at.x) + 0, y: r1(-l.at.y) + 0 })) };
  // Pre-snap motion goes with the program only when drawn (the snap sends it as `setMotion`).
  const motions = men.map((m) => m.motion ?? null);
  if (motions.some((m) => m !== null)) formation.motions = motions;
  // Numbers and reports go with the program only when the user set any (the rules read them; the engine doesn't).
  if (d.qbNumber !== undefined || men.some((m) => m.number !== undefined || m.reported) || d.line?.some((l) => l.number !== undefined || l.reported)) {
    const md: PlayDesign = { ...d, men };
    formation.jerseys = {
      qb: qbNumber(d), men: men.map((_, i) => manNumber(md, i)), reported: men.map((m) => !!m.reported),
      ...(d.line ? { line: d.line.map((_, i) => linemanNumber(d, i)), lineReported: d.line.map((l) => !!l.reported) } : {}),
    };
  }
  const name = d.name.trim().slice(0, DESIGN_LIMITS.maxName) || 'My play';
  if (d.kind === 'run') {
    const strong = strongOf({ men }), dir = d.run.dir;
    const run: NonNullable<PlayProgram['run']> = { runId: d.run.scheme, side: dir === strong ? 'strong' : 'weak', ...(carrierSpot !== undefined ? { carrierSpot } : {}) };
    if (d.run.path?.length) {
      const flip = (p: Pt): { x: number; y: number } => ({ x: r1(p.x * dir), y: r1(p.y) });
      run.design = { backPath: d.run.path.map(flip), hole: flip(holeOf(d.run.path)) };
    }
    return { id: d.id, name, kind: 'run', origin: 'user', formation, run };
  }
  const perPlayer = men.map(routeGene);
  const slots = designSlots(formation)!;
  const readSlots: ReceiverSlot[] = [];
  for (const i of reads) { const s = slots[i]; if (s && !readSlots.includes(s)) readSlots.push(s); }
  const routes = slotRoutesOf(formation, perPlayer);
  // Linemen who go out: their routes (the engine's `eligibleLine`).
  const linePlayer = d.line?.some((l) => l.route) ? d.line.map((l) => routeGene({ role: 'TE', at: l.at, route: l.route })) : undefined;
  return {
    id: d.id, name, kind: 'pass', origin: 'user', formation,
    pass: { routes, perPlayer, ...(linePlayer ? { linePlayer } : {}), qbSlideId: d.pass.action, fakeRunId: d.pass.fake, reads: readSlots, depth: depthOf(routes) },
  };
}

/** The QB actions' labels (the engine's slide library). */
export const qbActionLabel = (a: QbAction): string => DEFAULT_QB_SLIDES.entries.find((e) => e.id === a)?.label ?? a;

// --- Editing: pure steps the designer screen takes ---------------------------------------------------------------

/** A dragged spot, snapped: to half yards; on the line (y 0) or a yard or more off it; on the field. */
export function snapSpot(p: Pt, base: GameConfig = DEFAULT_GAME_CONFIG, lim: DesignLimits = DESIGN_LIMITS): Pt {
  const room = roomOf(base), half = (v: number): number => Math.round(v * 2) / 2 + 0;
  const x = Math.max(-room, Math.min(room, half(p.x)));
  const y = p.y > -lim.offLineYds / 2 ? 0 : Math.max(-lim.maxDepthYds, Math.min(-lim.offLineYds, half(p.y)));
  return { x: Math.trunc(x * 10) / 10 + 0, y: y + 0 };
}

/** The QB's spot, snapped: half yards, at least `qbMinDepthYds` back. */
export function snapQb(p: Pt, base: GameConfig = DEFAULT_GAME_CONFIG, lim: DesignLimits = DESIGN_LIMITS): Pt {
  const room = qbRoomOf(base, lim), half = (v: number): number => Math.round(v * 2) / 2 + 0;
  return { x: Math.max(-room, Math.min(room, half(p.x))), y: Math.max(-lim.maxDepthYds, Math.min(-lim.qbMinDepthYds, half(p.y))) };
}

const shift = (pts: readonly Pt[], dx: number, dy: number): Pt[] => pts.map((p) => ({ x: r1(p.x + dx), y: r1(p.y + dy) }));

/** Move man `i` (his drawn route, and the run path if he carries it, move with him). */
export function moveMan(d: PlayDesign, i: number, to: Pt): PlayDesign {
  const m = d.men[i];
  if (!m) return d;
  const dx = to.x - m.at.x, dy = to.y - m.at.y;
  const route = m.route?.kind === 'drawn' ? { ...m.route, points: shift(m.route.points, dx, dy) } : m.route;
  const men = d.men.map((x, j) => (j === i ? { ...x, at: { ...to }, route } : x));
  const path = d.run.path && d.run.carrier === i ? shift(d.run.path, dx, dy) : d.run.path;
  return { ...d, men, run: { ...d.run, path } };
}

/** Move lineman `i` (the line is drawn from the engine's if it wasn't yet; his drawn route moves with him). */
export function moveLineman(d: PlayDesign, i: number, to: Pt): PlayDesign {
  const w = withLine(d), l = w.line![i];
  if (!l) return d;
  const dx = to.x - l.at.x, dy = to.y - l.at.y;
  const route = l.route?.kind === 'drawn' ? { ...l.route, points: shift(l.route.points, dx, dy) } : l.route;
  return { ...w, line: w.line!.map((x, j) => (j === i ? { ...x, at: { ...to }, route } : x)) };
}

/** Lineman `i`'s route on the field, from his spot (as `routeShown`). */
export function lineRouteShown(d: PlayDesign, i: number): Pt[] {
  const l = d.line?.[i];
  return l ? routeShown({ ...d, men: [{ role: 'TE', at: l.at, route: l.route }] }, 0) : [];
}

/** Man `i`'s route on the field, from his spot: a library route mirrored to his side of the ball, a drawn one as drawn. */
export function routeShown(d: PlayDesign, i: number): Pt[] {
  const m = d.men[i], r = m?.route;
  if (!m || !r) return [];
  if (r.kind === 'drawn') return [m.at, ...r.points];
  const lib = ROUTE_LIBRARY.find((x) => x.id === r.id);
  const side = m.at.x < 0 ? -1 : 1;
  return lib ? [m.at, ...lib.waypoints.map((w) => ({ x: r1(m.at.x + w.dx * side), y: r1(m.at.y + w.dy) }))] : [];
}

/** The carrier's path on the field: as drawn, or the scheme's own (turned to the run's direction), from where he stands. */
export function runPathShown(d: PlayDesign): Pt[] {
  const c = d.men[d.run.carrier];
  if (!c) return [];
  if (d.run.path?.length) return [c.at, ...d.run.path];
  const s = RUN_LIBRARY.find((r) => r.id === d.run.scheme);
  return s ? [c.at, ...s.backPath.map((p) => ({ x: r1(p.x * d.run.dir), y: r1(p.y) }))] : [];
}

/**
 * A finger's trail as a route: points at least `stepYds` apart (the end of the trail always kept), then thinned evenly
 * to `maxPoints`, so a freehand line becomes a few clean legs.
 */
export function thinPath(trail: readonly Pt[], start: Pt, lim: DesignLimits = DESIGN_LIMITS, stepYds = 1.5): Pt[] {
  const out: Pt[] = [];
  let at = start;
  const far = (a: Pt, b: Pt, yds: number): boolean => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y) >= yds * yds;
  for (const p of trail) if (far(p, at, stepYds)) { out.push({ x: r1(p.x), y: r1(p.y) }); at = p; }
  const last = trail[trail.length - 1];
  if (last && far(last, at, 0.5)) out.push({ x: r1(last.x), y: r1(last.y) });
  if (out.length <= lim.maxPoints) return out;
  return Array.from({ length: lim.maxPoints }, (_, k) => out[Math.round(((k + 1) * out.length) / lim.maxPoints) - 1]!);
}
