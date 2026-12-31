/**
 * The explorer's table: every player as one row and every attribute as a column, stored column by column (typed
 * arrays) so filters, sorts and percentiles over ~2,000 players stay well under a frame on a phone. Missing or hidden
 * numbers are `NaN` and sort last. Built once per franchise change; formula columns are added on top (`withColumns`).
 */
import { RATING_KEYS, type Ratings, type RatingKey } from '../../../engine/src';
import { DEV_CURVES, PERSONALITY_KEYS, TRAITS, type PersonalityKey } from '../config';
import { POSITIONS, type Position } from '../positions';
import { baselineOf, overallOf } from '../ratings';
import type { Player, PlayerId } from '../types';
import { rangeText } from './columns';
import { DEFAULT_EXPLORE_CONFIG, type ExploreConfig } from './config';
import { FIT_POSITIONS, learnedReps, modelFit, type Estimate, type ExploreSource, type Known } from './source';

export type ColumnGroup = 'player' | 'body' | 'ratings' | 'potential' | 'personality' | 'contract' | 'season' | 'career' | 'moves' | 'fit' | 'formula';
export type ColumnFormat = 'int' | 'dec' | 'height' | 'money' | 'round' | 'text';

export interface ColumnDef {
  /** The name used in views and formulas (case-insensitive in formulas; `short` works too). */
  id: string;
  label: string;
  /** Header text: three or four letters. */
  short: string;
  group: ColumnGroup;
  kind: 'num' | 'text';
  /** Which way is good, for colour and rank (`none`: neither, e.g. height). */
  better: 'high' | 'low' | 'none';
  format: ColumnFormat;
  /** Decimals for `dec`. */
  decimals?: number;
  /** For text columns sorted in a fixed order (positions), that order. */
  order?: readonly string[];
  /** One line of help for the column picker. */
  blurb?: string;
}

/** Group order and labels, for the column picker. */
export const COLUMN_GROUPS: readonly { id: ColumnGroup; label: string }[] = [
  { id: 'player', label: 'Player' }, { id: 'body', label: 'Measurables' }, { id: 'ratings', label: 'Ratings' },
  { id: 'potential', label: 'Potential' }, { id: 'fit', label: 'Fit by position' }, { id: 'personality', label: 'Personality' },
  { id: 'contract', label: 'Contract' }, { id: 'season', label: 'Season stats' }, { id: 'career', label: 'Career stats' },
  { id: 'moves', label: 'Moves' },
  { id: 'formula', label: 'Your formulas' },
];

export const RATING_LABELS: Record<RatingKey, readonly [label: string, short: string]> = {
  speed: ['Speed', 'SPD'], acceleration: ['Acceleration', 'ACC'], agility: ['Agility', 'AGI'], strength: ['Strength', 'STR'],
  passBlock: ['Pass block', 'PBK'], runBlock: ['Run block', 'RBK'], passRush: ['Pass rush', 'PRU'], blockShedding: ['Block shedding', 'BSH'],
  tackling: ['Tackling', 'TAK'], hands: ['Hands', 'HND'], routeRunning: ['Route running', 'RTE'], coverage: ['Coverage', 'COV'],
  awareness: ['Awareness', 'AWR'], throwPower: ['Throw power', 'THP'], throwAccuracy: ['Throw accuracy', 'THA'],
  ballSecurity: ['Ball security', 'BSC'], elusiveness: ['Elusiveness', 'ELU'], kickPower: ['Kick power', 'KPW'], kickAccuracy: ['Kick accuracy', 'KAC'], jumping: ['Jumping', 'JMP'],
};

export const PERSONALITY_LABELS: Record<PersonalityKey, readonly [string, string]> = {
  workEthic: ['Work ethic', 'WRK'], composure: ['Composure', 'CMP'], leadership: ['Leadership', 'LDR'], loyalty: ['Loyalty', 'LOY'], ambition: ['Ambition', 'AMB'],
};

