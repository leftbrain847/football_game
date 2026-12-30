/**
 * What reshaping did to each player, so it can be undone (J, 2026-12-30: "remember each player's original body and
 * ratings"). Kept in the franchise (`extra.reshaped`, no save version bump) as the difference it made to him, not a copy
 * of who he was: the years since are his own, so undoing gives back the body and ratings he would have today, grown and
 * aged. That makes a shape a place to be, not a push: into the shape he already has nothing moves, into another he goes
 * from his own body, and at the standard he is himself again. Draft classes are remembered as they arrive.
 *
 * A league bent before this was kept has no record. Its men were moved a class at a time (or everyone there at once), so
 * each class is sorted once by which fits it better, the standard or the saved shape, and the men of a class
 * already in it get the difference worked back (`adopted`). Pure.
 */
import { RATING_KEYS, type RatingKey, type Ratings } from '../../../engine/src';
import { POSITIONS, POSITION_SPECS, overallOf, playerBounds, type Position } from '../../franchise';
import type { FranchiseState, Player, PlayerId } from '../../franchise/types';
import type { Dist } from './dist';
import { MEASURES, RATING_GROUP_IDS, RATING_GROUPS, ratingScore, reshapePlayer, shapeBodyLimits, shapeRatingMax, shapeRatingMin, trimShape, type PlayerShape } from './players';

/** What a shape added to one man: the shape (an index into `ReshapeBook.shapes`), then each change it made. */
export interface ReshapeMark { s: number; h?: number; w?: number; p?: number; r?: Partial<Record<RatingKey, number>> }
/** Every man who isn't in his own body, and the shapes they were moved into (one position each). */
export interface ReshapeBook { shapes: PlayerShape[]; men: Record<PlayerId, ReshapeMark> }

const KEY = 'reshaped';
const OWN = playerBounds(false);
const clamp = (v: number, [lo, hi]: readonly [number, number]): number => Math.min(hi, Math.max(lo, v));
const savedShape = (state: FranchiseState): PlayerShape => trimShape((state.extra?.['sandbox'] as { players?: PlayerShape } | undefined)?.players ?? {});

/** A position's part of a trimmed shape as text: equal text, equal shape. */
const keyOf = (shape: PlayerShape, pos: Position): string => {
  const ms = shape[pos];
  return ms ? `${pos}:${MEASURES.flatMap((m) => { const d = ms[m]; return d ? [`${m}=${[d.median, d.p25, d.p75, d.min, d.max].join(',')}`] : []; }).join(';')}` : '';
};
const bookKey = (s: PlayerShape): string => { const pos = POSITIONS.find((p) => s[p]); return pos ? keyOf(s, pos) : ''; };

const markOf = (own: Player, now: Player, s: number): ReshapeMark => {
  const r: Partial<Record<RatingKey, number>> = {};
  for (const k of RATING_KEYS) if (now.ratings[k] !== own.ratings[k]) r[k] = now.ratings[k] - own.ratings[k];
  const h = now.heightIn - own.heightIn, w = now.weightLb - own.weightLb, p = now.potential - own.potential;
  return { s, ...(h ? { h } : {}), ...(w ? { w } : {}), ...(p ? { p } : {}), ...(Object.keys(r).length ? { r } : {}) };
};

/** The man in his own body: what the shape added taken off again. */
function ownBody(p: Player, m: ReshapeMark): Player {
  const ratings: Ratings = { ...p.ratings };
  for (const [k, d] of Object.entries(m.r ?? {}) as [RatingKey, number][]) ratings[k] = clamp(ratings[k] - d, OWN.rating);
  return { ...p, heightIn: clamp(p.heightIn - (m.h ?? 0), OWN.heightIn), weightLb: clamp(p.weightLb - (m.w ?? 0), OWN.weightLb), ratings, potential: clamp(p.potential - (m.p ?? 0), OWN.rating) };
}

function saved(state: FranchiseState): ReshapeBook | null {
  const b = state.extra?.[KEY] as Partial<ReshapeBook> | null | undefined;
  return b && Array.isArray(b.shapes) && typeof b.men === 'object' && b.men ? (b as ReshapeBook) : null;
}

/** Who is in a shape now, and what it did to him (worked out for a league bent before this was kept). */
export const reshapeBook = (state: FranchiseState): ReshapeBook => saved(state) ?? adopted(state, savedShape(state));

function withBook(state: FranchiseState, b: ReshapeBook): FranchiseState {
  // The shapes still worn, renumbered: a league reshaped often keeps only what its men are in.
  const shapes: PlayerShape[] = [], at = new Map<number, number>(), men: ReshapeBook['men'] = {};
  for (const [id, m] of Object.entries(b.men)) {
    if (!state.players[id]) continue;
    let s = at.get(m.s);
    if (s === undefined) { s = shapes.push(b.shapes[m.s]!) - 1; at.set(m.s, s); }
    men[id] = s === m.s ? m : { ...m, s };
  }
  return { ...state, extra: { ...state.extra, [KEY]: { shapes, men } } };
}

