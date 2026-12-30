/**
 * New plays as ideas (J, 2026-12-26: "New plays are essential"): the engine's added plays (`next.pb`: read option, RPO,
 * jet sweep, end-around, reverse, screens, the play-action shot) reach a staff's book the way every idea does, as a
 * small edit of a play it already runs. A run can turn into the read option or a receiver carry, a pass into an RPO, a
 * screen or the shot (`toConcept`); from there the edits are its own (`mutateConcept`: the side, the man who carries
 * it, a sibling play, the other receivers' routes, who is on the field). Nothing here says any of them is good:
 * an idea is kept only if it beats the staff's yardstick in practice (learn.ts), and called only as its film earns.
 *
 * They exist only where the league's rules have New plays on (`next.pb.enabled`): elsewhere no idea becomes one and a
 * program that is one is benched (`conceptLegal`, read by `programLegal`). Pure and seeded.
 */
import { RECEIVER_SLOTS, generateFormation, resolveConfig, slotsOf, type GameConfig, type PassPlayDef, type PlayState, type ReceiverRole, type ReceiverSlot } from '../../../engine/src';
import { PB_PLAYS, type PbPlayDef } from '../../../engine/src/config/next/pb';
import type { Rand } from '../../teams';
import { BASE_FORMATION, ROUTE_LIBRARY, compileProgram, conceptEntry, type FormationGene, type PassGene, type PlayProgram, type RouteGene } from './program';

export interface NewPlaysConfig {
  /** Off: no idea becomes a new play (ideas are drawn exactly as before them), the ablation switch. */
  enabled: boolean;
  /** Chance one edit of an ordinary play turns it into a new play of its kind (the rest of the edits are as they were). */
  chance: number;
  /** The men a receiver carry may go to. */
  carrySlots: ReceiverSlot[];
  /** The QB's depth every new play lines up at, yards (the engine's meshes and paths are drawn from the gun). */
  qbDepthYds: number;
}

export const DEFAULT_NEW_PLAYS: NewPlaysConfig = { enabled: true, chance: 0.15, carrySlots: ['H', 'X', 'Z'], qbDepthYds: 5 };

/** What a new play is, for the words and the families: the engine's four designs. */
export type ConceptType = 'option' | 'wide' | 'screen' | 'shot';
export const conceptTypeOf = (e: PbPlayDef): ConceptType | null => (e.option ? 'option' : e.wide ? 'wide' : e.screen ? 'screen' : e.shot ? 'shot' : null);