export const fitColumnId = (pos: Position): string => `fit${pos}`;
/** The columns the fit model fills (lazily: see LazyColumns). */
export const FIT_IDS: readonly string[] = [...FIT_POSITIONS.map(fitColumnId), 'fitHere', 'bestPos', 'bestFit', 'fitGain'];
/** The "once he learns it" columns: his best other position with full familiarity there (filled lazily too). */
export const LEARN_IDS: readonly string[] = ['learnPos', 'learnFit', 'learnGain'];

export interface Table {
  n: number;
  year: number;
  userTeamId: string | null;
  ids: readonly PlayerId[];
  rowOf: ReadonlyMap<PlayerId, number>;
  players: readonly Player[];
  columns: readonly ColumnDef[];
  col: ReadonlyMap<string, ColumnDef>;
  /** Numeric columns (fit columns fill on first read: see LazyColumns). */
  num: ReadonlyMap<string, Float64Array>;
  /** Range ends of estimated columns (scouting): only for columns some row doesn't know exactly. */
  lo: ReadonlyMap<string, Float64Array>;
  hi: ReadonlyMap<string, Float64Array>;
  text: ReadonlyMap<string, readonly string[]>;
  /** Lower-cased names, for text search. */
  search: readonly string[];
  /** Memoised indexes (sorted orders, percentiles, set lookups). Derived from the columns only. */
  cache: Map<string, unknown>;
  cfg: ExploreConfig;
}

const ft = (inches: number): string => `${Math.floor(inches / 12)}'${inches % 12}"`;

/** A cell as text: heights in feet and inches, money in thousands as $1.2M / $850K, undrafted rounds as UDFA. */
export function formatValue(c: ColumnDef, v: number | string | undefined, cfg: ExploreConfig = DEFAULT_EXPLORE_CONFIG): string {
  if (typeof v === 'string') return v;
  if (v === undefined || Number.isNaN(v)) return '–';
  switch (c.format) {
    case 'height': return ft(Math.round(v));
    case 'money': return v >= 1000 ? `$${(v / 1000).toFixed(1)}M` : `$${Math.round(v)}K`;
    case 'round': return v >= cfg.undraftedRound ? 'UDFA' : String(Math.round(v));
    case 'dec': return v.toFixed(c.decimals ?? 1);
    default: return String(Math.round(v));
  }
}

/**
 * A column map whose expensive columns (fit at every position: ~14 fit-model runs per player) fill on first read.
 * Every map built from one table shares one `pending` list, so the work happens once, whichever map asks first.
 */
export class LazyColumns<V> extends Map<string, V> {
  constructor(readonly pending: Map<string, () => void>, entries?: Iterable<readonly [string, V]>) { super(entries ?? []); }
  override get(k: string): V | undefined {
    const fill = this.pending.get(k);
    if (fill) fill();
    return super.get(k);
  }
}

/** Fill every lazy column now (e.g. before timing, or on an idle frame). */
export function fillAll(t: Table): void {
  const pending = (t.num as LazyColumns<Float64Array>).pending;
  for (const f of new Set(pending.values())) f();
}

interface Builder {
  columns: ColumnDef[];
  num: Map<string, Float64Array>;
  lo: Map<string, Float64Array>;
  hi: Map<string, Float64Array>;
  text: Map<string, string[]>;
}

function numCol(b: Builder, n: number, def: Omit<ColumnDef, 'kind'>): Float64Array {
  const a = new Float64Array(n).fill(NaN);
  b.columns.push({ ...def, kind: 'num' });
  b.num.set(def.id, a);
  return a;
}

function textCol(b: Builder, n: number, def: Omit<ColumnDef, 'kind' | 'better' | 'format'>): string[] {
  const a = new Array<string>(n).fill('');
  b.columns.push({ ...def, kind: 'text', better: 'none', format: 'text' });
  b.text.set(def.id, a);
  return a;
}

