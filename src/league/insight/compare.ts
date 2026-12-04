/**
 * Compare mode and player seasons, over any two sources (a real NFL season against a sim season, two sim seasons,
 * two eras of one league). Only what every source has in common is compared side by side: the run/pass mix, points
 * added and yards a play, success rate, points a game, the down-and-distance mix and how each fares, the ball
 * carriers' weight. Each side's own concepts and calls are listed in its own words (a real dataset's groups need not
 * be this game's concept families). Player seasons read the contract's nflverse-named rows. Pure.
 */
import { epaPerPlay, medianCarrierLb, successRate, yardsPerPlay, type Line, type SeasonRollup } from '../warehouse';
import { runShare } from './model';
import type { InsightSource, PlayerSeasonRow } from './source';

const r3 = (x: number): number => Math.round(x * 1000) / 1000;
const r1 = (x: number): number => Math.round(x * 10) / 10;

/** One side of a comparison: a source and the seasons (inclusive) pooled from it. */
export interface Side { source: InsightSource; from: number; to: number }

/** Rollups of a span pooled into one (cubes summed; firsts and records left out). */
export function pooled(rs: readonly SeasonRollup[]): SeasonRollup | null {
  if (!rs.length) return null;
  const out: SeasonRollup = { v: 1, season: rs[0]!.season, total: [0, 0, 0, 0], cubes: { family: {}, call: {}, off: {}, def: {}, body: {}, situation: {}, type: {} }, familyFirst: {}, programTeams: {}, records: { longest: null, biggestEpa: null }, rules: {} };
  const add = (a: Line, b: Readonly<Line>): void => { a[0] += b[0]; a[1] += b[1]; a[2] += b[2]; a[3] += b[3]; };
  for (const r of rs) {
    add(out.total, r.total);
    for (const [cube, keys] of Object.entries(r.cubes) as [keyof SeasonRollup['cubes'], Record<string, Line>][]) {
      for (const [k, l] of Object.entries(keys)) add((out.cubes[cube][k] ??= [0, 0, 0, 0]), l);
    }
  }
  return out;
}

export interface CompareRow { id: string; label: string; a: number | null; b: number | null; unit: 'share' | 'epa' | 'yards' | 'points' | 'lb' }
export interface SituationRow { key: string; label: string; aShare: number; bShare: number; aEpa: number | null; bEpa: number | null }
export interface CompareSide { label: string; origin: string; seasons: string; top: { label: string; share: number; epa: number }[]; calls: { label: string; share: number; epa: number }[] }
export interface Comparison { a: CompareSide; b: CompareSide; rows: CompareRow[]; situations: SituationRow[] }

const DOWN_WORDS = ['', '1st', '2nd', '3rd', '4th'];
const DIST_WORDS = ['short', 'medium', 'long', 'very long'];
/** "3|1|2" (down | distance bucket | field zone) → "3rd and medium". */
export const situationWords = (k: string): string => { const [d = '0', dist = '0'] = k.split('|'); return `${DOWN_WORDS[Number(d)] ?? `${d}th`} and ${DIST_WORDS[Number(dist)] ?? dist}`; };