const pick = <T>(rand: Rand, xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
const r1 = (v: number): number => Math.round(v * 10) / 10 || 0;
const libRoute = (id: string): RouteGene | undefined => { const r = ROUTE_LIBRARY.find((x) => x.id === id); return r && { waypoints: r.waypoints.map((w) => ({ ...w })), end: r.end }; };

/** The engine's entry as a pass gene: its routes from the library, its drop, fake, reads and depth (as `baseBook` reads the standard book). */
function passGeneOf(e: PbPlayDef & PassPlayDef): PassGene {
  const routes: PassGene['routes'] = {};
  for (const [slot, rid] of Object.entries(e.routes) as [ReceiverSlot, string][]) { const r = libRoute(rid); if (r) routes[slot] = r; }
  return { routes, qbSlideId: e.qbSlideId ?? 'drop', fakeRunId: e.fake?.runId ?? null, reads: e.reads ?? [...RECEIVER_SLOTS], depth: e.depth ?? 'medium' };
}

/** The engine's entry `e` as a program with these men on the field: the play exactly as the engine has it. */
export function conceptProgram(e: PbPlayDef, id: string, name: string, receivers: readonly ReceiverRole[] = BASE_FORMATION.receivers, cfg: NewPlaysConfig = DEFAULT_NEW_PLAYS): PlayProgram {
  const formation: FormationGene = { receivers: [...receivers], qbDepthYds: cfg.qbDepthYds };
  if (e.type === 'run') return { id, name, kind: 'run', formation, run: { runId: e.runId, side: e.side }, concept: { play: e.id } };
  return { id, name, kind: 'pass', formation, pass: passGeneOf(e as PbPlayDef & PassPlayDef), concept: { play: e.id } };
}

/** The slots the men of a program line up in (the engine's own `slotsOf` on its own formation). */
export const slotsOnField = (p: PlayProgram, base: GameConfig): Set<string> => new Set(slotXs(p, base).keys());

/** Each slot somebody fills, and how far right of the ball its first man stands (yards; left is negative). */
export function slotXs(p: PlayProgram, base: GameConfig): Map<string, number> {
  const rc = resolveConfig(base, compileProgram(p, 1, 0)), cx = rc.sport.field.widthYds / 2;
  const spots = generateFormation(rc, 30, cx).filter((s) => s.side === 'offense');
  const slots = slotsOf({ disks: spots.map((s) => ({ ...s, home: s.pos })) as unknown as PlayState['disks'], spotX: cx }), out = new Map<string, number>();
  for (const s of spots) { const at = slots[s.id]; if (at && !out.has(at)) out.set(at, s.pos.x - cx); }
  return out;
}

/** The men a new play can't be run without: its carrier or target, the back of a run, the man an RPO reads off. */
function needs(p: PlayProgram, e: PbPlayDef): string[] {
  const out: string[] = [];
  if (e.type === 'run') out.push('RB');
  if (e.wide) out.push(p.concept?.slot ?? e.wide.slot);
  if (e.screen) out.push(e.screen.target);
  if (e.option) { out.push('RB'); if (e.option.target) out.push(e.option.target); }
  return out;
}

/**
 * Is a program's new play one the league can run? Always for a program without one. With one: the league's rules have
 * New plays on, the engine knows the entry and it is the program's kind, every man it needs is on the field, an RPO's
 * target has a route and a screen's man has none.
 */
export function conceptLegal(p: PlayProgram, base: GameConfig): boolean {
  if (!p.concept) return true;
  const e = conceptEntry(p);
  if (!base.next.pb.enabled || !e || e.type !== p.kind || (p.kind === 'run' ? !p.run || p.run.runId !== (e.type === 'run' ? e.runId : '') : !p.pass)) return false;
  if (p.formation.spots || p.pass?.perPlayer) return false;
  if (e.option?.target && !p.pass?.routes[e.option.target]) return false;
  if (e.screen && p.pass?.routes[e.screen.target]) return false;
  const on = slotsOnField(p, base);
  return needs(p, e).every((s) => on.has(s));
}

/**
 * An ordinary play turned into a new play of its kind (a run: the read option or a receiver carry; a pass: an RPO, a
 * screen or the shot), drawn evenly from the engine's entries: the engine's play with this play's men on the field
 * (the standard set when they can't line it up). Null for a drawn-up formation (its design stays as drawn) or when
 * the league's rules have New plays off.
 */
export function toConcept(p: PlayProgram, rand: Rand, base: GameConfig, cfg: NewPlaysConfig = DEFAULT_NEW_PLAYS): PlayProgram | null {
  if (!cfg.enabled || !base.next.pb.enabled || p.concept || p.formation.spots || p.pass?.perPlayer) return null;
  const pool = PB_PLAYS.filter((e) => e.type === p.kind && conceptTypeOf(e));
  if (!pool.length) return null;
  const e = pick(rand, pool);
  const own = conceptProgram(e, p.id, p.name, p.formation.receivers, cfg);
  if (conceptLegal(own, base)) return own;
  const std = conceptProgram(e, p.id, p.name, BASE_FORMATION.receivers, cfg);
  return conceptLegal(std, base) ? std : null;
}

const ROLES: ReceiverRole[] = ['WR', 'TE', 'RB'];
/** One man's role swapped (WR, TE, RB). */
function swapOne(rs: readonly ReceiverRole[], rand: Rand): ReceiverRole[] {
  const out = [...rs], i = Math.floor(rand() * out.length);
  out[i] = pick(rand, ROLES.filter((r) => r !== out[i]));
  return out;
}

/**
 * One small edit of a new play, on `roll` (the edit's draw): the side of a run; a sibling play (jet sweep, end-around
 * and reverse; the screens; the RPOs), kept on this play's men; another man to carry it; another receiver's route bent
 * or swapped; one man's role. The engine's part (its option, carry, screen or shot, the run it names, a screen man's
 * path) is never edited. An edit the league couldn't line up (`conceptLegal`) leaves the play as it was.
 */
export function mutateConcept(p: PlayProgram, roll: number, rand: Rand, base: GameConfig, bendYds: number, cfg: NewPlaysConfig = DEFAULT_NEW_PLAYS): PlayProgram {
  const e = conceptEntry(p);
  if (!e) return p;
  const q = JSON.parse(JSON.stringify(p)) as PlayProgram, type = conceptTypeOf(e);
  const siblings = PB_PLAYS.filter((x) => x.id !== e.id && x.type === e.type && conceptTypeOf(x) === type);
  const sibling = (): void => {
    const s = conceptProgram(pick(rand, siblings), q.id, q.name, q.formation.receivers, cfg);
    if (s.run && q.run) { q.run = { runId: s.run.runId, side: q.run.side }; q.concept = { play: s.concept!.play, ...(q.concept?.slot ? { slot: q.concept.slot } : {}) }; }
    else { q.pass = s.pass!; q.concept = s.concept!; }
  };
  const others = (entrySlot: ReceiverSlot): ReceiverSlot[] => cfg.carrySlots.filter((s) => s !== (q.concept?.slot ?? entrySlot));
  const roles = (): void => { q.formation = { ...q.formation, receivers: swapOne(q.formation.receivers, rand) }; };
  if (q.kind === 'run' && q.run) {
    if (roll < 0.3) q.run.side = q.run.side === 'strong' ? 'weak' : 'strong';
    else if (roll < 0.55 && siblings.length) sibling();
    else if (roll < 0.75 && e.wide && others(e.wide.slot).length) q.concept = { play: e.id, slot: pick(rand, others(e.wide.slot)) };
    else roles();
  } else if (q.pass) {
    const g = q.pass, has = RECEIVER_SLOTS.filter((s) => g.routes[s]), free = RECEIVER_SLOTS.filter((s) => s !== e.screen?.target);
    if (roll < 0.35 && has.length) {
      const r = g.routes[pick(rand, has)]!, w = r.waypoints[Math.floor(rand() * r.waypoints.length)];
      if (w) { w.dx = r1(w.dx + (rand() * 2 - 1) * bendYds); w.dy = r1(Math.max(-2, w.dy + (rand() * 2 - 1) * bendYds)); }
    } else if (roll < 0.6) { const r = pick(rand, ROUTE_LIBRARY); g.routes[pick(rand, free)] = { waypoints: r.waypoints.map((w) => ({ ...w })), end: r.end }; }
    else if (roll < 0.75 && siblings.length) sibling();
    else roles();
  }
  return conceptLegal(q, base) ? q : p;
}
