/**
 * Influences: the things that can take over a league (a concept family, a defensive call, the bodies carrying the
 * ball, the run/pass mix, the rules) as a registry. Each entry turns season rollups into a series per season and
 * judges it into facts. `whatChanged` runs them all over a window of seasons: took over, faded, first appeared, rule
 * changed, shifted. Each fact carries its numbers and a pointer to a snap where there is one. Facts are counted from
 * the rollups, never invented. Adding an influence = adding one entry to `INFLUENCES`. Pure.
 */
import type { DeepPartial, GameConfig } from '../../../engine/src';
import { dominantOf } from '../longrun/verdict';
import { RULEBOOK, ruleValue, ruleWords } from '../rulebook';
import { DEFAULT_INFLUENCE_CONFIG, type InfluenceConfig } from './config';
import { epaPerPlay, shareIn, type Pointer, type SeasonRollup } from './rollup';

export type FactKind = 'tookOver' | 'faded' | 'firstAppeared' | 'shifted' | 'ruleChanged';

export interface Fact {
  influence: string;
  kind: FactKind;
  season: number;
  /** What changed: a family, a call, `median carrier`, `run share`, a rule path. */
  subject: string;
  /** The fact in plain words, from the evidence alone. */
  text: string;
  evidence: Record<string, number | string>;
  /** A snap that shows it (the season's first snap of the family …), when there is one. */
  pointer?: Pointer;
}

/** A value per season (null: nothing to measure that season). */
export interface Series { seasons: number[]; lines: Record<string, (number | null)[]> }

export interface Influence {
  id: string;
  label: string;
  series(rs: readonly SeasonRollup[], cfg: InfluenceConfig): Series;
  facts(rs: readonly SeasonRollup[], cfg: InfluenceConfig): Fact[];
}

const pct = (x: number): string => `${Math.round(x * 1000) / 10}%`;
const pts = (x: number): string => (Math.round(x * 100) / 100).toFixed(2);
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

/** Each key's share of its cube per season. */
function shareSeries(rs: readonly SeasonRollup[], cube: 'family' | 'call'): Series {
  const keys = [...new Set(rs.flatMap((r) => Object.keys(r.cubes[cube])))].sort();
  return { seasons: rs.map((r) => r.season), lines: Object.fromEntries(keys.map((k) => [k, rs.map((r) => r3(shareIn(r, cube, k)))])) };
}

/** Facts when a value moves by `min` or more over `window` seasons (once per window, so a slow slide isn't told every year). */
function shifts(id: string, subject: string, unit: (v: number) => string, s: Series, line: string, min: number, window: number): Fact[] {
  const v = s.lines[line] ?? [], out: Fact[] = [];
  let last = -Infinity;
  for (let i = window; i < v.length; i++) {
    const a = v[i - window], b = v[i];
    if (a == null || b == null || Math.abs(b - a) < min || i - last < window) continue;
    last = i;
    out.push({
      influence: id, kind: 'shifted', season: s.seasons[i]!, subject,
      text: `${subject} went from ${unit(a)} in season ${s.seasons[i - window]} to ${unit(b)} in season ${s.seasons[i]}.`,
      evidence: { from: a, to: b, fromSeason: s.seasons[i - window]!, change: r3(b - a) },
    });
  }
  return out;
}

/** The median carrier weight of a season in pounds, read within its bin (null: no carriers). */
export function medianCarrierLb(r: SeasonRollup, binLb: number = DEFAULT_INFLUENCE_CONFIG.weightBinLb): number | null {
  const bins = Object.entries(r.cubes.body).filter(([k]) => k !== 'none').map(([k, l]) => [Number(k), l[0]] as const).sort((a, b) => a[0] - b[0]);
  const n = bins.reduce((x, [, c]) => x + c, 0);
  if (!n) return null;
  let acc = 0;
  for (const [lb, c] of bins) { if ((acc + c) * 2 >= n) return Math.round((lb + (binLb * (n / 2 - acc)) / c) * 10) / 10; acc += c; }
  return bins[bins.length - 1]![0];
}

/** Every rule path whose value differs between two rulebooks: [path, before, after] (JSON text; `standard` = unset). */
export function ruleDiff(a: unknown, b: unknown, path = ''): [string, string, string][] {
  const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
  if (isObj(a) || isObj(b)) {
    const ao = isObj(a) ? a : {}, bo = isObj(b) ? b : {};
    return [...new Set([...Object.keys(ao), ...Object.keys(bo)])].sort().flatMap((k) => ruleDiff(ao[k], bo[k], path ? `${path}.${k}` : k));
  }
  const show = (x: unknown): string => (x === undefined ? 'standard' : JSON.stringify(x));
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [[path, show(a), show(b)]];
}

