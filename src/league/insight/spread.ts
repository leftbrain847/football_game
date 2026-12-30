/**
 * What became of a play you drew (docs/decisions/your_play_spreads.md): the teams that took it, in order; the plays they
 * grew from it and what each changed; what it made for you and for them; and which defense, and which call, has stopped
 * it. Counted from the staffs' books, the lore, the copy graph and the season indexes. Where the record can't say, this
 * says so (`unsure`, `sure: false`), never a guess. Reports only: nothing here is read by a staff or a game. Pure.
 */
import type { DesignBook } from '../designs';
import { findId, type Dictionary, type SeasonIndex, type SeasonRollup } from '../warehouse';
import { copyGraph } from '../warehouse';
import type { AdaptState } from '../adapt/learn';
<<<<<<< HEAD
import type { BookEntry } from '../adapt/staff';
=======
>>>>>>> origin/main
import { DEFAULT_SPREAD_CONFIG, type SpreadConfig } from '../spread_config';
import { playChanges } from './play_changes';
import type { Vocabulary } from './source';
import { WHAT_CHANGED_CONFIG, type ChangeLine } from './what_changed';

/** A team that took the play for its own book. */
export interface Taker {
  team: string;
  /** The first season it is known to have had it: the season it joined the book, or its first snap of it. */
  season: number;
  /** Its first snap of it (season and week, the first is 1), or null: none on record that is surely its own copy's. */
  firstRun: { season: number; week: number } | null;
  /** The team it copied it from, while its book still says. */
  from: string | null;
  /** Still in its book. */
  still: boolean;
}

/** A play grown from yours, straight from it or through another. */
export interface Grown {
  id: string;
  name: string;
  /** The play it grew from (yours, or one of these). */
  parent: string;
  /** Steps from yours: 1 = straight from it. */
  steps: number;
  by: string | null;
  born: number;
  died: number | null;
  /** Teams with it in their book now, and the most at once. */
  teams: number;
  peakTeams: number;
  /** What is different from the play it grew from, in words. */
  changes: string[];
}

export interface PlaySpread {
  id: string;
  /** Teams you gave it to (a team that had copied it before you did is a taker). */
  gave: string[];
  /** Teams that took it: the first to run it first, then those with no snap of it on record. */
  takers: Taker[];
  /** Teams that ran it once and no longer have it, where the save doesn't say whether you gave it to them or they took it. */
  unsure: string[];
  /** No team in `unsure` ran it before the first taker did: the first is surely the first. */
  firstSure: boolean;
  /** Every play grown from it, nearest first, then oldest. */
  grown: Grown[];
}

