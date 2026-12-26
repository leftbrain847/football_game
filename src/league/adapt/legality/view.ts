/**
 * A league program as the legality rules read it: the engine lines the program up (`compileProgram` +
 * `generateFormation`), and each man gets his position group's usual number. The staffs' own formations come from the
 * engine's parametric spots, which draw the split end and the flanker both on the line; where that covers up an inside
 * man who runs a route, the outside receiver is read a yard off the line (a flanker), as a coach lines it up, provided
 * the line still has its seven. Pure; memoized by the program's content.
 */
import { DEFAULT_FORMATION_RULES, DEFAULT_GAME_CONFIG, generateFormation, resolveConfig, slotsOf, type GameConfig, type PlayState, type ReceiverSlot } from '../../../../engine/src';
import { compileProgram, conceptEntry, type PlayProgram } from '../program';
import { RUN_LIBRARY } from '../program';
import { conceptLegal } from '../concept';
import { motionVector } from './line_change';
import { checkFormation, coveredOf, LEGALITY_GEOMETRY, onLine, ruleSetKey } from './rules';
import type { FormationView, LegalRole, LinedUp, Violation } from './types';

/** Usual numbers by position group, handed out in order (linemen left to right). */
export const DEFAULT_NUMBERS: Readonly<Record<LegalRole, readonly number[]>> = {
  QB: [12, 7, 16],
  OL: [72, 66, 55, 64, 77, 70, 61, 75, 68, 52, 79],
  WR: [11, 84, 13, 81, 17, 88, 15, 83],
  TE: [87, 85, 89, 86, 82],
  RB: [28, 34, 22, 33, 26],
};

/** The i-th default number of a position group (cycling). */
export const defaultNumber = (role: LegalRole, i: number): number => { const l = DEFAULT_NUMBERS[role]; return l[i % l.length]!; };

/** Names of the five linemen left to right. */
export const LINE_LABELS = ['LT', 'LG', 'C', 'RG', 'RT'] as const;
export const lineLabel = (i: number, n = 5): string => (n === 5 ? LINE_LABELS[i] ?? `OL ${i + 1}` : `OL ${i + 1}`);

const r1 = (v: number): number => Math.round(v * 10) / 10 + 0;

export interface ProgramViewConfig {
  /** Engine spots this close to the line (yards behind it) count as on it. */
  onLineYds: number;
  /** How far off the line the outside receiver is read when he steps back to uncover an inside man (yards). */
  flankerYds: number;
  /** Most programs remembered. */
  memo: number;
}

export const PROGRAM_VIEW: ProgramViewConfig = { onLineYds: 1.5, flankerYds: 1, memo: 4000 };

const memo = new Map<string, FormationView>();

