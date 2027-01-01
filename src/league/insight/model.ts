/**
 * What the insight screens show, as plain data: the league's eras (the stretches one concept led), its decades summed,
 * then-vs-now, share streams for families and calls, and one page per family, team, rule change and season. Built
 * from season rollups (every season, small: first paint) and the history; what needs single plays (who ran a family
 * each season, its counters, a team's identity) comes from season indexes on demand (`*Detail` functions). Every
 * number is counted from the record; words come only from those numbers. Pure.
 */
import { speedEditAfter, speedEdits, speedsAfter } from '../adapt/speed_words';
import { isLearning, learnedAfter, learnedFirst, learningEdits } from '../learning/words';
import { DEFAULT_INFLUENCE_CONFIG, epaPerPlay, findId, medianCarrierLb, query, ruleDiff, shareIn, successRate, whatChanged, yardsPerPlay, familyLifecycles, type Cube, type Dictionary, type Fact, type FamilyLifecycle, type Pointer, type SeasonIndex, type SeasonRollup } from '../warehouse';
import { simVocabulary, type SeasonLine, type Vocabulary } from './source';
import { houseRulesIn, RULEBOOK, ruleValue, ruleWords } from '../rulebook';
import type { DeepPartial, GameConfig } from '../../../engine/src';

/** The default words: this game's own (a real dataset passes its vocabulary). */
const SIM = simVocabulary(null);

export const INSIGHT_CONFIG = {
  /** Series drawn by colour in a stream (the rest fold into Other): the palette's slots. */
  streamSlots: 7,
  /** An era: a family led the league (most snaps) this many seasons in a row or more; shorter stretches are open years. */
  minEra: 3,
  /** Then vs now: seasons averaged at each end. */
  endsSeasons: 3,
  /** Rule page: seasons on each side of the change. */
  ruleWindow: 5,
  /** Counters: the fewest snaps against a call for its number to count. */
  counterMinSnaps: 25,
  /** Headline facts on the front page. */
  headlineFacts: 8,
  /** A decade: seasons grouped by this many. */
  decade: 10,
};
export type InsightConfig = typeof INSIGHT_CONFIG;

