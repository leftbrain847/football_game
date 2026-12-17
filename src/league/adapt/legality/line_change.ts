/**
 * A change at the line of scrimmage, checked against the league's rules (Q9 line-of-scrimmage PR 2, #241): one proposed
 * `setRoute`, `setMotion` or carrier is applied to the formation as lined up, and the rules the league plays (the
 * same set the play designer's checks read: `checkFormation`) are run before and after; what the change newly breaks
 * is the violation list. The engine's own limits (`canSetRoute`/`canSetMotion`: a man that is no receiver, a route
 * not in his tree) come from the engine when a play state is handed in. Pure; `refuseLineChanges` drops the illegal
 * ones from a snap's inputs (match.ts) and says why.
 */
import { DEFAULT_FORMATION_RULES, DEFAULT_MOTIONS, applyPresnapInputs, canSetMotion, canSetRoute, type FormationRulesConfig, type PlayState, type PlayerInput, type PresnapRefusal, type ResolvedConfig } from '../../../../engine/src';
import { CARRIER_ROLES } from '../program';
import { checkFormation, LEGALITY_GEOMETRY, type LegalityGeometry } from './rules';
import type { FormationView, LinedUp, Pt, Violation } from './types';

/** One proposed change at the line. `carrier` names the man (an engine id, `o<spot+1>`) who carries a designed run. */
export type LineChange =
  | { type: 'setRoute'; diskId: string; routeId: string | null }
  | { type: 'setMotion'; diskId: string; motionId: string | null }
  | { type: 'carrier'; carrierId: string };

/**
 * Config for the line-change checks (B4, c9): the plain-words reasons given for the engine's own limits (the league's
 * rules say their own). `DEFAULT_LINE_CHANGE_CONFIG` is the documented default; a caller may hand its own to
 * `lineChangeViolations` / `refuseLineChanges`, and only the text changes (the checks themselves do not).
 */
export interface LineChangeConfig {
  /** Reason per engine refusal (`PresnapRefusal`, and `not_a_carrier` for a man the run cannot give the ball to). */
  text: Readonly<Record<PresnapRefusal | 'not_a_carrier', string>>;
}

/** The default config: the wording the league's screen and checks use today. */
export const DEFAULT_LINE_CHANGE_CONFIG: LineChangeConfig = { text: {
  unknown_disk: 'There is nobody on the offense by that id.',
  not_a_receiver: 'That player is not an eligible receiver: only a receiver or back can take a route or go in motion.',
  unknown_route: 'The game has no such route.',
  route_not_in_tree: 'That player cannot run that route.',
  unknown_motion: 'The game has no such motion.',
  not_a_carrier: 'That player cannot carry the ball on a designed run.',
} };

/** The default wording (`DEFAULT_LINE_CHANGE_CONFIG.text`), kept as the name the tests and the designer read. */
export const LINE_CHANGE_TEXT = DEFAULT_LINE_CHANGE_CONFIG.text;

/** What the checker needs of the engine: the snap's state once its play is called (pre-snap), and the resolved config. */
export interface EngineView { state: PlayState; config: ResolvedConfig }

/** The man a disk id names in a program's view (`o0` is the QB, `o<n>` is `m<n-1>`; the linemen are not in that numbering). */
export const manOfDisk = (view: FormationView, diskId: string): LinedUp | undefined => {
  const n = /^o(\d+)$/.exec(diskId);
  if (!n) return undefined;
  return view.men.find((m) => m.key === (Number(n[1]) === 0 ? 'qb' : `m${Number(n[1]) - 1}`));
};

/** Where a motion ends up (yards from its start: x across, y downfield), or undefined for none. */
export function motionVector(motionId: string | null, lib: readonly { id: string; waypoints: readonly { dx: number; dy: number }[] }[] = DEFAULT_MOTIONS.entries): Pt | undefined {
  const def = motionId === null ? undefined : lib.find((m) => m.id === motionId);
  if (!def) return undefined;
  return { x: def.waypoints.reduce((a, w) => a + w.dx, 0), y: def.waypoints.reduce((a, w) => a + w.dy, 0) };
}

/** The formation with one change applied (a new view; the input is untouched). */
export function applyLineChange(view: FormationView, change: LineChange, lib: readonly { id: string; waypoints: readonly { dx: number; dy: number }[] }[] = DEFAULT_MOTIONS.entries): FormationView {
  const men = view.men.map((m) => ({ ...m }));
  if (change.type === 'carrier') {
    if (view.kind !== 'run') return { kind: view.kind, men };
    const to = manOfDisk(view, change.carrierId);
    for (const m of men) { if (m.key === to?.key) m.carries = true; else delete m.carries; }
    return { kind: view.kind, men };
  }
  const man = manOfDisk({ kind: view.kind, men }, change.diskId);
  if (!man) return { kind: view.kind, men };
  if (change.type === 'setRoute') man.catches = change.routeId !== null && view.kind === 'pass';
  else { const v = motionVector(change.motionId, lib); if (v) man.motion = v; else delete man.motion; }
  return { kind: view.kind, men };
}

