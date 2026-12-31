/**
 * What reshaping did to each player, so it can be undone (J, 2026-12-30: "remember each player's original body and
 * ratings"). Kept in the franchise (`extra.reshaped`, no save version bump) as the difference it made to him, not a copy
 * of who he was: the years since are his own, so undoing gives back the body and ratings he would have today, grown and
 * aged. That makes a shape a place to be, not a push: into the shape he already has nothing moves, into another he goes
 * from his own body, and at the standard he is himself again. Draft classes are remembered as they arrive.
 *
 * A league bent before this was kept has no record. Its men were moved a class at a time (or everyone there at once), so
 * each class is sorted once by which explains it better, the standard or the saved shape, and the men of a class
 * already in it get the difference worked back (`adopted`). Pure.
 */
import { RATING_KEYS, type RatingKey, type Ratings } from '../../../engine/src';
import { POSITIONS, POSITION_SPECS, generateFranchise, overallOf, playerBounds, type Position } from '../../franchise';
import { deriveSeed } from '../../franchise/seeds';
import type { FranchiseState, Player, PlayerId } from '../../franchise/types';
import { MEASURES, RATING_GROUP_IDS, RATING_GROUPS, ratingScore, reshapePlayer, shapeBodyLimits, shapeRatingMax, shapeRatingMin, trimShape, type PlayerShape } from './players';

/** What a shape added to one man: the shape (an index into `ReshapeBook.shapes`), then each change it made. */
export interface ReshapeMark { s: number; h?: number; w?: number; p?: number; r?: Partial<Record<RatingKey, number>> }
/** Every man who isn't in his own body, and the shapes they were moved into (one position each). */
export interface ReshapeBook {
  shapes: PlayerShape[];
  men: Record<PlayerId, ReshapeMark>;
  /** Worked out from the men themselves, not written down as it happened (a league bent before this was kept). */
  guessed?: true;
}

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
  return { ...state, extra: { ...state.extra, [KEY]: { shapes, men, ...(b.guessed ? { guessed: true } : {}) } } };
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
  return { shapes, men: { ...b.men }, ...(b.guessed ? { guessed: true } : {}), index: (t, pos) => { const k = keyOf(t, pos); let i = at.get(k); if (i === undefined) { i = shapes.push({ [pos]: t[pos]! }) - 1; at.set(k, i); } return i; } };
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

/**
 * How a league bent before the record was kept is read (`adopted`). `smooth`: how far a body or a rating drifts from
 * where the shape put it before it stops looking like the shape's work (standard deviations: inches, pounds, points).
 * `unusual`: the share of men nothing explains (freaks), so one of them never settles a class by himself. `near`: men
 * within this many seasons of experience are the measure of what a class's ratings usually are.
 */
export const ADOPT = { smooth: { heightIn: 0.5, weightLb: 3, rating: 2 }, unusual: 1e-4, near: 2 } as const;

interface Usual { mean: number; sd: number }
/** One value of a man: the own value a shape makes it from, and how much likelier it is with the shape on than off (log odds). */
interface Reading { back: (now: number) => number; odds: (now: number, usual: Usual) => number }

/** Read a shape backwards for one measure: `image` is what it makes of each own value in `range`. */
function reading(range: readonly [number, number], smooth: number, image: (v: number) => number): Reading {
  const all = Array.from({ length: range[1] - range[0] + 1 }, (_, i) => ({ v: range[0] + i, to: image(range[0] + i) }));
  const bell = (d: number, sd: number): number => Math.exp(-((d / sd) ** 2) / 2) / sd;
  const known = new Map<string, number>();
  const memo = (k: string, f: () => number): number => { let v = known.get(k); if (v === undefined) known.set(k, v = f()); return v; };
  return {
    // The middle one, when the shape ran several own values together.
    back: (now) => memo(`${now}`, () => { const off = Math.min(...all.map((x) => Math.abs(x.to - now))), hits = all.filter((x) => Math.abs(x.to - now) === off); return hits[Math.floor((hits.length - 1) / 2)]!.v; }),
    odds: (now, u) => memo(`${now}|${u.mean}|${u.sd}`, () => {
      let on = 0, off = 0, sum = 0;
      for (const x of all) { const w = bell(x.v - u.mean, u.sd); sum += w; on += w * bell(x.to - now, smooth); off += w * bell(x.v - now, smooth); }
      return Math.log(on / sum + ADOPT.unusual) - Math.log(off / sum + ADOPT.unusual);
    }),
  };
}

