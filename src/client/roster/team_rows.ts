/**
 * The Teams table (pure): Ratings from the game's unit ratings, Stats from the grader's team results with the columns
 * the vendor's TEAM_TABLE names. A number that isn't there is null (shown as a dash).
 */
import { config as PKG, type ModelOutput } from '../../../vendor/nfl_data/index.ts';
import type { TeamResult } from '../../../vendor/nfl_data/model/types.ts';
import { unitRatings, type FranchiseState } from '../../franchise';

export interface TeamColumn { key: string; label: string; title: string; lowerIsBetter: boolean }
export interface TeamCell { v: number | null; text: string }
export interface TeamRow { id: string; abbr: string; name: string; mine: boolean; cells: TeamCell[] }
export interface TeamTableData { columns: TeamColumn[]; rows: TeamRow[]; sort: string }

export function ratingRows(state: FranchiseState, teamId: string): TeamTableData {
  const col = (key: string, label: string, title: string): TeamColumn => ({ key, label, title, lowerIsBetter: false });
  return {
    columns: [col('team', 'OVR', 'Team overall'), col('offense', 'OFF', 'Offense'), col('defense', 'DEF', 'Defense')],
    rows: state.league.teams.map((t) => {
      const u = unitRatings(state, t.id);
      return { id: t.id, abbr: t.abbreviation, name: `${t.city} ${t.nickname}`, mine: t.id === teamId, cells: [u.team, u.offense, u.defense].map((v) => ({ v, text: String(v) })) };
    }),
    sort: 'team',
  };
}

export const TEAM_SETS = (): { id: string; label: string }[] => Object.entries(PKG.TEAM_TABLE.sets).map(([id, s]) => ({ id, label: s.label }));

const signed = (x: number, d: number): string => `${x >= 0 ? '+' : ''}${x.toFixed(d)}`;
const plain = (v: number | null, d: number): TeamCell => ({ v, text: v === null ? '–' : v.toFixed(d) });
type Get = TeamColumn & { get: (t: TeamResult) => TeamCell };

export function statRows(state: FranchiseState, teamId: string, out: ModelOutput, setId: string): TeamTableData {
  const set = PKG.TEAM_TABLE.sets[setId] ?? Object.values(PKG.TEAM_TABLE.sets)[0]!;
  const sched = new Map((out.schedules ?? []).map((s) => [s.team, s] as const));
  const columns: Get[] = set.columns.flatMap((c): Get[] => {
    if (c === 'game') {
      return PKG.TEAM_SCHEDULE.stats.map((x, i) => ({
        key: `game:${i}`, label: x.label, title: `${x.title} per game`, lowerIsBetter: PKG.TEAM_TABLE.lowerIsBetterGame.includes(x.title),
        get: (t) => plain(sched.get(t.team)?.season.v[i] ?? null, x.decimals + PKG.TEAM_SCHEDULE.avgExtraDecimals),
      }));
    }
    if (c === 'units') return PKG.UNIT_KEYS.map((k) => ({ key: `unit:${k}`, label: PKG.UNITS[k].short, title: `${PKG.UNITS[k].long} grade`, lowerIsBetter: false, get: (t) => plain(t.units[k].grade, 0) }));
    if (c === 'line') return PKG.LINE_KEYS.map((k) => ({ key: `line:${k}`, label: PKG.LINE[k].label, title: `${PKG.LINE[k].label} grade`, lowerIsBetter: false, get: (t) => plain(t.line?.[k]?.grade ?? null, 0) }));
    const d = PKG.TEAM_TABLE.columns[c];
    const sgn = (v: number | null): TeamCell => ({ v, text: v === null ? '–' : signed(v, d.decimals) });
    const get: Record<typeof c, (t: TeamResult) => TeamCell> = {
      record: (t) => ({ v: t.wins + t.ties / 2, text: t.record }),
      odds: (t) => ({ v: t.playoffOdds, text: `${Math.round(t.playoffOdds * 100)}%` }),
      pointDiff: (t) => sgn(t.pointDiff / Math.max(1, t.wins + t.losses + t.ties)),
      epaO: (t) => sgn(sched.get(t.team)?.season.offEpa ?? null),
      epaD: (t) => sgn(sched.get(t.team)?.season.defEpa ?? null),
      strength: (t) => sgn(t.strength),
      schedLeft: (t) => plain(t.scheduleLeftRank, d.decimals),
    };
    return [{ key: c, label: d.label, title: d.title, lowerIsBetter: !!d.lowerIsBetter, get: get[c] }];
  });
  const byAbbr = new Map(state.league.teams.map((t) => [t.abbreviation, t] as const));
  return {
    columns: columns.map(({ key, label, title, lowerIsBetter }) => ({ key, label, title, lowerIsBetter })),
    rows: out.teams.map((r) => {
      const t = byAbbr.get(r.team);
      return { id: t?.id ?? r.team, abbr: r.team, name: r.name, mine: t?.id === teamId, cells: columns.map((c) => c.get(r)) };
    }),
    sort: columns.some((c) => c.key === set.sort) ? set.sort : columns[0]!.key,
  };
}

/** Rows by one column: the better end first unless `flip`; blanks last; ties by abbreviation. */
export function sortTeams(t: TeamTableData, key: string, flip: boolean): { rows: TeamRow[]; desc: boolean; key: string } {
  let i = t.columns.findIndex((c) => c.key === key);
  if (i < 0) i = Math.max(0, t.columns.findIndex((c) => c.key === t.sort));
  const desc = !t.columns[i]!.lowerIsBetter !== flip;
  const rows = [...t.rows].sort((a, b) => {
    const x = a.cells[i]!.v, y = b.cells[i]!.v;
    if (x === null || y === null) return x === y ? a.abbr.localeCompare(b.abbr) : x === null ? 1 : -1;
    return (desc ? y - x : x - y) || a.abbr.localeCompare(b.abbr);
  });
  return { rows, desc, key: t.columns[i]!.key };
}
