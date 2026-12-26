/**
 * New ideas from old ones: recombine two programs or mutate one. Every change is a small, legal edit of a program
 * (a route bent, a route swapped for another from the library, a different drop, a fake added or dropped, a back or
 * tight end swapped in, reads reordered, a run moved to the other side or to another scheme). Seeded. Every idea that
 * comes out (`ideaFrom`) is held to the field rule (field.ts): its routes stay a margin in from the sidelines.
 */
import { DEFAULT_GAME_CONFIG, RECEIVER_SLOTS, type GameConfig, type ReceiverRole, type ReceiverSlot } from '../../../engine/src';
import type { Rand } from '../../teams';
import { clampToField } from './field';
import { programLegal } from './legality/view';
import { DEFAULT_NEW_PLAYS, conceptLegal, mutateConcept, toConcept, type NewPlaysConfig } from './concept';
import { ROUTE_LIBRARY, RUN_LIBRARY, slotRoutesOf, type PlayProgram, type RouteGene } from './program';
import { DEFAULT_ADAPTIVE_CONFIG, chooseWeights, pickIndex, type AdaptiveConfig, type Chooser } from './choose';

export interface MutateConfig {
  /** Chance an idea is a cross of two plays of the same kind (else a mutation of one). */
  crossChance: number;
  /** Mutations applied to one idea: 1 up to this many. */
  maxEdits: number;
  /** A bent route moves a waypoint by up to this many yards. */
  bendYds: number;
  /** QB drops an idea may use. */
  qbSlides: string[];
  /** QB depths an idea may use (yards). */
  qbDepths: number[];
  /** Fewest wide receivers a formation keeps (so a pass has someone to throw to). */
  minWr: number;
  /**
   * How far in from a sideline an idea's route waypoints must stay (yards), from each receiver's real alignment with
   * the ball on either hash: a waypoint past it is pulled back (`clampToField`), and an idea that can't be is dropped.
   * Null: the engine's formation margin (`formation.sidelineMarginYds`, 4: where the widest receiver lines up), the
   * same room the play designer's `legalityOf` gives an alignment.
   */
  sidelineYds: number | null;
  /**
   * New plays (concept.ts): an edit may turn a play into one of the engine's added plays where the league's rules have
   * them on. Absent or `enabled: false`: ideas are drawn exactly as before them.
   */
  newPlays?: NewPlaysConfig;
}

export const DEFAULT_MUTATE_CONFIG: MutateConfig = {
  crossChance: 0.35, maxEdits: 3, bendYds: 4,
  qbSlides: ['drop', 'bootWeak', 'bootStrong', 'hold', 'slideLeft', 'slideRight'],
  qbDepths: [1, 3, 5, 7],
  minWr: 1,
  sidelineYds: null,
  newPlays: DEFAULT_NEW_PLAYS,
};