/** The story's names and dates for a play you drew; null when the league doesn't have it as yours. */
export function playSpread(id: string, adapt: Pick<AdaptState, 'staffs' | 'lore'> | null, designs: Pick<DesignBook, 'given'>, rollups: readonly SeasonRollup[]): PlaySpread | null {
  const me = adapt?.lore[id];
  if (!adapt || !me?.user) return null;
  const rec = designs.given?.[id], whole = !!rec?.whole;
<<<<<<< HEAD
  // Giving a play to a team that had copied it leaves `from` on its entry (older saves: a second entry).
  const entry = (is: (e: BookEntry) => boolean) => new Map(Object.values(adapt.staffs).flatMap((s) => { const e = s.book.find((x) => x.program.id === id && is(x)); return e ? [[s.teamId, e] as const] : []; }));
  const copied = entry((e) => e.origin === 'copied' || !!e.from), held = entry((e) => e.origin === 'user');
=======
  // Giving a play to a team that had copied it leaves both entries in its book.
  const entry = (origin: 'user' | 'copied') => new Map(Object.values(adapt.staffs).flatMap((s) => { const e = s.book.find((x) => x.program.id === id && x.origin === origin); return e ? [[s.teamId, e] as const] : []; }));
  const copied = entry('copied'), held = entry('user');
>>>>>>> origin/main
  const g = copyGraph(rollups).find((x) => x.program === `p:${id}`);
  const runs = new Map((g ? [g.first, ...g.adopters] : []).map((e, i) => [e.team, { season: e.season, week: e.week, order: i }]));
  const gave: string[] = [], takers: (Taker & { order: number })[] = [], unsure: string[] = [];
  for (const t of [...new Set([...runs.keys(), ...copied.keys(), ...held.keys(), ...Object.keys(rec?.teams ?? {})])].sort()) {
    const c = copied.get(t), r = runs.get(t), at = rec?.teams[t];
    // It ran the play before the first giving on record, but the list isn't whole: an earlier giving may be missing.
    if (!whole && !c && r && at !== undefined && r.season < at && t !== me.by) { unsure.push(t); continue; }
    // Yours to it, unless it had its own before: a copy older than the giving, or a snap of it in an earlier season.
    if ((at !== undefined || held.has(t)) && !(c && (at === undefined || c.since <= at)) && !(whole && r && at !== undefined && r.season < at)) { gave.push(t); continue; }
    // Gone from its book, and the save has no whole list of the teams you gave it to: it may have been one of them.
    if (!c && !whole) { unsure.push(t); continue; }
    // A snap from before the copy it holds may be from a time you had given it the play.
    const own = r && (whole || !c || r.season >= c.since) ? r : undefined;
    const season = Math.min(c?.since ?? Infinity, own?.season ?? Infinity);
    takers.push({ team: t, season, firstRun: own ? { season: own.season, week: own.week } : null, from: c?.from && c.since === season ? c.from : null, still: !!c || held.has(t), order: own?.order ?? Infinity });
  }
  takers.sort((a, b) => (a.order === b.order ? a.season - b.season : a.order - b.order) || (a.team < b.team ? -1 : 1));
  const first = takers[0]?.order ?? Infinity, firstSure = unsure.every((t) => (runs.get(t)?.order ?? Infinity) > first);
  return { id, firstSure, gave, takers: takers.map(({ order: _o, ...t }) => t), unsure, grown: grownFrom(id, adapt.lore) };
}

/** The What changed line for a span: the play you drew that the most other teams ran for the first time in it (null: none did). */
export function spreadLine(adapt: Pick<AdaptState, 'staffs' | 'lore'> | null, designs: Pick<DesignBook, 'given'>, rollups: readonly SeasonRollup[], span: { from: number; to: number }, vocab: Pick<Vocabulary, 'team'>): ChangeLine | null {
  let best: { id: string; teams: string[] } | null = null;
  for (const id of Object.keys(adapt?.lore ?? {}).filter((k) => adapt!.lore[k]!.user && rollups.some((r) => r.season >= span.from && r.season <= span.to && r.programTeams[`p:${k}`])).sort()) {
    const teams = playSpread(id, adapt, designs, rollups)!.takers.filter((t) => t.firstRun && t.firstRun.season >= span.from && t.firstRun.season <= span.to).map((t) => t.team);
    if (teams.length > (best?.teams.length ?? 0)) best = { id, teams };
  }
  if (!best) return null;
  const n = best.teams.length - 1, who = `${vocab.team(best.teams[0]!).name}${n ? ` and ${n} other team${n === 1 ? '' : 's'}` : ''}`;
  return { id: `play:${best.id}`, score: WHAT_CHANGED_CONFIG.yourPlay, target: { k: 'play', id: best.id }, text: `${who} took your play ${adapt!.lore[best.id]!.program.name} and ran it for the first time.` };
}

function grownFrom(id: string, lore: AdaptState['lore']): Grown[] {
  const kids = new Map<string, string[]>();
  for (const [k, l] of Object.entries(lore)) if (l.parent) (kids.get(l.parent) ?? kids.set(l.parent, []).get(l.parent)!).push(k);
  const out: Grown[] = [], seen = new Set([id]);
  let line = [id];
  for (let steps = 1; line.length; steps++) {
    const next = line.flatMap((p) => (kids.get(p) ?? []).filter((k) => !seen.has(k) && (seen.add(k), true)).map((k) => ({ p, k })));
    next.sort((a, b) => lore[a.k]!.born - lore[b.k]!.born || (a.k < b.k ? -1 : 1));
    for (const { p, k } of next) {
      const l = lore[k]!;
      out.push({ id: k, name: l.program.name || k, parent: p, steps, by: l.by, born: l.born, died: l.died, teams: l.teams, peakTeams: l.peakTeams, changes: playChanges(lore[p]!.program, l.program) });
    }
    line = next.map((x) => x.k);
  }
  return out;
}