const familyInfluence: Influence = {
  id: 'family',
  label: 'Concept families',
  series: (rs) => shareSeries(rs, 'family'),
  facts(rs, cfg) {
    const out: Fact[] = [];
    const dom = rs.map((r) => dominantOf({ season: r.season, year: r.season, snaps: r.total[0], epa: r.total[1], families: Object.fromEntries(Object.entries(r.cubes.family).map(([k, l]) => [k, [l[0], l[1]]])) }, cfg.verdict));
    rs.forEach((r, i) => {
      const f = dom[i], prev = i ? dom[i - 1] : null;
      if (f && f !== prev) {
        let len = 1;
        while (dom[i + len] === f) len++;
        const share = shareIn(r, 'family', f), epa = epaPerPlay(r.cubes.family[f]), lg = epaPerPlay(r.total);
        out.push({
          influence: 'family', kind: 'tookOver', season: r.season, subject: f,
          text: `${f} took over in season ${r.season}: ${pct(share)} of snaps at ${pts(epa)} EPA per play (league ${pts(lg)}), dominant ${len} season${len === 1 ? '' : 's'}.`,
          evidence: { share: r3(share), epaPerPlay: r3(epa), leagueEpaPerPlay: r3(lg), seasons: len }, pointer: r.familyFirst[f]!,
        });
      }
      if (prev && prev !== f) {
        const share = shareIn(r, 'family', prev), epa = epaPerPlay(r.cubes.family[prev]);
        out.push({
          influence: 'family', kind: 'faded', season: r.season, subject: prev,
          text: `${prev} stopped dominating in season ${r.season}: ${pct(share)} of snaps at ${pts(epa)} EPA per play.`,
          evidence: { share: r3(share), epaPerPlay: r3(epa) },
        });
      }
    });
    if (rs.length) {
      const base = rs[0]!.season, best = new Map<string, number>();
      for (const r of rs) for (const k of Object.keys(r.cubes.family)) best.set(k, Math.max(best.get(k) ?? 0, shareIn(r, 'family', k)));
      const seen = new Set<string>();
      for (const r of rs) {
        for (const [fam, p] of Object.entries(r.familyFirst)) {
          if (seen.has(fam)) continue;
          seen.add(fam);
          if (r.season === base || (best.get(fam) ?? 0) < cfg.appearMinShare) continue;
          out.push({
            influence: 'family', kind: 'firstAppeared', season: r.season, subject: fam,
            text: `${fam} was first run in season ${r.season}, by ${p.team}; its best season reached ${pct(best.get(fam)!)} of snaps.`,
            evidence: { team: p.team, peakShare: r3(best.get(fam)!) }, pointer: p,
          });
        }
      }
    }
    return out;
  },
};

const callInfluence: Influence = {
  id: 'call',
  label: 'Defensive calls',
  series: (rs) => shareSeries(rs, 'call'),
  facts(rs, cfg) {
    const out: Fact[] = [];
    const keys = [...new Set(rs.flatMap((r) => Object.keys(r.cubes.call)))].sort();
    for (const k of keys) {
      let on = false;
      rs.forEach((r, i) => {
        const share = shareIn(r, 'call', k), now = share >= cfg.callShare;
        if (now !== on && (i > 0 || now)) {
          const epa = epaPerPlay(r.cubes.call[k]);
          out.push({
            influence: 'call', kind: now ? 'tookOver' : 'faded', season: r.season, subject: k,
            text: now ? `${k} took over in season ${r.season}: called on ${pct(share)} of snaps, ${pts(epa)} EPA per play allowed.` : `${k} fell to ${pct(share)} of snaps in season ${r.season}.`,
            evidence: { share: r3(share), epaPerPlayAllowed: r3(epa) },
          });
        }
        on = now;
      });
    }
    return out;
  },
};

const bodyInfluence: Influence = {
  id: 'body',
  label: 'Ball carriers’ bodies',
  series: (rs, cfg) => ({ seasons: rs.map((r) => r.season), lines: { medianLb: rs.map((r) => medianCarrierLb(r, cfg.weightBinLb)) } }),
  facts: (rs, cfg) => shifts('body', 'The median ball carrier', (v) => `${v} lb`, bodyInfluence.series(rs, cfg), 'medianLb', cfg.bodyShiftLb, cfg.bodyWindow),
};

const mixInfluence: Influence = {
  id: 'mix',
  label: 'Run/pass mix',
  series: (rs) => ({
    seasons: rs.map((r) => r.season),
    lines: { runShare: rs.map((r) => { const run = r.cubes.type.run?.[0] ?? 0, pass = r.cubes.type.pass?.[0] ?? 0; return run + pass ? r3(run / (run + pass)) : null; }) },
  }),
  facts: (rs, cfg) => shifts('mix', 'The run share', pct, mixInfluence.series(rs, cfg), 'runShare', cfg.mixShift, cfg.mixWindow),
};

/** Each move kind's attempts and wins in a season (from the moves cube; empty on rollups from before moves). */
export function moveTotals(r: SeasonRollup): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  for (const [k, l] of Object.entries(r.moves ?? {})) { const m = k.slice(0, k.indexOf('|')), o = (out[m] ??= [0, 0]); o[0] += l[0]; o[1] += l[3]; }
  return out;
}