const r1 = (x: number): number => Math.round(x * 10) / 10;
const r3 = (x: number): number => Math.round(x * 1000) / 1000;
const mean = (xs: readonly number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const sorted = (rs: readonly SeasonRollup[]): SeasonRollup[] => [...rs].sort((a, b) => a.season - b.season);

/** The key with the most snaps in a cube (ties by name), or null. */
export function leaderOf(r: SeasonRollup, cube: Cube): string | null {
  let best: string | null = null, n = -1;
  for (const [k, l] of Object.entries(r.cubes[cube])) if (l[0] > n || (l[0] === n && best !== null && k < best)) { best = k; n = l[0]; }
  return best;
}

/** Run share of scrimmage snaps (runs over runs + passes). */
export function runShare(r: SeasonRollup): number {
  const run = r.cubes.type['run']?.[0] ?? 0, pass = r.cubes.type['pass']?.[0] ?? 0;
  return run + pass ? run / (run + pass) : 0;
}

// --- colour slots -----------------------------------------------------------------------------------------------

/**
 * Which keys of a cube get a colour: the `slots` with the most snaps across all the seasons given, in that order
 * (slot 1 the most). Colour follows the key, so every view of the same seasons paints a family the same.
 */
export function colourSlots(rs: readonly SeasonRollup[], cube: Cube, slots: number = INSIGHT_CONFIG.streamSlots): Map<string, number> {
  const total = new Map<string, number>();
  for (const r of rs) for (const [k, l] of Object.entries(r.cubes[cube])) total.set(k, (total.get(k) ?? 0) + l[0]);
  const keys = [...total.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, slots).map(([k]) => k);
  return new Map(keys.map((k, i) => [k, i + 1]));
}

// --- streams ----------------------------------------------------------------------------------------------------

export interface StreamSeries { key: string; label: string; slot: number; values: number[] }
export interface Stream {
  seasons: number[];
  /** Coloured series, largest overall first; `other` is everything else. Values are shares (0–1) per season. */
  series: StreamSeries[];
  other: number[];
}

/** Share of snaps per season for a cube's top keys (+ Other). */
export function shareStream(rollups: readonly SeasonRollup[], cube: 'family' | 'call', slots: Map<string, number> = colourSlots(rollups, cube), vocab: Vocabulary = SIM): Stream {
  const rs = sorted(rollups), label = cube === 'family' ? vocab.family : vocab.call;
  const series = [...slots.entries()].sort((a, b) => a[1] - b[1]).map(([key, slot]) => ({ key, label: label(key), slot, values: rs.map((r) => r3(shareIn(r, cube, key))) }));
  const other = rs.map((_, i) => r3(Math.max(0, 1 - series.reduce((a, s) => a + s.values[i]!, 0))));
  return { seasons: rs.map((r) => r.season), series, other };
}

// --- league lines ---------------------------------------------------------------------------------------------

export interface LeagueLines {
  seasons: number[];
  runShare: (number | null)[];
  epa: (number | null)[];
  yards: (number | null)[];
  success: (number | null)[];
  carrierLb: (number | null)[];
  /** Points per team per game (from the season lines: every season, play-by-play or not). */
  points: (number | null)[];
  /** Different families run at all. */
  families: (number | null)[];
}

/** A line per season for the league's shape: from the rollups where there are any, points from the history. */
export function leagueLines(rollups: readonly SeasonRollup[], lines: readonly SeasonLine[]): LeagueLines {
  const rs = new Map(rollups.map((r) => [r.season, r])), years = [...new Set([...lines.map((h) => h.season), ...rs.keys()])].sort((a, b) => a - b);
  const pts = new Map(lines.filter((h) => h.pointsPerGame !== null).map((h) => [h.season, h.pointsPerGame!]));
  const of = <T>(f: (r: SeasonRollup) => T): (T | null)[] => years.map((y) => { const r = rs.get(y); return r ? f(r) : null; });
  return {
    seasons: years,
    runShare: of((r) => r3(runShare(r))),
    epa: of((r) => r3(epaPerPlay(r.total))),
    yards: of((r) => r1(yardsPerPlay(r.total))),
    success: of((r) => r3(successRate(r.total))),
    carrierLb: of((r) => medianCarrierLb(r)),
    points: years.map((y) => (pts.has(y) ? r1(pts.get(y)!) : null)),
    families: of((r) => Object.keys(r.cubes.family).length),
  };
}

// --- rule changes -----------------------------------------------------------------------------------------------

export interface RuleChange {
  season: number;
  /** Every engine setting that changed (paths as stored). */
  changes: { path: string; before: string; after: string }[];
  /** The same in the commissioner's words: one line per rule (its rulebook label and choices); a setting no rule covers by its path. */
  edits: { label: string; before: string; after: string }[];
}

/** What changed between two rule sets, rule by rule in the rulebook's words. */
export function ruleEdits(before: DeepPartial<GameConfig>, after: DeepPartial<GameConfig>): RuleChange['edits'] {
  const out: RuleChange['edits'] = [], covered = new Set<string>();
  for (const r of RULEBOOK) {
    for (const p of r.paths) covered.add(p.join('.'));
    const a = ruleValue(before, r), b = ruleValue(after, r);
    if (a !== b) out.push({ label: r.label, before: ruleWords(r, a), after: ruleWords(r, b) });
  }
  // House rules one by one, as they read on the rules screen: they are saved as one list.
  const was = houseRulesIn(before), is = houseRulesIn(after);
  covered.add('customRules.list');
  for (const w of is) if (!was.includes(w)) out.push({ label: 'House rule', before: 'none', after: w });
  for (const w of was) if (!is.includes(w)) out.push({ label: 'House rule', before: w, after: 'dropped' });
  // A rule covers its paths and everything under them (a preset rule writes a whole object: the game clock).
  const isCovered = (path: string): boolean => [...covered].some((c) => path === c || path.startsWith(`${c}.`));
  for (const [path, x, y] of ruleDiff(before, after)) if (!isCovered(path)) out.push({ label: rulePathWords(path), before: ruleValueWords(x), after: ruleValueWords(y) });
  return out;
}

/** A rule change in one line: "Downs: 4 → 3 · Truck power: Standard → 1.5×". */
export const ruleChangeWords = (c: RuleChange, arrow = true): string => c.edits.map((e) => (arrow ? `${e.label}: ${e.before} → ${e.after}` : `${e.label} ${e.after}`)).join(' · ');

/** Seasons whose rules, how fast a side adapts, or what it learns from, differ from the season before (the first season counts if it isn't standard). */
export function ruleChanges(lines: readonly Pick<SeasonLine, 'season' | 'rules' | 'speeds' | 'learning'>[]): RuleChange[] {
  const hs = [...lines].sort((a, b) => a.season - b.season), out: RuleChange[] = [];
  let speed = speedsAfter(undefined), learned = learnedFirst(hs[0]?.learning);
  hs.forEach((h, i) => {
    const paced = [...speedEdits(h.speeds, speed), ...learningEdits(h.learning, learned)].map((e) => ({ label: e.label, before: e.before, after: speedEditAfter(e) }));
    speed = speedsAfter(h.speeds); learned = learnedAfter(h.learning);
    const d = ruleDiff(i ? hs[i - 1]!.rules : {}, h.rules), edits = [...ruleEdits((i ? hs[i - 1]!.rules : {}) as DeepPartial<GameConfig>, h.rules as DeepPartial<GameConfig>), ...paced];
    // (A house rule written and left switched off changes what is saved and nothing in the game.)
    if (edits.length) out.push({ season: h.season, changes: edits.length > paced.length ? d.map(([path, before, after]) => ({ path, before, after })) : [], edits });
  });
  return out;
}

/** What kind of change it was, in a sentence: "2029's rule change". */
export const changeKind = (c: RuleChange): string => (c.changes.length ? 'rule change' : c.edits.some((e) => isLearning(e.label)) ? 'change of learning' : 'change of speed');

/** A rule path in words: "specialTeams.tries.mode" → "Tries mode". */
export function rulePathWords(path: string): string {
  const parts = path.split('.'), tail = parts.slice(-2);
  const w = tail.join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
}
/** A rule value as stored ("standard", JSON) in words. */
export const ruleValueWords = (v: string): string => (v === 'standard' ? 'standard' : v.replace(/^"|"$/g, ''));

// --- eras -------------------------------------------------------------------------------------------------------

export interface Era {
  from: number;
  to: number;
  /** A reign: one family led every season of it. Open: no family led `minEra` seasons in a row. */
  kind: 'reign' | 'open';
  /** The leading family of a reign. */
  family: string | null;
  label: string;
  /** Its mean share over the era (a reign), or the leaders of an open stretch in order. */
  share: number | null;
  leaders: string[];
  /** Colour slot of the reign's family (0: none). */
  slot: number;
  /** Rule changes that took effect in the era. */
  rules: RuleChange[];
  runShare: number | null;
  epa: number | null;
  points: number | null;
  carrierLb: number | null;
  /** Titles won in the era, most first. */
  champions: { team: string; titles: number }[];
}

/**
 * The league's eras: maximal stretches one family led (≥ `minEra` seasons), the rest open stretches between them.
 * `cube` 'call': the same for defenses (which call led). `family` then holds the call's key.
 */
export function erasOf(rollups: readonly SeasonRollup[], lines: readonly SeasonLine[], cfg: InsightConfig = INSIGHT_CONFIG, slots?: Map<string, number>, vocab: Vocabulary = SIM, cube: 'family' | 'call' = 'family'): Era[] {
  const rs = sorted(rollups);
  if (!rs.length) return [];
  slots ??= colourSlots(rollups, cube);
  const leaders = rs.map((r) => leaderOf(r, cube));
  const runs: { from: number; to: number; family: string | null }[] = [];
  leaders.forEach((f, i) => {
    const cur = runs[runs.length - 1];
    if (cur && cur.family === f) cur.to = i; else runs.push({ from: i, to: i, family: f });
  });
  // Short runs fold into open stretches.
  const spans: { from: number; to: number; family: string | null }[] = [];
  for (const run of runs) {
    const reign = run.family !== null && run.to - run.from + 1 >= cfg.minEra;
    const prev = spans[spans.length - 1];
    if (reign) spans.push({ ...run });
    else if (prev && prev.family === null) prev.to = run.to;
    else spans.push({ from: run.from, to: run.to, family: null });
  }
  const changes = ruleChanges(lines), hist = new Map(lines.map((h) => [h.season, h]));
  return spans.map((sp) => {
    const sub = rs.slice(sp.from, sp.to + 1), from = sub[0]!.season, to = sub[sub.length - 1]!.season;
    const titles = new Map<string, number>();
    for (const r of sub) { const c = hist.get(r.season)?.champion; if (c) titles.set(c, (titles.get(c) ?? 0) + 1); }
    const lead = [...new Set(leaders.slice(sp.from, sp.to + 1).filter((x): x is string => !!x))];
    const pts = sub.map((r) => hist.get(r.season)?.pointsPerGame).filter((x): x is number => typeof x === 'number');
    const lbs = sub.map((r) => medianCarrierLb(r)).filter((x): x is number => x !== null);
    const all: [number, number] = [sub.reduce((x, r) => x + r.total[0], 0), sub.reduce((x, r) => x + r.total[1], 0)];
    const m = (v: number | null): number | null => (v === null ? null : r3(v));
    return {
      from, to, kind: sp.family ? 'reign' : 'open', family: sp.family,
      label: sp.family ? (cube === 'family' ? vocab.family : vocab.call)(sp.family) : 'Open years',
      share: sp.family ? m(mean(sub.map((r) => shareIn(r, cube, sp.family!)))) : null,
      leaders: lead, slot: sp.family ? slots!.get(sp.family) ?? 0 : 0,
      rules: changes.filter((c) => c.season >= from && c.season <= to),
      runShare: m(mean(sub.map(runShare))), epa: all[0] ? r3(all[1] / 100 / all[0]) : null,
      points: pts.length ? r1(mean(pts)!) : null, carrierLb: lbs.length ? r1(mean(lbs)!) : null,
      champions: [...titles.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([team, t]) => ({ team, titles: t })),
    };
  });
}

// --- decades ----------------------------------------------------------------------------------------------------

export interface Decade {
  from: number;
  to: number;
  /** Seasons in it that have play-by-play (rollups). */
  seasons: number;
  snaps: number;
  /** Its top families and calls by share of its snaps. */
  families: { key: string; label: string; share: number; epa: number }[];
  calls: { key: string; label: string; share: number; epa: number }[];
  runShare: number | null;
  epa: number | null;
  points: number | null;
  carrierLb: number | null;
  champions: { team: string; titles: number }[];
  rules: RuleChange[];
  /** What changed in it (whatChanged over its seasons). */
  facts: Fact[];
}

/** The league summed by decade (seasons `decade` at a time, from the first): computed from rollups, nothing stored. */
export function decadesOf(rollups: readonly SeasonRollup[], lines: readonly SeasonLine[], cfg: InsightConfig = INSIGHT_CONFIG, top = 5, vocab: Vocabulary = SIM): Decade[] {
  const rs = sorted(rollups), years = [...new Set([...lines.map((h) => h.season), ...rs.map((r) => r.season)])].sort((a, b) => a - b);
  if (!years.length) return [];
  const first = years[0]!, hist = new Map(lines.map((h) => [h.season, h])), changes = ruleChanges(lines);
  const facts = whatChanged(rs, { from: -Infinity, to: Infinity });
  const out: Decade[] = [];
  for (let from = first; from <= years[years.length - 1]!; from += cfg.decade) {
    const to = from + cfg.decade - 1, sub = rs.filter((r) => r.season >= from && r.season <= to);
    const sum = (cube: Cube): Map<string, [number, number]> => {
      const m = new Map<string, [number, number]>();
      for (const r of sub) for (const [k, l] of Object.entries(r.cubes[cube])) { const x = m.get(k) ?? [0, 0]; x[0] += l[0]; x[1] += l[1]; m.set(k, x); }
      return m;
    };
    const snaps = sub.reduce((a, r) => a + r.total[0], 0), epa = sub.reduce((a, r) => a + r.total[1], 0);
    const topOf = (cube: 'family' | 'call', label: (k: string) => string) => [...sum(cube).entries()].sort((a, b) => b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1)).slice(0, top)
      .map(([key, l]) => ({ key, label: label(key), share: snaps ? r3(l[0] / snaps) : 0, epa: l[0] ? r3(l[1] / 100 / l[0]) : 0 }));
    const titles = new Map<string, number>();
    const pts: number[] = [];
    for (let y = from; y <= to; y++) { const h = hist.get(y); if (!h) continue; if (h.pointsPerGame !== null) pts.push(h.pointsPerGame); if (h.champion) titles.set(h.champion, (titles.get(h.champion) ?? 0) + 1); }
    const lbs = sub.map((r) => medianCarrierLb(r)).filter((x): x is number => x !== null);
    const run = sub.reduce((a, r) => a + (r.cubes.type['run']?.[0] ?? 0), 0), pass = sub.reduce((a, r) => a + (r.cubes.type['pass']?.[0] ?? 0), 0);
    if (!pts.length && !sub.length && ![...hist.keys()].some((y) => y >= from && y <= to)) continue;
    out.push({
      from, to: Math.min(to, years[years.length - 1]!), seasons: sub.length, snaps,
      families: topOf('family', vocab.family), calls: topOf('call', vocab.call),
      runShare: run + pass ? r3(run / (run + pass)) : null, epa: snaps ? r3(epa / 100 / snaps) : null,
      points: pts.length ? r1(mean(pts)!) : null, carrierLb: lbs.length ? r1(mean(lbs)!) : null,
      champions: [...titles.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([team, t]) => ({ team, titles: t })),
      rules: changes.filter((c) => c.season >= from && c.season <= to),
      facts: facts.filter((f) => f.season >= from && f.season <= to),
    });
  }
  return out;
}

