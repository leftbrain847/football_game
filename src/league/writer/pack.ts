/**
 * A year of the writer's work, packed small: its facts and what was printed. A fact as JSON says the same things over
 * and over (a man's name, age and how he came on every line about him; the city beside the team's id); packed, each is
 * said once a year and left out wherever it can be worked out again. Unpacking gives the very same facts back, keys in
 * the same order: whatever doesn't follow the pattern is simply stored, so no change to a fact's data can break it.
 *
 * A year is complete in itself and never changes once it is over but for one trim (./store.ts), so a season's snapshot
 * (../store/snapcodec.ts, which stores a part it has seen before only once) doesn't store the whole past again. Pure.
 */
import type { PlayerId, TeamId } from '../../franchise/types';
import type { Column, Fact, Item, When } from './types';

/** What is the same in every fact about a man in one year, in the order of `MAN_KEYS` (null: not said). */
export type Man = (string | number | null)[];
/**
 * A fact: which shape, its week, its weight, the rest of its id (0: none), who it is about, then the values the shape
 * says are stored. */
export type FactRow = [number, number, number, string | 0, ...(string | number)[]];

export interface PackedFacts {
  year: number;
  team: TeamId;
  men: Record<PlayerId, Man>;
  /** City by team id, as it was called that year. */
  cities: Record<TeamId, string>;
  /** A kind, then its data's keys in order, each behind a mark that says how its value is kept (`MARK`), a space between. */
  shapes: string[];
  rows: FactRow[];
}

/** `value` stored as it is; `flag` a yes or no, stored 1 or 0; `man` worked out from who he is; `city` from the team id in the key before `Name`. */
const MARK = { value: ':', flag: '?', man: '=', city: '@' } as const;

export const emptyFacts = (year: number, team: TeamId): PackedFacts => ({ year, team, men: {}, cities: {}, shapes: [], rows: [] });

/** What a fact of `year` would say of a man with this record. */
function said(m: Man, key: string, year: number): string | number | undefined {
  if (key === 'age') return m[BORN] == null ? undefined : year - Number(m[BORN]);
  if (key === 'seasons') return m[JOINED] == null ? undefined : Math.max(0, year - Number(m[JOINED]));
  const at = key === 'born' ? -1 : MAN_KEYS.indexOf(key);
  return at < 0 ? undefined : m[at] ?? undefined;
}
/** Stored by place: a new key goes on the end. */
const MAN_KEYS: readonly string[] = ['name', 'pos', 'born', 'how', 'joined', 'round', 'pick'];
const BORN = MAN_KEYS.indexOf('born'), JOINED = MAN_KEYS.indexOf('joined');
/** The name a year's facts give a man. */
export const nameIn = (p: PackedFacts, id: PlayerId): string | undefined => { const n = p.men[id]?.[0]; return typeof n === 'string' ? n : undefined; };

/** A man's record from the first fact that names him. */
function manOf(f: Fact): Man | null {
  if (typeof f.data['name'] !== 'string') return null;
  const age = f.data['age'], m = MAN_KEYS.map((k, i) => { const v = f.data[k]; return i === BORN ? (typeof age === 'number' ? f.when.year - age : null) : typeof v === 'string' || typeof v === 'number' ? v : null; });
  while (m[m.length - 1] === null) m.pop();
  return m;
}

const stem = (team: TeamId, when: When, kind: string, first: PlayerId | undefined): string => `${team}.${when.year}.${when.week}.${kind}${first ? `.${first}` : ''}`;

/** The year with these facts added, in order. Every one must be this team's and this year's. */
export function packFacts(p: PackedFacts, facts: readonly Fact[]): PackedFacts {
  if (!facts.length) return p;
  const men = { ...p.men }, cities = { ...p.cities }, shapes = [...p.shapes], rows = [...p.rows];
  const ids = new Map(shapes.map((s, i) => [s, i] as const));
  for (const f of facts) {
    if (f.when.year !== p.year || f.team !== p.team) throw new Error(`fact ${f.id} is not ${p.team}'s ${p.year}`);
    const first = f.players[0];
    if (first !== undefined && !men[first]) { const m = manOf(f); if (m) men[first] = m; }
    const m = first === undefined ? undefined : men[first], shape = [f.kind], values: (string | number)[] = [];
    for (const [k, v] of Object.entries(f.data)) {
      const of = k.endsWith('Name') ? f.data[k.slice(0, -4)] : undefined;
      if (typeof of === 'string' && typeof v === 'string') cities[of] ??= v;
      if (m && said(m, k, f.when.year) === v) shape.push(MARK.man + k);
      else if (typeof of === 'string' && cities[of] === v) shape.push(MARK.city + k);
      else if (typeof v === 'boolean') { shape.push(MARK.flag + k); values.push(v ? 1 : 0); }
      else { shape.push(MARK.value + k); values.push(v); }
    }
    const key = shape.join(' ');
    let at = ids.get(key);
    if (at === undefined) {
      if (shape.some((x) => x.includes(' '))) throw new Error(`fact ${f.id}: a kind or a key has a space in it`);
      at = shapes.push(key) - 1;
      ids.set(key, at);
    }
    const usual = stem(f.team, f.when, f.kind, first);
    // An id that isn't built the usual way is kept whole, behind a mark no usual one starts with.
    const rest = f.id.startsWith(`${usual}.`) ? f.id.slice(usual.length + 1) : '#';
    rows.push([at, f.when.week, f.weight, f.id === usual ? 0 : rest.startsWith('#') ? `#${f.id}` : rest, f.players.join(' '), ...values]);
  }
  return { ...p, men, cities, shapes, rows };
}