// --- what it made, and who stopped it -------------------------------------------------------------------------------

/** Snaps and points added a play (null: under `minSnaps`, too few to say). */
export interface Made { snaps: number; epa: number | null }
/** A defense or a call against the play, beside every other snap of it. */
export interface Held { key: string; snaps: number; epa: number; rest: number; sure: boolean }

export interface SpreadFilm {
  /** The seasons counted (their plays are on this device). */
  seasons: number[];
  /** The teams you gave it to, everyone else, and each season of both. */
  yours: Made;
  theirs: Made;
  bySeason: { season: number; yours: Made; theirs: Made }[];
  /** The defense, and the call, that held it best against the rest; null: none faced it `minSnaps` times. */
  defense: Held | null;
  call: Held | null;
  /**
   * The call defenses turned to against it: the one whose share rose most from its first season to its last, over and
   * above the same call's rise against the league's other plays of its kind, when that is more than luck.
   */
  turnedTo: { call: string; from: number; to: number; first: number; last: number; others: { kind: 'run' | 'pass'; from: number; to: number } } | null;
}

type Sum = [n: number, epa: number, squares: number];
const add = (m: Map<string, Sum>, k: string, e: number): void => { const s = m.get(k) ?? m.set(k, [0, 0, 0]).get(k)!; s[0]++; s[1] += e; s[2] += e * e; };

/** Every snap of the play on record, counted (two-point tries are left out: they are worth points on another scale). */
export function spreadFilm(id: string, gave: readonly string[], indexes: readonly SeasonIndex[], dict: Dictionary, cfg: SpreadConfig = DEFAULT_SPREAD_CONFIG): SpreadFilm | null {
  const pid = findId(dict, 'programs', `p:${id}`), mine = new Set(gave.map((t) => findId(dict, 'teams', t)));
  if (pid < 0) return null;
  const sides = new Map<string, Sum>(), defs = new Map<string, Sum>(), calls = new Map<string, Sum>(), seasonCalls = new Map<number, Map<string, Sum>>(), rest = new Map<number, [Float64Array, Float64Array]>();
  const all: Sum = [0, 0, 0];
  let kind: 'run' | 'pass' = 'pass';
  for (const idx of [...indexes].sort((a, b) => a.season - b.season)) {
    const c = idx.cols;
    // The other plays' calls, runs and passes apart (`PLAY_TYPES` 1 and 2).
    const other: [Float64Array, Float64Array] = [new Float64Array(dict.calls.length), new Float64Array(dict.calls.length)];
    rest.set(idx.season, other);
    for (let i = 0; i < idx.rows; i++) {
      if (c.down[i] === 0) continue;
      if (c.program[i] !== pid) { const k = c.type[i]!; if (k === 1 || k === 2) other[k - 1]![c.call[i]!]!++; continue; }
      kind = c.type[i] === 1 ? 'run' : 'pass';
      const e = c.epa[i]! / 100, side = mine.has(c.off[i]!) ? 'y' : 't', call = dict.calls[c.call[i]!]!;
      all[0]++; all[1] += e; all[2] += e * e;
      add(sides, side, e);
      add(sides, `${side}${idx.season}`, e);
      add(defs, dict.teams[c.def[i]!]!, e);
      add(calls, call, e);
      add(seasonCalls.get(idx.season) ?? seasonCalls.set(idx.season, new Map()).get(idx.season)!, call, e);
    }
  }
  if (!all[0]) return null;
  const made = (k: string): Made => { const s = sides.get(k); return { snaps: s?.[0] ?? 0, epa: s && s[0] >= cfg.minSnaps ? s[1] / s[0] : null }; };
  const seasons = [...seasonCalls.keys()];
  return {
    seasons, yours: made('y'), theirs: made('t'),
    bySeason: seasons.map((season) => ({ season, yours: made(`y${season}`), theirs: made(`t${season}`) })),
    defense: heldBest(defs, all, cfg), call: heldBest(calls, all, cfg), turnedTo: turnedTo(seasonCalls, (y, call) => { const m = rest.get(y)![kind === 'run' ? 0 : 1]; return [m[findId(dict, 'calls', call)] ?? 0, m.reduce((a, b) => a + b, 0)]; }, kind, cfg),
  };
}