/** The franchise with its record written down before its shapes change; nobody bent and none kept: as it is. */
export const remembered = (state: FranchiseState): FranchiseState => (saved(state) || !Object.keys(savedShape(state)).length ? state : withBook(state, reshapeBook(state)));

/** The record kept only while it says something: shapes are set, or somebody is in one. */
export function tidyBook(state: FranchiseState): FranchiseState {
  const b = saved(state), bent = Object.keys(savedShape(state)).length > 0;
  if (b ? bent || Object.keys(b.men).length : !bent) return state;
  if (!b) return withBook(state, { shapes: [], men: {} });
  const { [KEY]: _, ...extra } = state.extra ?? {};
  return { ...state, extra };
}

/** Men gone from the league forgotten. */
export const forgetReshaped = (state: FranchiseState): FranchiseState => { const b = saved(state); return b && Object.keys(b.men).some((id) => !state.players[id]) ? withBook(state, b) : state; };

/** Men who arrived in the shape (a draft class: `own` as the generator made them) put on the record. */
export function rememberArrivals(state: FranchiseState, own: Readonly<Record<PlayerId, Player>>, shape: PlayerShape): FranchiseState {
  const b = reshapeBook(state), t = trimShape(shape), w = writer(b);
  for (const [id, was] of Object.entries(own)) { const now = state.players[id]; if (now && t[now.position]) w.men[id] = markOf(was, now, w.index(t, now.position)); }
  return withBook(state, w);
}

const writer = (b: ReshapeBook): ReshapeBook & { index: (t: PlayerShape, pos: Position) => number } => {
  const shapes = [...b.shapes], at = new Map(shapes.map((s, i) => [bookKey(s), i] as const));
  return { shapes, men: { ...b.men }, index: (t, pos) => { const k = keyOf(t, pos); let i = at.get(k); if (i === undefined) { i = shapes.push({ [pos]: t[pos]! }) - 1; at.set(k, i); } return i; } };
};

/** Every player (or those in `ids`) in the shape, each from his own body: the same shape again moves nobody, the standard brings everyone back. */
export function reshapePlayers(state: FranchiseState, shape: PlayerShape, ids: readonly PlayerId[] = Object.keys(state.players)): FranchiseState {
  const t = trimShape(shape), b = reshapeBook(state), keys = b.shapes.map(bookKey), w = writer(b), players = { ...state.players };
  let moved = false;
  for (const id of ids) {
    const p = players[id], m = b.men[id];
    if (!p || (m ? keys[m.s] : '') === keyOf(t, p.position)) continue;
    const own = m ? ownBody(p, m) : p, now = reshapePlayer(own, t);
    players[id] = now;
    if (t[p.position]) w.men[id] = markOf(own, now, w.index(t, p.position)); else delete w.men[id];
    moved = true;
  }
  return moved ? withBook({ ...state, players }, w) : state;
}

/** How far a man's body and ratings may grow: the league's own limits, and those of the shape he is in (his shape may be older than the league's). */
export function reshapedLimits(state: FranchiseState): (id: PlayerId) => { weightLb: [number, number]; ratingMax: number; ratingMin: number } | null {
  const b = saved(state);
  if (!b) return () => null;
  const lim = b.shapes.map((s) => ({ weightLb: shapeBodyLimits(s).weightLb, ratingMax: shapeRatingMax(s), ratingMin: shapeRatingMin(s) }));
  return (id) => { const m = b.men[id]; return m ? lim[m.s]! : null; };
}

/** Which own value a shape turned into `now` (the nearest to the position's usual one when several did). */
type Back = (now: number) => number;