function unpackRow(p: PackedFacts, r: FactRow): Fact {
  const [at, week, weight, tail, who, ...values] = r as [number, number, number, string | 0, string, ...(string | number)[]];
  const [kind, ...keys] = p.shapes[at]!.split(' ') as [string, ...string[]], players = who ? who.split(' ') : [], first = players[0], when = { year: p.year, week };
  const m = first === undefined ? undefined : p.men[first], data: Record<string, string | number | boolean> = {};
  let n = 0;
  for (const x of keys) {
    const mark = x[0], k = x.slice(1);
    if (mark === MARK.man) data[k] = said(m!, k, p.year)!;
    else if (mark === MARK.city) data[k] = p.cities[String(data[k.slice(0, -4)])]!;
    else { const v = values[n++]!; data[k] = mark === MARK.flag ? v === 1 : v; }
  }
  const usual = stem(p.team, when, kind, first);
  return { id: tail === 0 ? usual : tail.startsWith('#') ? tail.slice(1) : `${usual}.${tail}`, when, kind, team: p.team, players, data, weight };
}

const opened = new WeakMap<PackedFacts, readonly Fact[]>();
/** The year's facts, as they were put in. Unpacked once while the year stands as it is. */
export function unpackFacts(p: PackedFacts): readonly Fact[] {
  let out = opened.get(p);
  if (!out) { out = p.rows.map((r) => unpackRow(p, r)); opened.set(p, out); }
  return out;
}

/** The year with only the facts `keep` says yes to, and only the men, cities and shapes those need. */
export function trimFacts(p: PackedFacts, keep: (f: Fact) => boolean): PackedFacts {
  const left = unpackFacts(p).filter(keep);
  return left.length === p.rows.length ? p : packFacts(emptyFacts(p.year, p.team), left);
}

// --- what was printed ---------------------------------------------------------------------------------------------------

/** An item: its words, the facts it stands on (a row of the same year by number, else the id), who it names when that isn't simply who its facts name, its thread and its take. */
export type PackedItem = [string, (number | string)[], string | 0, string?, string?];
/** A column: its week, the headline, the items. The words are kept as they were printed: that is what a take is held to. */
export type PackedColumn = [number, ...PackedItem[]];

export function packColumn(c: Column, facts: PackedFacts): PackedColumn {
  const at = new Map(unpackFacts(facts).map((f, i) => [f.id, i] as const));
  return [c.when.week, ...[c.headline, ...c.items].map((i): PackedItem => {
    const refs = i.facts.map((id) => at.get(id) ?? id), who = i.players.join(' ');
    const out: PackedItem = [i.text, refs, who === named(refs, facts) ? 0 : who];
    if (i.thread !== undefined || i.take !== undefined) out.push(i.thread ?? '');
    if (i.take !== undefined) out.push(i.take);
    return out;
  })];
}

/** Everyone the facts of this year name, once each, in order. */
function named(refs: readonly (number | string)[], facts: PackedFacts): string {
  const all = unpackFacts(facts);
  return [...new Set(refs.flatMap((r) => (typeof r === 'number' ? all[r]?.players ?? [] : [])))].join(' ');
}

export function unpackColumn(c: PackedColumn, facts: PackedFacts): Column {
  const all = unpackFacts(facts), [week, ...items] = c;
  const [headline, ...rest] = items.map(([text, refs, who, thread, take]): Item => {
    const names = who === 0 ? named(refs, facts) : who;
    return { text, facts: refs.map((r) => (typeof r === 'number' ? all[r]!.id : r)), ...(thread ? { thread } : {}), ...(take !== undefined ? { take } : {}), players: names ? names.split(' ') : [] };
  });
  return { when: { year: facts.year, week }, headline: headline!, items: rest };
}
