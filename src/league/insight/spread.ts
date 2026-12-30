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
import { DEFAULT_SPREAD_CONFIG, type SpreadConfig } from '../spread_config';
import { playChanges } from './play_changes';
import type { Vocabulary } from './source';
import { WHAT_CHANGED_CONFIG, type ChangeLine } from './what_changed';

/** A team that took the play for its own book. */
export interface Taker {
  team: string;
  /** The first season it had it: the season it joined the book, or its first snap of it when that is all that is left. */
  season: number;
  /** Its first snap of it (season and week, from 0), or null: never run in a game on record. */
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
  /** Teams you gave it to. */
  gave: string[];
  /** Teams that took it, first to run it first (one yet to run it comes after those that have, in the season it took it). */
  takers: Taker[];
  /** Teams that ran it once and no longer have it, where the save doesn't say whether you gave it to them or they took it. */
  unsure: string[];
  /** Every play grown from it, nearest first, then oldest. */
  grown: Grown[];
}

/** The story's names and dates for a play you drew; null when the league doesn't have it as yours. */
export function playSpread(id: string, adapt: Pick<AdaptState, 'staffs' | 'lore'> | null, designs: Pick<DesignBook, 'given'>, rollups: readonly SeasonRollup[]): PlaySpread | null {
  const me = adapt?.lore[id];
  if (!adapt || !me?.user) return null;
  const rec = designs.given?.[id], gave = new Set<string>(Object.keys(rec?.teams ?? {}));
  const books = new Map(Object.values(adapt.staffs).flatMap((s) => { const e = s.book.find((x) => x.program.id === id); return e ? [[s.teamId, e] as const] : []; }));
  // A play you gave a team stays in its book, marked as yours, until you take it back.
  for (const [t, e] of books) if (e.origin === 'user') gave.add(t);
  const g = copyGraph(rollups).find((x) => x.program === `p:${id}`);
  const runs = new Map((g ? [g.first, ...g.adopters] : []).map((e, i) => [e.team, { season: e.season, week: e.week, order: i }]));
  const takers: (Taker & { order: number })[] = [], unsure: string[] = [];
  for (const t of [...new Set([...runs.keys(), ...books.keys()])].sort()) {
    if (gave.has(t)) continue;
    const e = books.get(t), r = runs.get(t);
    // Gone from its book, and the save has no whole list of the teams you gave it to: it may have been one of them.
    if (!e && !rec?.whole) { unsure.push(t); continue; }
    const season = Math.min(e?.since ?? Infinity, r?.season ?? Infinity);
    takers.push({ team: t, season, firstRun: r ? { season: r.season, week: r.week } : null, from: e?.from && e.since === season ? e.from : null, still: !!e, order: r?.order ?? Infinity });
  }
  takers.sort((a, b) => (a.firstRun?.season ?? a.season) - (b.firstRun?.season ?? b.season) || (a.order === b.order ? 0 : a.order - b.order) || (a.team < b.team ? -1 : 1));
  return { id, gave: [...gave].sort(), takers: takers.map(({ order: _o, ...t }) => t), unsure, grown: grownFrom(id, adapt.lore) };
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
  /** The call defenses turned to: the one whose share of their calls against it rose most from its first season to its last, when the rise is more than luck. */
  turnedTo: { call: string; from: number; to: number; first: number; last: number } | null;
}

type Sum = [n: number, epa: number, squares: number];
const add = (m: Map<string, Sum>, k: string, e: number): void => { const s = m.get(k) ?? m.set(k, [0, 0, 0]).get(k)!; s[0]++; s[1] += e; s[2] += e * e; };

/** Every snap of the play on record, counted (two-point tries are left out: they are worth points on another scale). */
export function spreadFilm(id: string, gave: readonly string[], indexes: readonly SeasonIndex[], dict: Dictionary, cfg: SpreadConfig = DEFAULT_SPREAD_CONFIG): SpreadFilm | null {
  const pid = findId(dict, 'programs', `p:${id}`), mine = new Set(gave.map((t) => findId(dict, 'teams', t)));
  if (pid < 0) return null;
  const sides = new Map<string, Sum>(), defs = new Map<string, Sum>(), calls = new Map<string, Sum>(), seasonCalls = new Map<number, Map<string, Sum>>();
  const all: Sum = [0, 0, 0];
  for (const idx of [...indexes].sort((a, b) => a.season - b.season)) {
    const c = idx.cols;
    for (let i = 0; i < idx.rows; i++) {
      if (c.program[i] !== pid || c.down[i] === 0) continue;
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
    defense: heldBest(defs, all, cfg), call: heldBest(calls, all, cfg), turnedTo: turnedTo(seasonCalls, cfg),
  };
}

/** Whoever held it furthest under the rest, for the snaps they faced; `sure` when that is more than luck. */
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

function turnedTo(by: ReadonlyMap<number, ReadonlyMap<string, Sum>>, cfg: SpreadConfig): SpreadFilm['turnedTo'] {
  const total = (m: ReadonlyMap<string, Sum>): number => [...m.values()].reduce((a, s) => a + s[0], 0);
  const seasons = [...by.keys()].filter((y) => total(by.get(y)!) >= cfg.minSnaps);
  const first = seasons[0], last = seasons[seasons.length - 1];
  if (first === undefined || last === undefined || first === last) return null;
  const a = by.get(first)!, b = by.get(last)!, na = total(a), nb = total(b);
  let best: { call: string; from: number; to: number; z: number } | null = null;
  for (const call of [...b.keys()].sort()) {
    const xa = a.get(call)?.[0] ?? 0, xb = b.get(call)![0], p = (xa + xb) / (na + nb);
    const z = (xb / nb - xa / na) / Math.sqrt(Math.max(1e-9, p * (1 - p) * (1 / na + 1 / nb)));
    if (!best || z > best.z) best = { call, from: xa / na, to: xb / nb, z };
  }
  return best && best.z >= cfg.sureSe ? { call: best.call, from: best.from, to: best.to, first, last } : null;
}