/** Whoever held it under the rest by the clearest gap (in standard errors); `sure` when that is more than luck. */
function heldBest(by: ReadonlyMap<string, Sum>, all: Sum, cfg: SpreadConfig): Held | null {
  let best: (Held & { z: number }) | null = null;
  for (const [key, s] of [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const n = s[0], m = all[0] - n;
    if (n < cfg.minSnaps || m < cfg.minSnaps) continue;
    const epa = s[1] / n, rest = (all[1] - s[1]) / m;
    // The spread of each side about its own mean, so a real gap between them isn't counted as noise.
    const v = Math.max(1e-9, (s[2] - n * epa * epa + (all[2] - s[2]) - m * rest * rest) / Math.max(1, n + m - 2));
    const z = (rest - epa) / Math.sqrt(v / n + v / m);
    if (z > 0 && (!best || z > best.z)) best = { key, snaps: n, epa, rest, sure: z >= cfg.sureSe, z };
  }
  if (!best) return null;
  const { z: _z, ...held } = best;
  return held;
}

function turnedTo(by: ReadonlyMap<number, ReadonlyMap<string, Sum>>, rest: (season: number, call: string) => [n: number, of: number], kind: 'run' | 'pass', cfg: SpreadConfig): SpreadFilm['turnedTo'] {
  const total = (m: ReadonlyMap<string, Sum>): number => [...m.values()].reduce((a, s) => a + s[0], 0);
  const seasons = [...by.keys()].filter((y) => total(by.get(y)!) >= cfg.minSnaps);
  const first = seasons[0], last = seasons[seasons.length - 1];
  if (first === undefined || last === undefined || first === last) return null;
  const a = by.get(first)!, b = by.get(last)!, na = total(a), nb = total(b);
  let best: (NonNullable<SpreadFilm['turnedTo']> & { rise: number }) | null = null;
  for (const call of [...b.keys()].sort()) {
    const xa = a.get(call)?.[0] ?? 0, xb = b.get(call)![0], [ya, ma] = rest(first, call), [yb, mb] = rest(last, call);
    if (xb < cfg.minCalls || ma < cfg.minSnaps || mb < cfg.minSnaps) continue;
    // Both must be more than luck: it rose against this play, and past where the league's own rise would have put it.
    const league = Math.max(0, yb / mb - ya / ma), rise = xb / nb - xa / na;
    if (rise <= league || atLeast(xb, nb, xa + xb, na + nb) > cfg.luck || binomialAtLeast(xb, nb, Math.min(1, xa / na + league)) > cfg.luck) continue;
    if (!best || rise - league > best.rise) best = { call, from: xa / na, to: xb / nb, first, last, others: { kind, from: ya / ma, to: yb / mb }, rise: rise - league };
  }
  if (!best) return null;
  const { rise: _r, ...turned } = best;
  return turned;
}

const logFact: number[] = [0];
const lf = (n: number): number => { for (let i = logFact.length; i <= n; i++) logFact.push(logFact[i - 1]! + Math.log(i)); return logFact[n]!; };
const lc = (n: number, k: number): number => lf(n) - lf(k) - lf(n - k);

/** The chance that `x` or more of the `hits` among `all` snaps fall in a season's `n` of them (Fisher's exact test, one side). */
function atLeast(x: number, n: number, hits: number, all: number): number {
  let p = 0;
  for (let k = Math.max(x, n + hits - all); k <= Math.min(n, hits); k++) p += Math.exp(lc(hits, k) + lc(all - hits, n - k) - lc(all, n));
  return p;
}

/** The chance of `x` or more in `n` tries at `p` each. */
function binomialAtLeast(x: number, n: number, p: number): number {
  if (p <= 0) return x > 0 ? 0 : 1;
  if (p >= 1) return 1;
  let sum = 0;
  for (let k = x; k <= n; k++) sum += Math.exp(lc(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p));
  return sum;
}
