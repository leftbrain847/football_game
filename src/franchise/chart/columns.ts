/**
 * What the depth chart's tables show per position, computed purely: the slot's key ratings (the heaviest parts of
 * its fit) and the production columns that matter there, from the stat lines the game records (career/stats.ts:
 * only what the engine emitted; no targets or pass breakups yet, so no such columns). A column with no
 * data in the rows shown is left out rather than drawn as zeros.
 */
import { careerOf, playerCareer } from '../career/record';
import { addLines, unpackLine, type StatLine } from '../career/stats';
import { DEFAULT_FIT_CONFIG, type FitConfig, type FitKey } from '../fit';
import type { Position } from '../positions';
import type { FranchiseState, PlayerId } from '../types';
import { CHART_SLOTS, type ChartSlot } from './config';

/** One player's production in one scope: games, his stat line, game snaps at the slot's position (career only). */
export interface Production { gp: number; line: StatLine; snaps: number | null }

export type StatScope = 'season' | 'career';

export interface StatColumnDef {
  id: string;
  /** Header (short, so several fit a phone). */
  label: string;
  /** The header's tooltip. */
  help: string;
  decimals: number;
  /** The value, or null when it can't be had (a rate with no attempts). */
  value: (p: Production) => number | null;
}

const r = (n: number, d: number): number => (d > 0 ? n / d : NaN);
const rate = (n: number, d: number): number | null => (d > 0 ? n / d : null);
const of = (k: keyof StatLine) => (p: Production): number => p.line[k] ?? 0;

/** NFL passer rating (each part held to 0–2.375): a familiar number from attempts, completions, yards, TDs, picks. */
export function passerRating(l: StatLine): number | null {
  const a = l.pa ?? 0;
  if (a <= 0) return null;
  const c = (x: number): number => Math.max(0, Math.min(2.375, x));
  const parts = [c((r(l.pc ?? 0, a) - 0.3) * 5), c((r(l.py ?? 0, a) - 3) * 0.25), c(r(l.pt ?? 0, a) * 20), c(2.375 - r(l.pi ?? 0, a) * 25)];
  return (parts.reduce((s, x) => s + x, 0) / 6) * 100;
}

export const STAT_COLUMNS: Record<string, StatColumnDef> = {
  gp: { id: 'gp', label: 'GP', help: 'Games played', decimals: 0, value: (p) => p.gp },
  snaps: { id: 'snaps', label: 'Snaps', help: 'Game snaps at this position (games played from the hub)', decimals: 0, value: (p) => p.snaps },
  cmp: { id: 'cmp', label: 'Cmp%', help: 'Completion percentage', decimals: 1, value: (p) => { const v = rate(p.line.pc ?? 0, p.line.pa ?? 0); return v === null ? null : v * 100; } },
  pyd: { id: 'pyd', label: 'Pass yds', help: 'Passing yards', decimals: 0, value: of('py') },
  ptd: { id: 'ptd', label: 'Pass TD', help: 'Touchdown passes', decimals: 0, value: of('pt') },
  pint: { id: 'pint', label: 'INT', help: 'Interceptions thrown', decimals: 0, value: of('pi') },
  rate: { id: 'rate', label: 'Rate', help: 'Passer rating', decimals: 1, value: (p) => passerRating(p.line) },
  car: { id: 'car', label: 'Car', help: 'Carries', decimals: 0, value: of('ra') },
  ryd: { id: 'ryd', label: 'Rush yds', help: 'Rushing yards', decimals: 0, value: of('ry') },
  ypc: { id: 'ypc', label: 'YPC', help: 'Yards per carry', decimals: 1, value: (p) => rate(p.line.ry ?? 0, p.line.ra ?? 0) },
  rtd: { id: 'rtd', label: 'Rush TD', help: 'Rushing touchdowns', decimals: 0, value: of('rt') },
  rec: { id: 'rec', label: 'Rec', help: 'Catches', decimals: 0, value: of('rc') },
  cyd: { id: 'cyd', label: 'Rec yds', help: 'Receiving yards', decimals: 0, value: of('cy') },
  ypr: { id: 'ypr', label: 'Y/R', help: 'Yards per catch', decimals: 1, value: (p) => rate(p.line.cy ?? 0, p.line.rc ?? 0) },
  ctd: { id: 'ctd', label: 'Rec TD', help: 'Receiving touchdowns', decimals: 0, value: of('ct') },
  bt: { id: 'bt', label: 'BT', help: 'Broken tackles', decimals: 0, value: of('bt') },
  mv: { id: 'mv', label: 'Moves', help: 'Moves that beat a defender', decimals: 0, value: of('mv') },
  tk: { id: 'tk', label: 'Tkl', help: 'Tackles', decimals: 0, value: of('tk') },
  sk: { id: 'sk', label: 'Sacks', help: 'Sacks', decimals: 0, value: of('sk') },
  ik: { id: 'ik', label: 'INT', help: 'Interceptions', decimals: 0, value: of('ik') },
  fg: { id: 'fg', label: 'FG', help: 'Field goals made', decimals: 0, value: of('fgm') },
  fga: { id: 'fga', label: 'FGA', help: 'Field goals tried', decimals: 0, value: of('fga') },
  fgp: { id: 'fgp', label: 'FG%', help: 'Field goal percentage', decimals: 1, value: (p) => { const v = rate(p.line.fgm ?? 0, p.line.fga ?? 0); return v === null ? null : v * 100; } },
  fgl: { id: 'fgl', label: 'Long', help: 'Longest field goal made', decimals: 0, value: of('fgl') },
  xp: { id: 'xp', label: 'XP', help: 'Extra points made', decimals: 0, value: of('xpm') },
  xpp: { id: 'xpp', label: 'XP%', help: 'Extra point percentage', decimals: 1, value: (p) => { const v = rate(p.line.xpm ?? 0, p.line.xpa ?? 0); return v === null ? null : v * 100; } },
  pn: { id: 'pn', label: 'Punts', help: 'Punts', decimals: 0, value: of('pn') },
  pna: { id: 'pna', label: 'Avg', help: 'Yards a punt', decimals: 1, value: (p) => rate(p.line.pny ?? 0, p.line.pn ?? 0) },
  pnl: { id: 'pnl', label: 'Long', help: 'Longest punt', decimals: 0, value: of('pnl') },
};