/** What a rating usually is at a position by experience: a rookie as the draft makes him, anyone else as a new league's men are. */
function usualRatings(state: FranchiseState): (pos: Position, k: RatingKey, experience: number) => Usual {
  let men: Player[] | null = null;
  const known = new Map<string, Usual>();
  return (pos, k, experience) => {
    const id = `${pos}|${k}|${experience}`, had = known.get(id);
    if (had) return had;
    let u: Usual;
    if (experience === 0) { const a = ratingScore(pos, k, 0), b = ratingScore(pos, k, 1); u = { mean: -a / (b - a), sd: 1 / (b - a) }; } else {
      men ??= Object.values(generateFranchise(deriveSeed(state.seed, 'reshape-usual')).players);
      const old = Math.max(...men.map((p) => p.experience)), at = men.filter((p) => p.position === pos && p.experience > 0 && Math.abs(p.experience - Math.min(old, experience)) <= ADOPT.near), like = at.length > 1 ? at : men.filter((p) => p.position === pos);
      const mean = like.reduce((a, p) => a + p.ratings[k], 0) / like.length;
      u = { mean, sd: Math.max(1, Math.sqrt(like.reduce((a, p) => a + (p.ratings[k] - mean) ** 2, 0) / like.length)) };
    }
    known.set(id, u);
    return u;
  };
}

/** The last league read, so a page that asks at every touch reads it once. */
const readBefore = new WeakMap<FranchiseState['players'], { shape: string; book: ReshapeBook }>();

/**
 * A league bent before the record was kept: its men already in the saved shape found, and what it did to each worked
 * back. A guess (`guessed`), good where the shape is far from the standard and weaker the closer it is.
 */
function adopted(state: FranchiseState, shape: PlayerShape): ReshapeBook {
  if (!Object.keys(shape).length) return { shapes: [], men: {} };
  const text = POSITIONS.map((p) => keyOf(shape, p)).join('|'), had = readBefore.get(state.players);
  if (had?.shape === text) return had.book;
  const w = writer({ shapes: [], men: {} }), usual = usualRatings(state);
  /** Men by the season they came in, moved together or not at all; `odds`: how much likelier they are with the shape on. */
  const classes = new Map<number, { odds: number; men: { p: Player; own: Player }[] }>();
  for (const pos of POSITIONS) {
    if (!shape[pos]) continue;
    const men = Object.values(state.players).filter((p) => p.position === pos);
    if (!men.length) continue;
    const spec = POSITION_SPECS[pos], bent = shape[pos]!, any = men[0]!, S = ADOPT.smooth;
    const height = bent.heightIn && reading(OWN.heightIn, S.heightIn, (v) => reshapePlayer({ ...any, heightIn: v }, shape).heightIn);
    const weight = bent.weightLb && reading(OWN.weightLb, S.weightLb, (v) => reshapePlayer({ ...any, weightLb: v }, shape).weightLb);
    const groups = RATING_GROUP_IDS.filter((g) => bent[g]).map((g) => (RATING_GROUPS[g] as readonly RatingKey[]).map((k) => ({ k, read: reading(OWN.rating, S.rating, (v) => reshapePlayer({ ...any, ratings: { ...any.ratings, [k]: v } }, shape).ratings[k]) })));
    for (const p of men) {
      const ratings: Ratings = { ...p.ratings };
      let odds = (height?.odds(p.heightIn, spec.heightIn) ?? 0) + (weight?.odds(p.weightLb, spec.weightLb) ?? 0);
      for (const g of groups) for (const { k, read } of g) {
        ratings[k] = read.back(p.ratings[k]);
        // A group's ratings rise and fall together: they count as one.
        odds += read.odds(p.ratings[k], usual(pos, k, p.experience)) / g.length;
      }
      const own = { ...p, heightIn: height?.back(p.heightIn) ?? p.heightIn, weightLb: weight?.back(p.weightLb) ?? p.weightLb, ratings };
      own.potential = clamp(p.potential - (overallOf(pos, p.ratings) - overallOf(pos, ratings)), OWN.rating);
      const c = classes.get(p.experience) ?? { odds: 0, men: [] };
      c.odds += odds;
      c.men.push({ p, own });
      classes.set(p.experience, c);
    }
  }
  for (const c of classes.values()) if (c.odds > 0) for (const { p, own } of c.men) w.men[p.id] = markOf(own, p, w.index(shape, p.position));
  const book: ReshapeBook = { shapes: w.shapes, men: w.men, guessed: true };
  readBefore.set(state.players, { shape: text, book });
  return book;
}

/** How many men of each position are in exactly this shape. */
export function menInShape(state: FranchiseState, shape: PlayerShape): Partial<Record<Position, number>> {
  const t = trimShape(shape), b = reshapeBook(state), keys = b.shapes.map(bookKey), out: Partial<Record<Position, number>> = {};
  for (const [id, m] of Object.entries(b.men)) { const pos = state.players[id]?.position; if (pos && t[pos] && keys[m.s] === keyOf(t, pos)) out[pos] = (out[pos] ?? 0) + 1; }
  return out;
}

/** What reshaping would do to a position's men today, on average: only what clearly changes. */
export interface ReshapeRow { position: Position; players: number; moves: { measure: 'heightIn' | 'weightLb' | 'overall'; before: number; after: number }[] }

/** `reshapePlayers` tried on the men there are now, position by position (none for a position where nobody would change). */
export const reshapeEffect = (state: FranchiseState, shape: PlayerShape): ReshapeRow[] => bodyRows(state, reshapePlayers(state, shape));

/** The men whose bodies differ between the league and `next`, the same league reshaped, on average by position. */
export function bodyRows(state: FranchiseState, next: FranchiseState): ReshapeRow[] {
  const out: ReshapeRow[] = [];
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