const pick = <T>(rand: Rand, xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
// `|| 0`: never -0 (a save, JSON, reads it back as 0, and a resumed league must play the same).
const r1 = (v: number): number => Math.round(v * 10) / 10 || 0;
const clone = (p: PlayProgram): PlayProgram => JSON.parse(JSON.stringify(p)) as PlayProgram;
const libRoute = (rand: Rand): RouteGene => { const r = pick(rand, ROUTE_LIBRARY); return { waypoints: r.waypoints.map((w) => ({ ...w })), end: r.end }; };

/** Are new plays among the ideas? The config's switch and the league's own (`next.pb.enabled`). */
const newPlaysOn = (cfg: MutateConfig, base: GameConfig): cfg is MutateConfig & { newPlays: NewPlaysConfig } => !!cfg.newPlays?.enabled && base.next.pb.enabled;

/** One small edit. `base`: the league's rules (new plays are drawn only where they have them on; the default has them off). */
export function mutateOnce(p: PlayProgram, rand: Rand, cfg: MutateConfig = DEFAULT_MUTATE_CONFIG, base: GameConfig = DEFAULT_GAME_CONFIG): PlayProgram {
  let roll = rand();
  // A new play keeps to its own edits (and is left alone where they are off: its engine part is not an ordinary gene).
  // An edit the league's formation rules refuse leaves it as it was.
  if (p.concept) { const m = newPlaysOn(cfg, base) ? mutateConcept(p, roll, rand, base, cfg.bendYds, cfg.newPlays) : p; return m === p || programLegal(m, base) ? m : p; }
  if (newPlaysOn(cfg, base)) {
    // `chance` of the edits turn the play into a new play of its kind; the rest are the ordinary edits, in their old shares.
    const c = cfg.newPlays.chance;
    if (roll < c) { const made = toConcept(p, rand, base, cfg.newPlays); if (made && programLegal(made, base)) return made; roll = roll / c; }
    else roll = (roll - c) / (1 - c);
  }
  const q = clone(p);
  if (q.kind === 'run' && q.run) {
    if (roll < 0.35) q.run.side = q.run.side === 'strong' ? 'weak' : 'strong';
    else if (roll < 0.7) q.run.runId = pick(rand, RUN_LIBRARY).id;
    else q.formation = { ...q.formation, receivers: swapRole(q.formation.receivers, rand, cfg, true), qbDepthYds: pick(rand, cfg.qbDepths) };
    return q;
  }
  const g = q.pass!;
  if (g.perPlayer) return mutateDesigned(q, roll, rand, cfg);
  const slots = RECEIVER_SLOTS.filter((s) => g.routes[s]);
  if (roll < 0.35 && slots.length) {
    // Bend a route: move one waypoint.
    const r = g.routes[pick(rand, slots)]!, w = r.waypoints[Math.floor(rand() * r.waypoints.length)];
    if (w) { w.dx = r1(w.dx + (rand() * 2 - 1) * cfg.bendYds); w.dy = r1(Math.max(-2, w.dy + (rand() * 2 - 1) * cfg.bendYds)); }
  } else if (roll < 0.55) {
    // Swap a route for one from the library (or give a slot that had none a route).
    g.routes[pick(rand, RECEIVER_SLOTS)] = libRoute(rand);
  } else if (roll < 0.65) g.qbSlideId = pick(rand, cfg.qbSlides);
  else if (roll < 0.72) g.fakeRunId = g.fakeRunId ? null : pick(rand, RUN_LIBRARY.filter((r) => !r.directSnap)).id;
  else if (roll < 0.8) { const r = [...g.reads]; const i = Math.floor(rand() * r.length), j = Math.floor(rand() * r.length); [r[i], r[j]] = [r[j]!, r[i]!]; g.reads = r; }
  else if (roll < 0.9) q.formation = { ...q.formation, receivers: swapRole(q.formation.receivers, rand, cfg, false) };
  else q.formation = { ...q.formation, qbDepthYds: pick(rand, cfg.qbDepths) };
  g.depth = depthOf(g.routes);
  return q;
}

/**
 * A designed play (routes by player, `PassGene.perPlayer`): the same edits, made to one man's route, his formation
 * kept as drawn (a role swap would leave a spot drawn for another position). The slot routes follow.
 */
function mutateDesigned(q: PlayProgram, roll: number, rand: Rand, cfg: MutateConfig): PlayProgram {
  const g = q.pass!, pp = g.perPlayer!;
  const men = pp.map((r, i) => (r ? i : -1)).filter((i) => i >= 0);
  if (roll < 0.35 && men.length) {
    const r = pp[pick(rand, men)]!, w = r.waypoints[Math.floor(rand() * r.waypoints.length)];
    if (w) { w.dx = r1(w.dx + (rand() * 2 - 1) * cfg.bendYds); w.dy = r1(Math.max(-2, w.dy + (rand() * 2 - 1) * cfg.bendYds)); }
  } else if (roll < 0.65) pp[Math.floor(rand() * pp.length)] = libRoute(rand);
  else if (roll < 0.75) g.qbSlideId = pick(rand, cfg.qbSlides);
  else if (roll < 0.85) g.fakeRunId = g.fakeRunId ? null : pick(rand, RUN_LIBRARY.filter((r) => !r.directSnap)).id;
  else { const r = [...g.reads]; const i = Math.floor(rand() * r.length), j = Math.floor(rand() * r.length); [r[i], r[j]] = [r[j]!, r[i]!]; g.reads = r; }
  g.routes = slotRoutesOf(q.formation, pp);
  g.depth = depthOf(g.routes);
  return q;
}

/** Swap one eligible's role (WR ↔ TE ↔ RB), keeping a back for runs and `minWr` receivers. */
function swapRole(rs: readonly ReceiverRole[], rand: Rand, cfg: MutateConfig, run: boolean): ReceiverRole[] {
  const out = [...rs], i = Math.floor(rand() * out.length);
  out[i] = pick(rand, (['WR', 'TE', 'RB'] as ReceiverRole[]).filter((r) => r !== out[i]));
  const wr = out.filter((r) => r === 'WR').length, rb = out.filter((r) => r === 'RB').length;
  if (wr < cfg.minWr || (run && rb < 1)) return [...rs];
  return out;
}

/** How deep a pass attacks: its deepest route's furthest point. */
export function depthOf(routes: Partial<Record<ReceiverSlot, RouteGene>>): 'short' | 'medium' | 'deep' {
  // Waypoints are offsets from where the route starts, so the deepest is the largest dy.
  let deepest = 0;
  for (const r of Object.values(routes)) for (const w of r?.waypoints ?? []) deepest = Math.max(deepest, w.dy);
  return deepest >= 18 ? 'deep' : deepest >= 8 ? 'medium' : 'short';
}

/** A cross: each slot's route (or the run's parts) from either parent, the formation from one. */
export function cross(a: PlayProgram, b: PlayProgram, rand: Rand): PlayProgram {
  const q = clone(a);
  // A new play's engine part isn't crossed: only who is on the field comes from the other parent.
  if (a.concept || b.concept) { if (rand() < 0.5 && !b.formation.spots && !a.formation.spots) q.formation = { ...q.formation, receivers: [...b.formation.receivers] }; return q; }
  if (rand() < 0.5) q.formation = clone(b).formation;
  if (q.kind === 'run' && b.run) { if (rand() < 0.5) q.run!.runId = b.run.runId; return q; }
  if (q.pass && b.pass) {
    // A cross is by slot: a designed play's own per-player routes give way to its slot routes.
    delete q.pass.perPlayer;
    for (const s of RECEIVER_SLOTS) if (rand() < 0.5) { const r = b.pass.routes[s]; if (r) q.pass.routes[s] = JSON.parse(JSON.stringify(r)) as RouteGene; else delete q.pass.routes[s]; }
    if (rand() < 0.5) q.pass.qbSlideId = b.pass.qbSlideId;
    if (rand() < 0.5) q.pass.fakeRunId = b.pass.fakeRunId;
    q.pass.depth = depthOf(q.pass.routes);
  }
  return q;
}

/** An idea from a staff's book: a cross or 1…maxEdits mutations, held to the field rule under `base` (the league's rules); null if it can't be. */
export function ideaFrom(parents: readonly PlayProgram[], rand: Rand, cfg: MutateConfig = DEFAULT_MUTATE_CONFIG, base: GameConfig = DEFAULT_GAME_CONFIG): PlayProgram | null {
  const a = pick(rand, parents);
  const mates = parents.filter((p) => p.kind === a.kind && p.id !== a.id);
  let q = mates.length && rand() < cfg.crossChance ? cross(a, pick(rand, mates), rand) : a;
  const edits = 1 + Math.floor(rand() * cfg.maxEdits);
  for (let i = 0; i < edits; i++) q = mutateOnce(q, rand, cfg, base);
  // A new play the league can't line up (a cross took its man off the field) is no idea.
  if (q.concept && !conceptLegal(q, base)) return null;
  // On the field: routes pulled back inside the sideline margin (null: no route can be, so no idea).
  return clampToField(q, base, cfg.sidelineYds ?? undefined);
}

/** What invention leans on (ingredients.ts): the league's believed ingredient worths and the staff that reads them. */
export interface IdeaLean {
  /** Each candidate's worth by its ingredients (EPA a snap; 0 = nothing believed about it). */
  value: (p: PlayProgram) => number;
  /** Ideas drawn the usual way to pick among (under 2: no lean). */
  candidates: number;
  /** The staff: its trust scales the lean, its exploration the floor (the one chooser's). */
  who: Chooser;
  adaptive?: AdaptiveConfig;
  /** An idea the staff could not use (the league's formation rules): never an option. Absent: every idea is. */
  usable?: (p: PlayProgram) => boolean;
}

/**
 * An idea, leaning toward what the film believes its ingredients earn. The staff draws `candidates` ideas exactly as
 * `ideaFrom` draws one, and picks among them through the one chooser (choose.ts): each idea's prior is its draw (all
 * equal), its value the summed worth of its ingredients. So the lean is a tilt on the existing draw: every idea is
 * one `ideaFrom` could have made (the same edits, the same field and formation rules), an idea is never less likely
 * than the chooser's exploration floor leaves it, and with nothing believed (equal values) the pick is the draw.
 *
 * The first draw decides whether there is an idea at all: when it comes out as none (off the field) or unusable, so
 * does this, as it would have without the lean, so a lean never changes how often a staff has an idea. Without
 * `lean` this is `ideaFrom`: the same draws from `rand`, the same idea.
 */
export function leanedIdea(parents: readonly PlayProgram[], rand: Rand, cfg: MutateConfig = DEFAULT_MUTATE_CONFIG, base: GameConfig = DEFAULT_GAME_CONFIG, lean?: IdeaLean): PlayProgram | null {
  const first = ideaFrom(parents, rand, cfg, base);
  if (!lean || lean.candidates < 2) return first;
  const ok = (p: PlayProgram | null): p is PlayProgram => !!p && (lean.usable?.(p) ?? true);
  if (!ok(first)) return first;
  const options = [first];
  for (let i = 1; i < lean.candidates; i++) { const q = ideaFrom(parents, rand, cfg, base); if (ok(q)) options.push(q); }
  const w = chooseWeights(options.map(() => 1), options.map(lean.value), lean.who, lean.adaptive ?? DEFAULT_ADAPTIVE_CONFIG);
  return options[pickIndex(w, rand())]!;
}