// --- then and now -----------------------------------------------------------------------------------------------

export interface Ends {
  /** The seasons averaged at each end. */
  then: { from: number; to: number };
  now: { from: number; to: number };
  rows: { id: string; label: string; then: number | null; now: number | null; unit: 'share' | 'epa' | 'lb' | 'points' | 'count' | 'text'; thenText?: string; nowText?: string }[];
}

/** The league at its start against the league now: a few numbers each end averages over `endsSeasons` seasons. */
export function thenAndNow(rollups: readonly SeasonRollup[], lines: readonly SeasonLine[], cfg: InsightConfig = INSIGHT_CONFIG, vocab: Vocabulary = SIM): Ends | null {
  const rs = sorted(rollups);
  if (rs.length < 2) return null;
  const k = Math.max(1, Math.min(cfg.endsSeasons, Math.floor(rs.length / 2)));
  const a = rs.slice(0, k), b = rs.slice(-k), hist = new Map(lines.map((h) => [h.season, h]));
  const avg = (sub: SeasonRollup[], f: (r: SeasonRollup) => number | null | undefined): number | null => { const v = sub.map(f).filter((x): x is number => typeof x === 'number'); return v.length ? mean(v) : null; };
  const lead = (sub: SeasonRollup[], cube: 'family' | 'call'): string | null => {
    const m = new Map<string, number>();
    for (const r of sub) for (const [key, l] of Object.entries(r.cubes[cube])) m.set(key, (m.get(key) ?? 0) + l[0]);
    return [...m.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0]?.[0] ?? null;
  };
  const fa = lead(a, 'family'), fb = lead(b, 'family'), ca = lead(a, 'call'), cb = lead(b, 'call');
  const rd = (v: number | null, f: (x: number) => number): number | null => (v === null ? null : f(v));
  return {
    then: { from: a[0]!.season, to: a[a.length - 1]!.season }, now: { from: b[0]!.season, to: b[b.length - 1]!.season },
    rows: [
      { id: 'family', label: 'Most-run concept', then: null, now: null, unit: 'text', thenText: fa ? vocab.family(fa) : '–', nowText: fb ? vocab.family(fb) : '–' },
      { id: 'call', label: 'Most-called defense', then: null, now: null, unit: 'text', thenText: ca ? vocab.call(ca) : '–', nowText: cb ? vocab.call(cb) : '–' },
      { id: 'runShare', label: 'Runs called', then: rd(avg(a, runShare), r3), now: rd(avg(b, runShare), r3), unit: 'share' },
      { id: 'points', label: 'Points a game', then: rd(avg(a, (r) => hist.get(r.season)?.pointsPerGame), r1), now: rd(avg(b, (r) => hist.get(r.season)?.pointsPerGame), r1), unit: 'points' },
      { id: 'epa', label: 'Points added a play', then: rd(avg(a, (r) => epaPerPlay(r.total)), r3), now: rd(avg(b, (r) => epaPerPlay(r.total)), r3), unit: 'epa' },
      { id: 'carrier', label: 'Ball carrier (median)', then: rd(avg(a, (r) => medianCarrierLb(r)), r1), now: rd(avg(b, (r) => medianCarrierLb(r)), r1), unit: 'lb' },
      { id: 'families', label: 'Concepts in use', then: rd(avg(a, (r) => Object.keys(r.cubes.family).length), Math.round), now: rd(avg(b, (r) => Object.keys(r.cubes.family).length), Math.round), unit: 'count' },
    ],
  };
}