/** The program lined up by the engine, as the rules read it. */
export function viewOfProgram(p: PlayProgram, base: GameConfig = DEFAULT_GAME_CONFIG, cfg: ProgramViewConfig = PROGRAM_VIEW): FormationView {
  const key = `${base.sport.field.widthYds}|${base.formation.lineSplitYds}|${JSON.stringify(p.formation)}|${p.kind}|${JSON.stringify(p.pass?.perPlayer?.map((r) => !!r) ?? Object.keys(p.pass?.routes ?? {}).sort())}|${JSON.stringify(p.pass?.linePlayer?.map((r) => !!r) ?? null)}|${p.run?.runId ?? ''}|${p.run?.carrierSpot ?? ''}|${p.concept ? JSON.stringify(p.concept) : ''}`;
  const hit = memo.get(key);
  if (hit) return hit;
  const rc = resolveConfig(base, compileProgram(p, 1, 0));
  const losY = 30, cx = rc.sport.field.widthYds / 2;
  const spots = generateFormation(rc, losY, cx).filter((s) => s.side === 'offense');
  const slots = slotsOf({ disks: spots.map((s) => ({ ...s, home: s.pos })) as unknown as PlayState['disks'], spotX: cx });
  const direct = p.kind === 'run' && !!RUN_LIBRARY.find((r) => r.id === p.run?.runId)?.directSnap;
  // The carrier: the man the program names (`carrierSpot`), else the first back.
  // A receiver carry (a new play, `concept`): the man in its slot carries, as the engine hands it to him.
  const wide = p.kind === 'run' ? conceptEntry(p)?.wide : undefined, wideSlot = wide ? (p.concept!.slot ?? wide.slot) : undefined;
  const named = p.kind === 'run' && p.run?.carrierSpot !== undefined ? `o${p.run.carrierSpot + 1}` : wideSlot ? Object.entries(slots).find(([, sl]) => sl === wideSlot)?.[0] : undefined;
  const carrier = named ?? spots.filter((s) => s.role === 'RB').sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)))[0]?.id;
  const counts: Record<string, number> = {};
  const ols = spots.filter((s) => s.role === 'OL').sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  const receivers = spots.length - 1 - ols.length;
  const men: LinedUp[] = spots.map((s) => {
    const role = s.role as LegalRole;
    const back = losY - s.pos.y;
    // A designed spot is read as drawn (the engine sets a man on the line just off the ball, like any end).
    const drawn = s.role === 'OL' ? p.formation.line?.spots[ols.indexOf(s)] : s.role !== 'QB' ? p.formation.spots?.[Number(s.id.slice(1)) - 1] : undefined;
    const at = drawn ? { x: r1(drawn.x), y: drawn.y <= 0 ? 0 : -r1(drawn.y) } : { x: r1(s.pos.x - cx), y: back < cfg.onLineYds ? 0 : -r1(back) };
    if (role === 'OL') {
      const i = ols.indexOf(s);
      const j = p.formation.jerseys, k = Number(s.id.slice(1)) - receivers - 1;
      return { key: `ol${i}`, label: lineLabel(i, ols.length), role, number: j?.line?.[k] ?? defaultNumber('OL', i), reported: !!j?.lineReported?.[k], at, catches: p.kind === 'pass' && !!p.pass?.linePlayer?.[k] };
    }
    const j = p.formation.jerseys;
    if (role === 'QB') return { key: 'qb', label: 'the QB', role, number: j?.qb ?? defaultNumber('QB', 0), reported: false, at, catches: false, takesSnap: !direct };
    const n = counts[role] ?? 0;
    counts[role] = n + 1;
    const i = Number(s.id.slice(1)) - 1;
    const slot = slots[s.id] as ReceiverSlot | undefined;
    const catches = p.kind === 'pass' && (p.pass?.perPlayer ? !!p.pass.perPlayer[i] : !!(slot && p.pass?.routes[slot]));
    return {
      key: `m${i}`, label: `${role} ${n + 1}`, role, number: j?.men[i] ?? defaultNumber(role, n), reported: !!j?.reported[i], at, catches,
      ...(p.formation.motions?.[i] && motionVector(p.formation.motions[i]!) ? { motion: motionVector(p.formation.motions[i]!)! } : {}),
      ...(direct && s.id === carrier ? { takesSnap: true } : {}),
      ...(p.kind === 'run' && s.id === carrier ? { carries: true } : {}),
    };
  });
  // The flanker: an outside receiver steps off so the man inside him who runs a route is an end.
  const minLine = DEFAULT_FORMATION_RULES.rules['sevenOnLine'] as number;
  for (const left of [true, false]) {
    const f: FormationView = { kind: p.kind, men };
    const covered = coveredOf(f).filter((m) => m.catches && (m.at.x < 0) === left);
    if (!covered.length) continue;
    const line = men.filter((m) => onLine(m, LEGALITY_GEOMETRY)).sort((a, b) => a.at.x - b.at.x);
    const outer = left ? line[0] : line[line.length - 1];
    if (!p.formation.spots && outer && outer.role === 'WR' && line.length > minLine) outer.at = { x: outer.at.x, y: -cfg.flankerYds };
  }
  const view = { kind: p.kind, men };
  if (memo.size >= cfg.memo) memo.clear();
  memo.set(key, view);
  return view;
}

/** Every formation rule a program breaks under the league's set (`base.formationRules`). */
export const programViolations = (p: PlayProgram, base: GameConfig = DEFAULT_GAME_CONFIG): Violation[] => checkFormation(viewOfProgram(p, base), base.formationRules);

const legalMemo = new WeakMap<PlayProgram, Map<string, boolean>>();
const configKeys = new WeakMap<GameConfig, string>();

/** Is a program legal under the league's set? Remembered per program object and rule set (staffs ask every snap). */
export function programLegal(p: PlayProgram, base: GameConfig = DEFAULT_GAME_CONFIG): boolean {
  let k = configKeys.get(base);
  if (k === undefined) { k = `${ruleSetKey(base.formationRules)}|${base.sport.field.widthYds}|${base.formation.lineSplitYds}|${base.next.pb.enabled ? 1 : 0}`; configKeys.set(base, k); }
  let m = legalMemo.get(p);
  if (!m) { m = new Map(); legalMemo.set(p, m); }
  let v = m.get(k);
  // A new play (`PlayProgram.concept`) is legal only where the league has New plays on and can line it up.
  if (v === undefined) { v = programViolations(p, base).length === 0 && conceptLegal(p, base); m.set(k, v); }
  return v;
}