/** The production columns per position, in order (only stats the game records). */
export const POSITION_STATS: Record<Position, readonly string[]> = {
  QB: ['gp', 'cmp', 'pyd', 'ptd', 'pint', 'rate', 'ryd'],
  RB: ['gp', 'car', 'ryd', 'ypc', 'rtd', 'rec', 'cyd', 'bt', 'mv'],
  WR: ['gp', 'rec', 'cyd', 'ypr', 'ctd', 'bt'],
  TE: ['gp', 'rec', 'cyd', 'ypr', 'ctd', 'bt'],
  OT: ['gp', 'snaps'], OG: ['gp', 'snaps'], C: ['gp', 'snaps'],
  DE: ['gp', 'tk', 'sk', 'ik'], DT: ['gp', 'tk', 'sk', 'ik'], LB: ['gp', 'tk', 'sk', 'ik'],
  CB: ['gp', 'tk', 'ik', 'sk'], S: ['gp', 'tk', 'ik', 'sk'],
  K: ['gp', 'fg', 'fga', 'fgp', 'fgl', 'xp', 'xpp'], P: ['gp', 'pn', 'pna', 'pnl'],
};

/** The columns for a slot's table: its position's, without any that has no data (null or 0) in every row. */
export function statColumnsFor(slot: ChartSlot, rows: readonly Production[]): StatColumnDef[] {
  return POSITION_STATS[CHART_SLOTS[slot].position].map((id) => STAT_COLUMNS[id]!).filter((c) => rows.some((p) => { const v = c.value(p); return v !== null && v !== 0 && Number.isFinite(v); }));
}

/** Short headers for the key-rating columns. */
export const FIT_SHORT: Partial<Record<FitKey, string>> = {
  speed: 'Spd', acceleration: 'Acc', agility: 'Agi', strength: 'Str', passBlock: 'PBlk', runBlock: 'RBlk', passRush: 'PRsh', blockShedding: 'Shed',
  tackling: 'Tak', hands: 'Hnd', routeRunning: 'Rte', coverage: 'Cov', awareness: 'Awr', throwPower: 'ThP', throwAccuracy: 'ThA', ballSecurity: 'Sec',
  elusiveness: 'Elu', kickPower: 'KPw', kickAccuracy: 'KAc', burst: 'Bur', trucking: 'Trk', vision: 'Vis', separation: 'Sep', passPro: 'PPro',
  drive: 'Push', pocket: 'Pkt', rush: 'Rush', runStop: 'RStp', ballSkills: 'Ball', range: 'Rng',
};

/** The slot's key ratings: the `n` heaviest parts of its fit (the slot's own weights if it has them), heaviest first. */
export function keyRatingsFor(slot: ChartSlot, n = 3, cfg: FitConfig = DEFAULT_FIT_CONFIG): FitKey[] {
  const spec = CHART_SLOTS[slot], w = spec.weights ?? cfg.weights[spec.position];
  return (Object.entries(w) as [FitKey, number][]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([k]) => k);
}

/**
 * A player's production in a scope. Season: the games played from the hub this season year. Career: every game from
 * the hub plus his simmed league seasons (`league`, the league's career totals, which the caller reads: they're
 * kept apart from the hub's games, so adding them counts nothing twice).
 */
export function productionOf(state: FranchiseState, id: PlayerId, scope: StatScope, slot: ChartSlot, league?: { gp: number; line: StatLine } | null): Production {
  const c = playerCareer(state, id), games = careerOf(state).games, year = state.clock.year;
  const mine = scope === 'season' ? c.l.filter((g) => games[g[0]!]?.y === year) : c.l;
  let line = mine.reduce<StatLine>((t, g) => addLines(t, unpackLine(g.slice(2))), {}), gp = mine.length;
  if (scope === 'career' && league) { line = addLines(line, league.line); gp += league.gp; }
  return { gp, line, snaps: scope === 'career' ? c.sn[CHART_SLOTS[slot].position] ?? 0 : null };
}