const MOVE_NAMES: Record<string, string> = { juke: 'juke', spin: 'spin', stiffArm: 'stiff-arm', truck: 'truck', hurdle: 'hurdle' };
export const moveName = (m: string): string => MOVE_NAMES[m] ?? m;

const moveInfluence: Influence = {
  id: 'moves',
  label: 'Ball carriers’ moves',
  series(rs, cfg) {
    const tots = rs.map(moveTotals), kinds = [...new Set(tots.flatMap((t) => Object.keys(t)))].sort();
    const lines: Record<string, (number | null)[]> = {};
    for (const k of kinds) {
      lines[`${k}:share`] = tots.map((t) => { const all = Object.values(t).reduce((a, v) => a + v[0], 0); return all >= cfg.moveMinAttempts ? r3((t[k]?.[0] ?? 0) / all) : null; });
      lines[`${k}:win`] = tots.map((t) => { const v = t[k]; return v && v[0] >= cfg.moveMinAttempts ? r3(v[1] / v[0]) : null; });
    }
    return { seasons: rs.map((r) => r.season), lines };
  },
  facts(rs, cfg) {
    const s = moveInfluence.series(rs, cfg), kinds = [...new Set(Object.keys(s.lines).map((k) => k.split(':')[0]!))];
    return kinds.flatMap((k) => [
      ...shifts('moves', `The ${moveName(k)}’s share of carrier moves`, pct, s, `${k}:share`, cfg.moveShift, cfg.moveWindow),
      ...shifts('moves', `The ${moveName(k)}’s win rate`, pct, s, `${k}:win`, cfg.moveShift, cfg.moveWindow),
    ]);
  },
};

/**
 * One season's rule changes as facts: one per changed setting, except that a preset rule (the game clock, which writes
 * a dozen settings at once) is one fact in its rulebook words, "Game clock from Standard (…) to 7.5 min · ~68 snaps".
 */
function ruleFacts(before: DeepPartial<GameConfig>, after: DeepPartial<GameConfig>, season: number): Fact[] {
  const presets = RULEBOOK.filter((x) => x.kind === 'preset'), out: Fact[] = [], told = new Set<string>();
  for (const [path, b, a] of ruleDiff(before, after)) {
    const r = presets.find((x) => x.paths.some((p) => path === p.join('.') || path.startsWith(`${p.join('.')}.`)));
    if (!r) { out.push({ influence: 'rules', kind: 'ruleChanged', season, subject: path, text: `Season ${season} changed ${path} from ${b} to ${a}.`, evidence: { before: b, after: a } }); continue; }
    if (told.has(r.id)) continue;
    told.add(r.id);
    const wb = ruleWords(r, ruleValue(before, r)), wa = ruleWords(r, ruleValue(after, r));
    out.push({ influence: 'rules', kind: 'ruleChanged', season, subject: r.id, text: `Season ${season} changed the ${r.label.toLowerCase()} from ${wb} to ${wa}.`, evidence: { before: wb, after: wa } });
  }
  return out;
}

const rulesInfluence: Influence = {
  id: 'rules',
  label: 'Rule eras',
  series: (rs) => {
    const eras: number[] = [];
    rs.forEach((r, i) => eras.push(i && JSON.stringify(r.rules) !== JSON.stringify(rs[i - 1]!.rules) ? eras[i - 1]! + 1 : (eras[i - 1] ?? 0)));
    return { seasons: rs.map((r) => r.season), lines: { era: eras } };
  },
  facts: (rs) => rs.flatMap((r, i) => (i === 0 ? [] : ruleFacts(rs[i - 1]!.rules, r.rules, r.season))),
};

/** The registry: add an influence by adding an entry. */
export const INFLUENCES: readonly Influence[] = [familyInfluence, callInfluence, bodyInfluence, mixInfluence, moveInfluence, rulesInfluence];

const KIND_ORDER: FactKind[] = ['ruleChanged', 'tookOver', 'faded', 'firstAppeared', 'shifted'];

/** What changed in seasons `window.from`–`window.to` (judged over every rollup, so a fade sees the reign before it). */
export function whatChanged(rollups: readonly SeasonRollup[], window: { from: number; to: number }, o: { influences?: readonly Influence[]; cfg?: InfluenceConfig } = {}): Fact[] {
  const rs = [...rollups].sort((a, b) => a.season - b.season), cfg = o.cfg ?? DEFAULT_INFLUENCE_CONFIG, reg = o.influences ?? INFLUENCES;
  return reg.flatMap((inf, k) => inf.facts(rs, cfg).map((f) => [f, k] as const))
    .filter(([f]) => f.season >= window.from && f.season <= window.to)
    .sort(([a, ka], [b, kb]) => a.season - b.season || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || ka - kb || (a.subject < b.subject ? -1 : a.subject > b.subject ? 1 : 0))
    .map(([f]) => f);
}
