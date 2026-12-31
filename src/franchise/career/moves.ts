/**
 * A player's carrier moves in plain numbers, from any stat line (a game's box, a season, a career): tries and tackles
 * broken by each move, the win rate, and on defense the moves that beat him and the ones he stopped. Counted from the
 * box keys the engine's own `move` events fill (stats.ts `MOVE_STAT_KEYS`); a rate needs `minTries` tries. Pure.
 */
import { countOf } from '../words';
import type { StatKey, StatLine } from './stats';

export const MOVE_LINE_CONFIG = {
  /** A win rate is shown from this many tries (fewer: it says nothing yet). */
  minTries: 10,
};
export type MoveLineConfig = typeof MOVE_LINE_CONFIG;

/** Each move kind: its words, its box keys and its player-line columns (warehouse/lines.ts). */
export const MOVE_STATS = [
  { move: 'juke', label: 'Juke', plural: 'jukes', tried: 'jk', won: 'jkw', col: 'jukes', colWon: 'jukes_won' },
  { move: 'spin', label: 'Spin', plural: 'spins', tried: 'sn', won: 'snw', col: 'spins', colWon: 'spins_won' },
  { move: 'stiffArm', label: 'Stiff-arm', plural: 'stiff-arms', tried: 'sa', won: 'saw', col: 'stiff_arms', colWon: 'stiff_arms_won' },
  { move: 'truck', label: 'Truck', plural: 'trucks', tried: 'tr', won: 'trw', col: 'trucks', colWon: 'trucks_won' },
  { move: 'hurdle', label: 'Hurdle', plural: 'hurdles', tried: 'hd', won: 'hdw', col: 'hurdles', colWon: 'hurdles_won' },
] as const satisfies readonly { move: string; label: string; plural: string; tried: StatKey; won: StatKey; col: string; colWon: string }[];
export type MoveStat = (typeof MOVE_STATS)[number];
export const moveStat = (move: string): MoveStat | undefined => MOVE_STATS.find((m) => m.move === move);

export interface MoveKindLine { move: string; label: string; tries: number; won: number; rate: number | null }
export interface MoveSummary {
  kinds: MoveKindLine[];
  tries: number;
  /** Tackles broken by a move. */
  won: number;
  rate: number | null;
  /** On defense: moves that beat him, moves he stopped, and his stop rate. */
  beaten: number;
  stopped: number;
  stopRate: number | null;
}

const rate = (won: number, tries: number, cfg: MoveLineConfig): number | null => (tries >= cfg.minTries ? won / tries : null);

/** The moves in a stat line. */
export function movesOf(l: StatLine, cfg: MoveLineConfig = MOVE_LINE_CONFIG): MoveSummary {
  const g = (k: StatKey): number => l[k] ?? 0;
  const kinds = MOVE_STATS.map((m) => ({ move: m.move, label: m.label, tries: g(m.tried), won: g(m.won), rate: rate(g(m.won), g(m.tried), cfg) }));
  const tries = kinds.reduce((a, k) => a + k.tries, 0), won = kinds.reduce((a, k) => a + k.won, 0), beaten = g('mb'), stopped = g('ms');
  return { kinds, tries, won, rate: rate(won, tries, cfg), beaten, stopped, stopRate: rate(stopped, beaten + stopped, cfg) };
}

/** A stat line from a player-line row (nflverse-style columns: `jukes`, `jukes_won`, …, `def_beaten_by_move`, `def_moves_stopped`). */
export function moveLineOfRow(r: Readonly<Record<string, unknown>>): StatLine {
  const n = (k: string): number => { const v = r[k]; return typeof v === 'number' && Number.isFinite(v) ? v : 0; };
  const out: StatLine = {};
  for (const m of MOVE_STATS) { if (n(m.col)) out[m.tried] = n(m.col); if (n(m.colWon)) out[m.won] = n(m.colWon); }
  if (n('def_beaten_by_move')) out.mb = n('def_beaten_by_move');
  if (n('def_moves_stopped')) out.ms = n('def_moves_stopped');
  return out;
}

/** "3 of 5 jukes, 1 of 2 trucks": what he tried and broke, only the moves he made. */
export function moveWords(l: StatLine): string[] {
  const s = movesOf(l, { minTries: Infinity }), out: string[] = [];
  const kinds = s.kinds.filter((k) => k.tries).map((k) => `${k.won} of ${k.tries} ${k.tries === 1 ? k.label.toLowerCase() : MOVE_STATS.find((m) => m.move === k.move)!.plural}`);
  if (kinds.length) out.push(`Moves: ${kinds.join(', ')}`);
  if (s.beaten || s.stopped) out.push(`Beaten by ${countOf(s.beaten, 'move')}, stopped ${s.stopped}`);
  return out;
}