/** Two sides of a comparison, as numbers both have and each side's own words. */
export function compare(a: Side, b: Side, top = 6): Comparison | null {
  const span = (s: Side): SeasonRollup[] => s.source.rollups().filter((r) => r.season >= s.from && r.season <= s.to);
  const ra = pooled(span(a)), rb = pooled(span(b));
  if (!ra || !rb) return null;
  const pts = (s: Side): number | null => { const v = s.source.seasonLines().filter((l) => l.season >= s.from && l.season <= s.to && l.pointsPerGame !== null).map((l) => l.pointsPerGame!); return v.length ? r1(v.reduce((x, y) => x + y, 0) / v.length) : null; };
  const side = (s: Side, r: SeasonRollup): CompareSide => {
    const list = (cube: 'family' | 'call', words: (k: string) => string) => Object.entries(r.cubes[cube]).sort((x, y) => y[1][0] - x[1][0] || (x[0] < y[0] ? -1 : 1)).slice(0, top)
      .map(([k, l]) => ({ label: words(k), share: r3(r.total[0] ? l[0] / r.total[0] : 0), epa: r3(epaPerPlay(l)) }));
    return { label: s.source.label, origin: s.source.origin, seasons: s.from === s.to ? String(s.from) : `${s.from}–${s.to}`, top: list('family', s.source.vocabulary.family), calls: list('call', s.source.vocabulary.call) };
  };
  // Situations by down and distance (field zone pooled), the share of snaps in each and how each side fared there.
  const sit = (r: SeasonRollup): Map<string, Line> => {
    const m = new Map<string, Line>();
    for (const [k, l] of Object.entries(r.cubes.situation)) { const [d, dist] = k.split('|'); const key = `${d}|${dist}`; const x = m.get(key) ?? [0, 0, 0, 0]; x[0] += l[0]; x[1] += l[1]; x[2] += l[2]; x[3] += l[3]; m.set(key, x); }
    return m;
  };
  const sa = sit(ra), sb = sit(rb), keys = [...new Set([...sa.keys(), ...sb.keys()])].sort();
  return {
    a: side(a, ra), b: side(b, rb),
    rows: [
      { id: 'runShare', label: 'Runs called', a: r3(runShare(ra)), b: r3(runShare(rb)), unit: 'share' },
      { id: 'epa', label: 'Points added a play', a: r3(epaPerPlay(ra.total)), b: r3(epaPerPlay(rb.total)), unit: 'epa' },
      { id: 'yards', label: 'Yards a play', a: r1(yardsPerPlay(ra.total)), b: r1(yardsPerPlay(rb.total)), unit: 'yards' },
      { id: 'success', label: 'Successful plays', a: r3(successRate(ra.total)), b: r3(successRate(rb.total)), unit: 'share' },
      { id: 'points', label: 'Points a game', a: pts(a), b: pts(b), unit: 'points' },
      { id: 'carrier', label: 'Ball carrier (median)', a: medianCarrierLb(ra), b: medianCarrierLb(rb), unit: 'lb' },
    ],
    situations: keys.map((k) => {
      const x = sa.get(k), y = sb.get(k);
      return { key: k, label: situationWords(k), aShare: r3(x ? x[0] / ra.total[0] : 0), bShare: r3(y ? y[0] / rb.total[0] : 0), aEpa: x && x[0] ? r3(epaPerPlay(x)) : null, bEpa: y && y[0] ? r3(epaPerPlay(y)) : null };
    }).filter((r) => r.aShare >= 0.01 || r.bShare >= 0.01),
  };
}

// --- player seasons -------------------------------------------------------------------------------------------------

/** A stat the boards rank by: its contract column and words. */
export interface StatSpec { id: keyof PlayerSeasonRow & string; label: string; unit: string; positions?: string[] }
export const PLAYER_STATS: readonly StatSpec[] = [
  { id: 'passing_yards', label: 'Passing yards', unit: 'yds', positions: ['QB'] },
  { id: 'passing_tds', label: 'Passing TDs', unit: 'TD', positions: ['QB'] },
  { id: 'rushing_yards', label: 'Rushing yards', unit: 'yds' },
  { id: 'rushing_tds', label: 'Rushing TDs', unit: 'TD' },
  { id: 'receiving_yards', label: 'Receiving yards', unit: 'yds' },
  { id: 'receptions', label: 'Receptions', unit: 'rec' },
  { id: 'fantasy_points_ppr', label: 'Fantasy points (PPR)', unit: 'pts' },
];

export interface BoardRow { player_id: string; name: string; position: string; team: string; games: number; value: number; perGame: number; weight: number | null }
export interface Board { stat: StatSpec; rows: BoardRow[] }

const num = (r: PlayerSeasonRow, k: StatSpec['id']): number => { const v = r[k]; return typeof v === 'number' && Number.isFinite(v) ? v : 0; };

/** A season's leaders for each stat from the contract's player-season rows (any source). */
export function playerBoards(rows: readonly PlayerSeasonRow[], top = 10, stats: readonly StatSpec[] = PLAYER_STATS): Board[] {
  return stats.map((stat) => ({
    stat,
    rows: rows.filter((r) => (!stat.positions || stat.positions.includes(r.position)) && num(r, stat.id) > 0)
      .sort((a, b) => num(b, stat.id) - num(a, stat.id) || (a.player_id < b.player_id ? -1 : 1)).slice(0, top)
      .map((r) => ({ player_id: r.player_id, name: r.player_name, position: r.position, team: r.recent_team, games: r.games, value: num(r, stat.id), perGame: r.games ? r1(num(r, stat.id) / r.games) : 0, weight: r.weight ?? null })),
  })).filter((b) => b.rows.length);
}

/** Fantasy points from counting stats (nflverse's standard scoring; `ppr` adds a point a catch) when a row has none. */
export function fantasyPoints(r: PlayerSeasonRow, ppr = 1): number {
  const v = (k: StatSpec['id']): number => num(r, k);
  return r1(v('passing_yards') / 25 + v('passing_tds') * 4 - v('interceptions') * 2 + v('rushing_yards') / 10 + v('rushing_tds') * 6 + v('receiving_yards') / 10 + v('receiving_tds') * 6 + v('receptions') * ppr);
}