/** The front page's headline facts: rule changes and takeovers first, then fades and big shifts, newest kept. */
export function headlineFacts(rollups: readonly SeasonRollup[], cfg: InsightConfig = INSIGHT_CONFIG): Fact[] {
  const all = whatChanged(rollups, { from: -Infinity, to: Infinity });
  const rank: Record<Fact['kind'], number> = { tookOver: 0, ruleChanged: 1, faded: 2, shifted: 3, firstAppeared: 4 };
  return [...all].sort((a, b) => rank[a.kind] - rank[b.kind] || b.season - a.season).slice(0, cfg.headlineFacts).sort((a, b) => a.season - b.season);
}

// --- one family -----------------------------------------------------------------------------------------------------

export interface FamilyPage {
  family: string;
  label: string;
  kind: 'run' | 'pass' | 'kick' | 'other';
  life: FamilyLifecycle | null;
  seasons: number[];
  share: number[];
  epa: (number | null)[];
  snaps: number;
  /** Its EPA a play against the league's in the same seasons it ran. */
  epaAll: number | null;
  leagueEpa: number | null;
  /** Seasons it led the league (most snaps). */
  led: number[];
  /** Facts about it from whatChanged. */
  facts: Fact[];
}

export function familyPage(rollups: readonly SeasonRollup[], family: string, vocab: Vocabulary = SIM): FamilyPage {
  const rs = sorted(rollups), life = familyLifecycles(rs).find((l) => l.family === family) ?? null;
  let snaps = 0, epa = 0, lSnaps = 0, lEpa = 0;
  for (const r of rs) { const l = r.cubes.family[family]; if (!l) continue; snaps += l[0]; epa += l[1]; lSnaps += r.total[0]; lEpa += r.total[1]; }
  return {
    family, label: vocab.family(family), kind: vocab.familyKind(family), life,
    seasons: rs.map((r) => r.season), share: rs.map((r) => r3(shareIn(r, 'family', family))),
    epa: rs.map((r) => { const l = r.cubes.family[family]; return l && l[0] ? r3(epaPerPlay(l)) : null; }),
    snaps, epaAll: snaps ? r3(epa / 100 / snaps) : null, leagueEpa: lSnaps ? r3(lEpa / 100 / lSnaps) : null,
    led: rs.filter((r) => leaderOf(r, 'family') === family).map((r) => r.season),
    facts: whatChanged(rs, { from: -Infinity, to: Infinity }).filter((f) => f.subject === family),
  };
}