/**
 * Fill an estimated column: the middle as the value, the range kept only if some row isn't exact. An estimate with
 * NaN ends is unknown (a prospect's rating nobody has looked at): the cell is NaN and shows blank.
 */
function estimated(b: Builder, id: string, arr: Float64Array, row: number, truth: number, est: Estimate | undefined): void {
  if (!est) { arr[row] = truth; return; }
  arr[row] = (est.lo + est.hi) / 2;
  if (est.lo === est.hi) return;
  let lo = b.lo.get(id), hi = b.hi.get(id);
  if (!lo || !hi) { lo = new Float64Array(arr.length).fill(NaN); hi = new Float64Array(arr.length).fill(NaN); b.lo.set(id, lo); b.hi.set(id, hi); }
  lo[row] = est.lo; hi[row] = est.hi;
}

/** Build the table. Pure: the same source gives the same table. */
export function buildTable(src: ExploreSource, cfg: ExploreConfig = DEFAULT_EXPLORE_CONFIG): Table {
  const players = src.players, n = players.length;
  const b: Builder = { columns: [], num: new Map(), lo: new Map(), hi: new Map(), text: new Map() };
  const name = textCol(b, n, { id: 'name', label: 'Name', short: 'Name', group: 'player' });
  const pos = textCol(b, n, { id: 'pos', label: 'Position', short: 'Pos', group: 'player', order: POSITIONS });
  const team = textCol(b, n, { id: 'team', label: 'Team', short: 'Team', group: 'player', blurb: 'FA = free agent.' });
  const age = numCol(b, n, { id: 'age', label: 'Age', short: 'Age', group: 'player', better: 'none', format: 'int' });
  const exp = numCol(b, n, { id: 'exp', label: 'Experience', short: 'Exp', group: 'player', better: 'none', format: 'int', blurb: 'Seasons in the league.' });
  const ovr = numCol(b, n, { id: 'ovr', label: 'Overall', short: 'OVR', group: 'player', better: 'high', format: 'int', blurb: 'At his listed position, on the same scale as potential.' });
  const jersey = numCol(b, n, { id: 'jersey', label: 'Jersey', short: '#', group: 'player', better: 'none', format: 'int' });
  const dYear = numCol(b, n, { id: 'draftYear', label: 'Draft year', short: 'DYr', group: 'player', better: 'none', format: 'int' });
  const dRound = numCol(b, n, { id: 'draftRound', label: 'Draft round', short: 'Rd', group: 'player', better: 'none', format: 'round', blurb: 'UDFA = undrafted.' });
  const dPick = numCol(b, n, { id: 'draftPick', label: 'Draft pick', short: 'Pk', group: 'player', better: 'none', format: 'int' });
  const dev = textCol(b, n, { id: 'dev', label: 'Development', short: 'Dev', group: 'player', order: Object.keys(DEV_CURVES) });
  const traits = textCol(b, n, { id: 'traits', label: 'Traits', short: 'Traits', group: 'player' });
  const hand = textCol(b, n, { id: 'hand', label: 'Hand / foot', short: 'Hnd', group: 'player', order: ['R', 'L'] });
  const origin = textCol(b, n, { id: 'origin', label: 'From', short: 'From', group: 'player' });
  const height = numCol(b, n, { id: 'height', label: 'Height', short: 'Ht', group: 'body', better: 'none', format: 'height', blurb: 'Inches in formulas (6\'2" = 74).' });
  const weight = numCol(b, n, { id: 'weight', label: 'Weight', short: 'Wt', group: 'body', better: 'none', format: 'int', blurb: 'Pounds.' });
  const bmi = numCol(b, n, { id: 'bmi', label: 'Body mass index', short: 'BMI', group: 'body', better: 'none', format: 'dec', decimals: 1, blurb: 'Weight for height: how dense he is.' });
  const rating = new Map<RatingKey, Float64Array>();
  for (const k of RATING_KEYS) rating.set(k, numCol(b, n, { id: k, label: RATING_LABELS[k][0], short: RATING_LABELS[k][1], group: 'ratings', better: 'high', format: 'int' }));
  const pot = numCol(b, n, { id: 'pot', label: 'Potential', short: 'POT', group: 'potential', better: 'high', format: 'int', blurb: 'The overall he can reach at his peak (as known).' });
  const upside = numCol(b, n, { id: 'upside', label: 'Upside', short: 'UP', group: 'potential', better: 'high', format: 'int', blurb: 'Potential minus overall.' });
  const fits = new Map<Position, Float64Array>();
  for (const p of FIT_POSITIONS) fits.set(p, numCol(b, n, { id: fitColumnId(p), label: `Fit at ${p}`, short: p, group: 'fit', better: 'high', format: 'int', blurb: `Fit model overall at ${p} (75 = a league-average starter there).` }));
  const fitHere = numCol(b, n, { id: 'fitHere', label: 'Fit at his position', short: 'Fit', group: 'fit', better: 'high', format: 'int', blurb: 'Fit model overall at his listed position (75 = a league-average starter).' });
  const bestPos = textCol(b, n, { id: 'bestPos', label: 'Best position', short: 'Best', group: 'fit', order: POSITIONS });
  const bestFit = numCol(b, n, { id: 'bestFit', label: 'Best fit', short: 'BFit', group: 'fit', better: 'high', format: 'int' });
  const fitGain = numCol(b, n, { id: 'fitGain', label: 'Gain from moving now', short: 'Gain', group: 'fit', better: 'high', format: 'int', blurb: 'Best fit today minus fit at his listed position (new positions start unfamiliar).' });
  const learnPos = textCol(b, n, { id: 'learnPos', label: 'Best other position, learned', short: 'Next', group: 'fit', order: POSITIONS, blurb: 'Where else he fits best once he has learned the position.' });
  const learnFit = numCol(b, n, { id: 'learnFit', label: 'Fit there, learned', short: 'NFit', group: 'fit', better: 'high', format: 'int' });
  const learnGain = numCol(b, n, { id: 'learnGain', label: 'Gain once learned', short: 'LGain', group: 'fit', better: 'high', format: 'int', blurb: 'Fit at his best other position once learned, minus fit at his own.' });

  const known: (Known | null)[] = players.map((p) => src.knowledge?.(p) ?? null);
  const anyPersonality = known.some((k) => k?.personality && Object.keys(k.personality).length > 0);
  const pers = new Map<PersonalityKey, Float64Array>();
  if (anyPersonality) for (const k of PERSONALITY_KEYS) pers.set(k, numCol(b, n, { id: k, label: PERSONALITY_LABELS[k][0], short: PERSONALITY_LABELS[k][1], group: 'personality', better: 'high', format: 'int' }));
  const anyContract = players.some((p) => p.contract);
  const salary = anyContract ? numCol(b, n, { id: 'salary', label: 'Salary this season', short: '$', group: 'contract', better: 'low', format: 'money' }) : null;
  const yearsLeft = anyContract ? numCol(b, n, { id: 'yearsLeft', label: 'Years left', short: 'Yrs', group: 'contract', better: 'none', format: 'int' }) : null;
  const totalLeft = anyContract ? numCol(b, n, { id: 'moneyLeft', label: 'Money left', short: '$Left', group: 'contract', better: 'low', format: 'money' }) : null;
  const guar = anyContract ? numCol(b, n, { id: 'guaranteed', label: 'Guaranteed', short: 'Gtd', group: 'contract', better: 'low', format: 'money' }) : null;
  const stats = src.stats ? src.stats.columns.map((c) => [c, numCol(b, n, { id: c.id, label: c.label, short: c.short, group: c.group, better: c.better, format: c.decimals ? 'dec' : 'int', decimals: c.decimals })] as const) : [];

  const fitOf = src.fit ?? modelFit;
  const knownRatings: Ratings[] = new Array<Ratings>(n);
  const search: string[] = new Array<string>(n);
  for (let i = 0; i < n; i++) {
    const p = players[i]!, k = known[i];
    name[i] = `${p.firstName} ${p.lastName}`;
    search[i] = name[i]!.toLowerCase();
    pos[i] = p.position;
    const t = src.teamOf(p.id);
    team[i] = t ? src.teamLabel(t) : (src.noTeam ?? 'FA');
    age[i] = src.year - p.birthYear;
    exp[i] = p.experience;
    jersey[i] = p.jersey;
    dYear[i] = p.draft ? p.draft.year : NaN;
    dRound[i] = p.draft ? p.draft.round : !t && src.noRound ? NaN : cfg.undraftedRound;
    dPick[i] = p.draft ? p.draft.pick : NaN;
    // Hidden truth: for a pool prospect (a knowledge provider returns a Known) the curve and traits show only where
    // that Known carries them, else blank. Personality is also hidden for rostered players with no provider; curve and
    // traits are not: no provider (rostered players, veterans) shows the truth.
    dev[i] = !k ? p.devCurve : (k.devCurve ?? '');
    traits[i] = (!k ? p.traits : (k.traits ?? [])).filter((t2) => !src.idleTraits?.has(t2)).map((t2) => TRAITS[t2].label).join(', ');
    hand[i] = p.handedness;
    origin[i] = p.origin;
    height[i] = p.heightIn;
    weight[i] = p.weightLb;
    bmi[i] = (p.weightLb / (p.heightIn * p.heightIn)) * 703;
    const kr = {} as Ratings;
    for (const key of RATING_KEYS) {
      const arr = rating.get(key)!;
      estimated(b, key, arr, i, p.ratings[key], k?.ratings?.[key]);
      // Unknown: what anyone assumes, the position's typical player (fits and overall need a number).
      kr[key] = Number.isNaN(arr[i]!) ? baselineOf(p.position, key) : arr[i]!;
    }
    knownRatings[i] = kr;
    estimated(b, 'pot', pot, i, p.potential, k?.potential);
    // Overall: from the known ratings, or the knowledge's own estimate when it has one (a prospect's, as a range).
    if (k?.overall) estimated(b, 'ovr', ovr, i, overallOf(p.position, kr), k.overall);
    else ovr[i] = overallOf(p.position, kr);
    const o = ovr[i]!;
    upside[i] = pot[i]! - o;
    for (const [key, arr] of pers) { const e = k?.personality?.[key]; if (e) estimated(b, key, arr, i, (e.lo + e.hi) / 2, e); }
    const c = p.contract;
    if (c && salary && yearsLeft && totalLeft && guar) {
      const at = src.year - c.startYear;
      salary[i] = c.salaries[at] ?? NaN;
      yearsLeft[i] = Math.max(0, c.salaries.length - Math.max(0, at));
      totalLeft[i] = c.salaries.slice(Math.max(0, at)).reduce((s, v) => s + v, 0);
      guar[i] = c.guaranteed;
    }
    if (stats.length) {
      const st = src.stats!.get(p.id);
      if (st) for (const [sc, arr] of stats) { const v = st[sc.id]; if (typeof v === 'number') arr[i] = v; }
    }
  }
  const pending = new Map<string, () => void>();
  const fillFits = (): void => {
    if (!pending.has(FIT_IDS[0]!)) return;
    for (const id of FIT_IDS) pending.delete(id);
    for (let i = 0; i < n; i++) {
      const p = players[i]!, kr = knownRatings[i]!;
      let best: Position = p.position, bestV = -Infinity;
      for (const fp of FIT_POSITIONS) {
        const v = fitOf(p, fp, kr);
        fits.get(fp)![i] = v;
        if (v > bestV) { bestV = v; best = fp; }
      }
      bestPos[i] = best;
      bestFit[i] = bestV;
      fitHere[i] = fits.get(p.position)![i]!;
      fitGain[i] = bestV - fitHere[i]!;
    }
  };
  const fillLearned = (): void => {
    if (!pending.has(LEARN_IDS[0]!)) return;
    for (const id of LEARN_IDS) pending.delete(id);
    fillFits();
    for (let i = 0; i < n; i++) {
      const p = players[i]!, kr = knownRatings[i]!;
      let best: Position | null = null, bestV = -Infinity;
      for (const fp of FIT_POSITIONS) {
        if (fp === p.position) continue;
        const v = fitOf(p, fp, kr, learnedReps(fp));
        if (v > bestV) { bestV = v; best = fp; }
      }
      learnPos[i] = best ?? '';
      learnFit[i] = bestV;
      learnGain[i] = bestV - fitHere[i]!;
    }
  };
  for (const id of FIT_IDS) pending.set(id, fillFits);
  for (const id of LEARN_IDS) pending.set(id, fillLearned);
  const ids = players.map((p) => p.id);
  return {
    n, year: src.year, userTeamId: src.userTeamId === null ? null : src.teamLabel(src.userTeamId), ids, rowOf: new Map(ids.map((id, i) => [id, i])), players,
    columns: b.columns, col: new Map(b.columns.map((c) => [c.id, c])), num: new LazyColumns(pending, b.num), lo: b.lo, hi: b.hi,
    text: new LazyColumns(pending, b.text), search, cache: new Map(), cfg,
  };
}