/** A league bent before the record was kept: its men already in the saved shape found, and what it did to each worked back. */
function adopted(state: FranchiseState, shape: PlayerShape): ReshapeBook {
  const w = writer({ shapes: [], men: {} });
  /** Men by the season they came in; `fits`: how much less unusual they would be with the shape taken off. */
  const classes = new Map<number, { fits: number; men: { p: Player; own: Player }[] }>();
  for (const pos of POSITIONS) {
    if (!shape[pos]) continue;
    const men = Object.values(state.players).filter((p) => p.position === pos);
    if (!men.length) continue;
    const spec = POSITION_SPECS[pos], bent = shape[pos]!, any = men[0]!;
    const back = (range: readonly [number, number], usual: number, image: (v: number) => number): Back => {
      const all = Array.from({ length: range[1] - range[0] + 1 }, (_, i) => ({ v: range[0] + i, to: image(range[0] + i) })).sort((a, b) => Math.abs(a.v - usual) - Math.abs(b.v - usual));
      const known = new Map<number, number>();
      return (now) => { let v = known.get(now); if (v === undefined) { let best = all[0]!; for (const x of all) if (Math.abs(x.to - now) < Math.abs(best.to - now)) best = x; known.set(now, v = best.v); } return v; };
    };
    const height = bent.heightIn && back(OWN.heightIn, spec.heightIn.mean, (v) => reshapePlayer({ ...any, heightIn: v }, shape).heightIn);
    const weight = bent.weightLb && back(OWN.weightLb, spec.weightLb.mean, (v) => reshapePlayer({ ...any, weightLb: v }, shape).weightLb);
    const groups = RATING_GROUP_IDS.filter((g) => bent[g] as Dist | undefined).map((g) => RATING_GROUPS[g] as readonly RatingKey[]);
    const keys = new Map(groups.flat().map((k) => [k, back(OWN.rating, usualRating(pos, k), (v) => reshapePlayer({ ...any, ratings: { ...any.ratings, [k]: v } }, shape).ratings[k])] as const));
    /** How unusual a man is for his position in today's league: 0 is the middle. */
    const odd = (p: Player): number => (height ? ((p.heightIn - spec.heightIn.mean) / spec.heightIn.sd) ** 2 : 0) + (weight ? ((p.weightLb - spec.weightLb.mean) / spec.weightLb.sd) ** 2 : 0)
      + groups.reduce((a, g) => a + g.reduce((x, k) => x + ratingScore(pos, k, p.ratings[k]) ** 2, 0) / g.length, 0);
    for (const p of men) {
      const ratings: Ratings = { ...p.ratings };
      for (const [k, f] of keys) ratings[k] = f(ratings[k]);
      const own = { ...p, heightIn: height ? height(p.heightIn) : p.heightIn, weightLb: weight ? weight(p.weightLb) : p.weightLb, ratings };
      own.potential = clamp(p.potential - (overallOf(pos, p.ratings) - overallOf(pos, ratings)), OWN.rating);
      const c = classes.get(p.experience) ?? { fits: 0, men: [] };
      c.fits += odd(p) - odd(own);
      c.men.push({ p, own });
      classes.set(p.experience, c);
    }
  }
  for (const c of classes.values()) {
    if (c.fits > 0) for (const { p, own } of c.men) w.men[p.id] = markOf(own, p, w.index(shape, p.position));
  }
  return { shapes: w.shapes, men: w.men };
}

/** The rating of middling men at a position, by `ratingScore`. */
const usualRating = (pos: Position, k: RatingKey): number => { const a = ratingScore(pos, k, 0), b = ratingScore(pos, k, 1); return -a / (b - a); };

/** How many men of each position are in exactly this shape. */
export function menInShape(state: FranchiseState, shape: PlayerShape): Partial<Record<Position, number>> {
  const t = trimShape(shape), b = reshapeBook(state), keys = b.shapes.map(bookKey), out: Partial<Record<Position, number>> = {};
  for (const [id, m] of Object.entries(b.men)) { const pos = state.players[id]?.position; if (pos && t[pos] && keys[m.s] === keyOf(t, pos)) out[pos] = (out[pos] ?? 0) + 1; }
  return out;
}

/** What reshaping would do to a position's men today, on average: only what clearly changes. */
export interface ReshapeRow { position: Position; players: number; moves: { measure: 'heightIn' | 'weightLb' | 'overall'; before: number; after: number }[] }

/** `reshapePlayers` tried on the men there are now, position by position (none for a position where nobody would change). */
export function reshapeEffect(state: FranchiseState, shape: PlayerShape): ReshapeRow[] {
  const next = reshapePlayers(state, shape), out: ReshapeRow[] = [];
  // Men on a roster, or (rosters empty before a full draft) everyone.
  const signed = Object.values(state.rosters).flatMap((r) => [...r.active, ...r.practice, ...r.reserve]), ids = signed.length ? signed : Object.keys(state.players);
  const mean = (ps: readonly Player[], f: (p: Player) => number): number => ps.reduce((a, p) => a + f(p), 0) / ps.length;
  for (const position of POSITIONS) {
    const men = ids.filter((id) => state.players[id]?.position === position && next.players[id] !== state.players[id]);
    if (!men.length) continue;
    const was = men.map((id) => state.players[id]!), now = men.map((id) => next.players[id]!);
    const moves = ([['weightLb', (p) => p.weightLb], ['heightIn', (p) => p.heightIn], ['overall', (p) => overallOf(p.position, p.ratings)]] as const satisfies readonly (readonly [string, (p: Player) => number])[])
      .map(([measure, f]) => ({ measure, before: mean(was, f), after: mean(now, f) })).filter((m) => Math.round(m.before) !== Math.round(m.after));
    if (moves.length) out.push({ position, players: men.length, moves });
  }
  return out;
}