export interface FamilyDetail {
  /** Teams running it each season (a team counts with any snap of it). */
  teams: { season: number; teams: number }[];
  /** Who ran it most, all seasons. */
  byTeam: { team: string; snaps: number; epa: number }[];
  /** The calls that held it best (lowest EPA a play, enough snaps) and worst. */
  counters: { call: string; label: string; snaps: number; epa: number }[];
  weakest: { call: string; label: string; snaps: number; epa: number }[];
  /** The programs (plays) in the family, most run first. */
  programs: { program: string; snaps: number; epa: number }[];
}

/** The parts of a family's page that need its snaps: over the given seasons' indexes. */
export function familyDetail(indexes: readonly SeasonIndex[], dict: Dictionary, family: string, cfg: InsightConfig = INSIGHT_CONFIG, vocab: Vocabulary = SIM): FamilyDetail | null {
  const id = findId(dict, 'families', family);
  if (id < 0) return null;
  const f = [{ col: 'family' as const, in: [id] }];
  const bySeasonTeam = query(indexes, { filters: f, groupBy: ['season', 'off'], measures: ['snaps'] });
  const perSeason = new Map<number, number>();
  for (const r of bySeasonTeam.rows) perSeason.set(r.key[0]!, (perSeason.get(r.key[0]!) ?? 0) + 1);
  const teams = [...perSeason.entries()].sort((a, b) => a[0] - b[0]).map(([season, n]) => ({ season, teams: n }));
  const byTeam = query(indexes, { filters: f, groupBy: ['off'], measures: ['snaps', 'epaPerPlay'] }).rows
    .map((r) => ({ team: dict.teams[r.key[0]!]!, snaps: r.values[0]!, epa: r3(r.values[1]!) })).sort((a, b) => b.snaps - a.snaps || (a.team < b.team ? -1 : 1));
  const calls = query(indexes, { filters: f, groupBy: ['call'], measures: ['snaps', 'epaPerPlay'] }).rows
    .map((r) => ({ call: dict.calls[r.key[0]!]!, label: vocab.call(dict.calls[r.key[0]!]!), snaps: r.values[0]!, epa: r3(r.values[1]!) }))
    .filter((c) => c.snaps >= cfg.counterMinSnaps);
  const programs = query(indexes, { filters: f, groupBy: ['program'], measures: ['snaps', 'epaPerPlay'] }).rows
    .map((r) => ({ program: dict.programs[r.key[0]!]!, snaps: r.values[0]!, epa: r3(r.values[1]!) })).sort((a, b) => b.snaps - a.snaps || (a.program < b.program ? -1 : 1));
  const asc = [...calls].sort((a, b) => a.epa - b.epa || (a.call < b.call ? -1 : 1));
  return { teams, byTeam, counters: asc.slice(0, 3), weakest: asc.slice(-3).reverse(), programs };
}