/** A table with extra numeric columns (formula columns). Shares the base columns; caches for the new ones start empty. */
export function withColumns(t: Table, extra: readonly { def: ColumnDef; values: Float64Array }[]): Table {
  if (!extra.length) return t;
  const keep = new Set(extra.map((e) => e.def.id));
  const columns = [...t.columns.filter((c) => !keep.has(c.id)), ...extra.map((e) => e.def)];
  const num = new LazyColumns((t.num as LazyColumns<Float64Array>).pending, t.num);
  for (const e of extra) num.set(e.def.id, e.values);
  const cache = new Map<string, unknown>();
  for (const [k, v] of t.cache) if (!k.startsWith('view|') && ![...keep].some((id) => k.includes(`|${id}|`))) cache.set(k, v);
  return { ...t, columns, col: new Map(columns.map((c) => [c.id, c])), num: num as ReadonlyMap<string, Float64Array>, cache };
}

/** A cell's raw value: a number (NaN when missing) or text. */
export function cell(t: Table, colId: string, row: number): number | string | undefined {
  const a = t.num.get(colId);
  if (a) return a[row];
  return t.text.get(colId)?.[row];
}

/**
 * A cell as shown: estimated columns as a range ("62–74") when not known exactly, one number when known, blank when
 * unknown (an estimated column's NaN).
 */
export function display(t: Table, colId: string, row: number): string {
  const c = t.col.get(colId);
  if (!c) return '';
  const lo = t.lo.get(colId)?.[row], hi = t.hi.get(colId)?.[row];
  if (lo !== undefined && hi !== undefined) {
    const v = cell(t, colId, row);
    if (typeof v === 'number' && Number.isNaN(v)) return '';
    if (!Number.isNaN(lo) && lo !== hi) return rangeText(lo, hi, (x) => formatValue(c, x, t.cfg));
  }
  return formatValue(c, cell(t, colId, row), t.cfg);
}

/** His ratings as the user knows them (the middle of each range; an unknown one as his position's typical player). */
export function knownRatings(t: Table, row: number): Ratings {
  const p = t.players[row]!, r = {} as Ratings;
  for (const k of RATING_KEYS) { const v = t.num.get(k)![row]!; r[k] = Number.isNaN(v) ? baselineOf(p.position, k) : v; }
  return r;
}