const vkey = (v: Violation): string => `${v.rule}|${v.text}|${v.players.join(',')}`;

/**
 * What one proposed change breaks: the league's rules (`cfg`, the standard set when absent) read on the formation
 * with the change made, less what the formation already broke without it, then the engine's own limits (`engine`,
 * when given). Empty: the change is legal. Pure.
 */
export function lineChangeViolations(view: FormationView, change: LineChange, cfg: FormationRulesConfig = DEFAULT_FORMATION_RULES, engine?: EngineView, geo: LegalityGeometry = LEGALITY_GEOMETRY, lc: LineChangeConfig = DEFAULT_LINE_CHANGE_CONFIG): Violation[] {
  const out: Violation[] = [];
  const refuse = (reason: PresnapRefusal | 'not_a_carrier', players: string[]): void => { out.push({ rule: 'engine', text: lc.text[reason], players, engine: true }); };
  const diskId = change.type === 'carrier' ? change.carrierId : change.diskId;
  const man = manOfDisk(view, diskId);
  if (engine) {
    if (change.type === 'carrier') {
      const d = engine.state.disks.find((x) => x.id === diskId && x.side === 'offense');
      if (!d) refuse('unknown_disk', []);
      else if (!(CARRIER_ROLES as readonly string[]).includes(d.role)) refuse('not_a_carrier', man ? [man.key] : []);
    } else {
      const c = change.type === 'setRoute' ? canSetRoute(engine.state, diskId, change.routeId, engine.config) : canSetMotion(engine.state, diskId, change.motionId, engine.config);
      if (!c.ok) refuse(c.reason, man ? [man.key] : []);
    }
    if (out.length) return out;
  } else if (change.type === 'carrier' && !man) { refuse('unknown_disk', []); return out; }
  const lib = engine?.config.motions.entries ?? DEFAULT_MOTIONS.entries;
  const before = new Set(checkFormation(view, cfg, geo).map(vkey));
  for (const v of checkFormation(applyLineChange(view, change, lib), cfg, geo)) if (!before.has(vkey(v))) out.push(v);
  return out;
}

/** One change that was dropped, and why (`StepResult.override.refused`). */
export interface RefusedChange { change: LineChange; reason: string; rules: string[] }

/** The change an input is, when it is one of the three kinds (a carrier named by a call or a run); else null. */
function changeOf(input: PlayerInput, programCarrier: string | undefined): LineChange | null {
  if (input.type === 'setRoute') return { type: 'setRoute', diskId: input.diskId, routeId: input.routeId };
  if (input.type === 'setMotion') return { type: 'setMotion', diskId: input.diskId, motionId: input.motionId };
  if ((input.type === 'callPlay' || input.type === 'setRun') && input.carrierId !== undefined && input.carrierId !== programCarrier) return { type: 'carrier', carrierId: input.carrierId };
  return null;
}

/**
 * A snap's inputs with every illegal line change dropped, in order (each legal one counts toward the next: two
 * motions are two men in motion). `view` is the offense's formation as lined up (none: only the engine's limits are
 * checked); `engine()` builds the pre-snap state lazily (called at most once, and only when there is a change to check).
 * A refused carrier is stripped from its call (the program's own carrier then stands). Inputs that are not line
 * changes pass through untouched, so a snap with none is returned as it came.
 */
export function refuseLineChanges<T extends { tick: number; input: PlayerInput }>(
  given: readonly T[], view: FormationView | null, cfg: FormationRulesConfig, programCarrier: string | undefined, engine: () => EngineView | undefined, lc: LineChangeConfig = DEFAULT_LINE_CHANGE_CONFIG,
): { kept: readonly T[]; refused: RefusedChange[] } {
  if (!given.some((x) => changeOf(x.input, programCarrier))) return { kept: given, refused: [] };
  const eng = engine();
  let cur = view;
  const refused: RefusedChange[] = [];
  const kept: T[] = [];
  for (const x of given) {
    const change = changeOf(x.input, programCarrier);
    if (!change) { kept.push(x); continue; }
    const vs = cur ? lineChangeViolations(cur, change, cfg, eng, undefined, lc) : (eng ? lineChangeViolations({ kind: 'pass', men: [] }, change, cfg, eng, undefined, lc) : []);
    if (vs.length) {
      refused.push({ change, reason: vs.map((v) => v.text).join(' '), rules: [...new Set(vs.map((v) => v.rule))] });
      if (change.type === 'carrier') {
        const rest = { ...x.input } as { carrierId?: string };
        delete rest.carrierId;
        kept.push({ ...x, input: rest as PlayerInput });
      }
      continue;
    }
    if (cur) cur = applyLineChange(cur, change, eng?.config.motions.entries);
    kept.push(x);
  }
  return { kept, refused };
}

/** The pre-snap state a snap's inputs are checked against: the play as created, with its call applied (the call's own routes and motions in place). */
export function presnapView(config: ResolvedConfig, state: PlayState, given: readonly { tick: number; input: PlayerInput }[]): EngineView {
  const calls = given.filter((x) => x.input.type === 'callPlay').map((x) => x.input);
  return { config, state: applyPresnapInputs(state, calls, config).state };
}