// --- one team -------------------------------------------------------------------------------------------------------

export interface TeamSeason { season: number; record: string | null; champion: boolean; pf: number | null; pa: number | null; offEpa: number | null; defEpa: number | null; offSnaps: number }
/** `allTime`: the regular-season record summed over every season (counted, never parsed back from the words). */
export interface TeamPage { team: string; name: string; abbr: string; seasons: TeamSeason[]; titles: number[]; allTime: { w: number; l: number; t: number } }

export function teamPage(rollups: readonly SeasonRollup[], lines: readonly SeasonLine[], team: string, vocab: Vocabulary = SIM): TeamPage {
  const rs = new Map(rollups.map((r) => [r.season, r])), hist = lines;
  const years = [...new Set([...hist.map((h) => h.season), ...rs.keys()])].sort((a, b) => a - b);
  const w = vocab.team(team);
  const allTime = { w: 0, l: 0, t: 0 };
  for (const h of hist) { const rec = h.records[team]; if (rec) { allTime.w += rec.w; allTime.l += rec.l; allTime.t += rec.t ?? 0; } }
  return {
    team, name: w.name, abbr: w.abbr, allTime,
    titles: hist.filter((h) => h.champion === team).map((h) => h.season),
    seasons: years.map((y) => {
      const h = hist.find((x) => x.season === y), rec = h?.records[team], r = rs.get(y);
      const o = r?.cubes.off[team], d = r?.cubes.def[team];
      return {
        season: y, record: rec ? `${rec.w}–${rec.l}${rec.t ? `–${rec.t}` : ''}` : null, champion: h?.champion === team,
        pf: rec ? rec.pf : null, pa: rec ? rec.pa : null,
        offEpa: o && o[0] ? r3(epaPerPlay(o)) : null, defEpa: d && d[0] ? r3(epaPerPlay(d)) : null, offSnaps: o?.[0] ?? 0,
      };
    }),
  };
}

export interface TeamDetail { identity: { season: number; family: string; label: string; share: number; runShare: number }[] }

/** A team's identity each season: its most-run family and run share (from its snaps). */
export function teamDetail(indexes: readonly SeasonIndex[], dict: Dictionary, team: string, vocab: Vocabulary = SIM): TeamDetail | null {
  const id = findId(dict, 'teams', team);
  if (id < 0) return null;
  const f = [{ col: 'off' as const, in: [id] }];
  const fam = query(indexes, { filters: f, groupBy: ['season', 'family'], measures: ['snaps'] }).rows;
  const typ = query(indexes, { filters: f, groupBy: ['season', 'type'], measures: ['snaps'] }).rows;
  const seasons = [...new Set(fam.map((r) => r.key[0]!))].sort((a, b) => a - b);
  return {
    identity: seasons.map((s) => {
      const rows = fam.filter((r) => r.key[0] === s), tot = rows.reduce((a, r) => a + r.values[0]!, 0);
      const top = [...rows].sort((a, b) => b.values[0]! - a.values[0]! || a.key[1]! - b.key[1]!)[0]!;
      const run = typ.find((r) => r.key[0] === s && r.key[1] === 1)?.values[0] ?? 0, pass = typ.find((r) => r.key[0] === s && r.key[1] === 2)?.values[0] ?? 0;
      const family = dict.families[top.key[1]!]!;
      return { season: s, family, label: vocab.family(family), share: tot ? r3(top.values[0]! / tot) : 0, runShare: run + pass ? r3(run / (run + pass)) : 0 };
    }),
  };
}

// --- one rule change ------------------------------------------------------------------------------------------------

export interface RulePage {
  change: RuleChange;
  before: { from: number; to: number };
  after: { from: number; to: number };
  rows: { id: string; label: string; before: number | null; after: number | null; unit: 'share' | 'epa' | 'points' | 'lb' | 'yards' }[];
  /** Families whose share moved most across the change. */
  movers: { key: string; label: string; before: number; after: number }[];
  /** Defensive calls whose share moved most across it (how the defenses answered). */
  callMovers: { key: string; label: string; before: number; after: number }[];
}

/** Before and after a rule change: `ruleWindow` seasons each side (the change season counts as after). */
export function rulePage(rollups: readonly SeasonRollup[], lines: readonly SeasonLine[], season: number, cfg: InsightConfig = INSIGHT_CONFIG, vocab: Vocabulary = SIM): RulePage | null {
  const change = ruleChanges(lines).find((c) => c.season === season);
  if (!change) return null;
  const rs = sorted(rollups), hist = new Map(lines.map((h) => [h.season, h]));
  const b = rs.filter((r) => r.season < season && r.season >= season - cfg.ruleWindow), a = rs.filter((r) => r.season >= season && r.season < season + cfg.ruleWindow);
  const avg = (sub: SeasonRollup[], f: (r: SeasonRollup) => number | null | undefined): number | null => { const v = sub.map(f).filter((x): x is number => typeof x === 'number'); return v.length ? r3(mean(v)!) : null; };
  const pool = (sub: SeasonRollup[], cube: 'family' | 'call'): Map<string, number> => {
    const m = new Map<string, number>(), n = sub.reduce((x, r) => x + r.total[0], 0);
    for (const r of sub) for (const [k, l] of Object.entries(r.cubes[cube])) m.set(k, (m.get(k) ?? 0) + l[0] / (n || 1));
    return m;
  };
  const moved = (cube: 'family' | 'call', words: (k: string) => string): RulePage['movers'] => {
    const pb = pool(b, cube), pa = pool(a, cube), keys = [...new Set([...pb.keys(), ...pa.keys()])];
    return keys.map((k) => ({ key: k, label: words(k), before: r3(pb.get(k) ?? 0), after: r3(pa.get(k) ?? 0) }))
      .sort((x, y) => Math.abs(y.after - y.before) - Math.abs(x.after - x.before) || (x.key < y.key ? -1 : 1)).slice(0, 6);
  };
  const movers = moved('family', vocab.family), callMovers = moved('call', vocab.call);
  return {
    change,
    before: { from: b[0]?.season ?? season, to: b[b.length - 1]?.season ?? season - 1 }, after: { from: a[0]?.season ?? season, to: a[a.length - 1]?.season ?? season },
    rows: [
      { id: 'points', label: 'Points a game', before: avg(b, (r) => hist.get(r.season)?.pointsPerGame), after: avg(a, (r) => hist.get(r.season)?.pointsPerGame), unit: 'points' },
      { id: 'runShare', label: 'Runs called', before: avg(b, runShare), after: avg(a, runShare), unit: 'share' },
      { id: 'epa', label: 'Points added a play', before: avg(b, (r) => epaPerPlay(r.total)), after: avg(a, (r) => epaPerPlay(r.total)), unit: 'epa' },
      { id: 'yards', label: 'Yards a play', before: avg(b, (r) => yardsPerPlay(r.total)), after: avg(a, (r) => yardsPerPlay(r.total)), unit: 'yards' },
      { id: 'carrier', label: 'Ball carrier (median)', before: avg(b, (r) => medianCarrierLb(r)), after: avg(a, (r) => medianCarrierLb(r)), unit: 'lb' },
    ],
    movers,
    callMovers,
  };
}

// --- one season -----------------------------------------------------------------------------------------------------

export interface SeasonInsight {
  season: number;
  families: { key: string; label: string; share: number; epa: number; slot: number }[];
  calls: { key: string; label: string; share: number; epa: number }[];
  runShare: number;
  epa: number;
  carrierLb: number | null;
  facts: Fact[];
  records: SeasonRollup['records'];
  /** Family firsts this season (the snap a new idea was first run). */
  firsts: { family: string; label: string; at: Pointer }[];
}

export function seasonInsight(rollups: readonly SeasonRollup[], season: number, slots: Map<string, number> = colourSlots(rollups, 'family'), top = 8, vocab: Vocabulary = SIM): SeasonInsight | null {
  const rs = sorted(rollups), r = rs.find((x) => x.season === season);
  if (!r) return null;
  const seen = new Set(rs.filter((x) => x.season < season).flatMap((x) => Object.keys(x.cubes.family)));
  const list = (cube: 'family' | 'call', label: (k: string) => string) => Object.entries(r.cubes[cube]).sort((a, b) => b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1)).slice(0, top)
    .map(([key, l]) => ({ key, label: label(key), share: r3(r.total[0] ? l[0] / r.total[0] : 0), epa: r3(epaPerPlay(l)) }));
  return {
    season, families: list('family', vocab.family).map((x) => ({ ...x, slot: slots.get(x.key) ?? 0 })), calls: list('call', vocab.call),
    runShare: r3(runShare(r)), epa: r3(epaPerPlay(r.total)), carrierLb: medianCarrierLb(r),
    facts: whatChanged(rs, { from: season, to: season }), records: r.records,
    firsts: Object.entries(r.familyFirst).filter(([f]) => !seen.has(f)).map(([family, at]) => ({ family, label: vocab.family(family), at })).sort((a, b) => a.at.row - b.at.row),
  };
}

/** The share threshold the influences judge a takeover by (for captions). */
export const TAKEOVER_SHARE = DEFAULT_INFLUENCE_CONFIG.verdict.minShare;

// --- facts in words ---------------------------------------------------------------------------------------------

/** What a fact is about, for its link: a family's page, a rule change, or the season. */
export type FactTarget = { kind: 'family'; key: string } | { kind: 'rule'; season: number } | { kind: 'season'; season: number };

export const factTarget = (f: Fact): FactTarget =>
  f.influence === 'family' ? { kind: 'family', key: f.subject } : f.influence === 'rules' ? { kind: 'rule', season: f.season } : { kind: 'season', season: f.season };

/**
 * A fact's sentence with its keys in the source's words (the warehouse writes raw keys: `nickel|poach|0`, rule paths).
 * Only names are swapped; every number stays the evidence's.
 */
export function factWords(f: Fact, vocab: Vocabulary = SIM): string {
  const word = f.influence === 'family' ? vocab.family(f.subject) : f.influence === 'call' ? vocab.call(f.subject) : f.influence === 'rules' ? rulePathWords(f.subject).toLowerCase() : null;
  let s = word ? f.text.split(f.subject).join(word) : f.text;
  if (f.influence === 'rules') s = s.replace(/ from (\S+) to (\S+?)\.$/, (_m, a: string, b: string) => ` from ${ruleValueWords(a)} to ${ruleValueWords(b)}.`);
  // Who ran it first is a team id in the sentence.
  const team = f.evidence['team'];
  if (typeof team === 'string') s = s.replace(`, by ${team};`, () => `, by ${vocab.team(team).name};`);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
