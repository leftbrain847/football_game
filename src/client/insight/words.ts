/**
 * Numbers and keys in words for the insight screens: shares, points added, pounds, and each Explore column's values
 * (a team id, a down, a distance bucket, a field zone, a body bin). Pure: no DOM.
 */
import { DEFAULT_INDEX_CONFIG, PLAY_TYPES, type Dictionary, type Measure, type QueryColumn } from '../../league/warehouse';
import { MOVE_KINDS } from '../../../engine/src/config/moves';
import { moveLabel, type Vocabulary } from '../../league/insight';
import { weekWords } from '../../league/playweek';
import { PLAYOFF_WEEK } from '../../league/season';

export const pct = (v: number | null | undefined, digits = 0): string => (v === null || v === undefined ? '–' : `${(v * 100).toFixed(digits)}%`);
/** Points added, signed: "+0.12", "−0.04". */
export const epa = (v: number | null | undefined): string => (v === null || v === undefined ? '–' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`);
export const lb = (v: number | null | undefined): string => (v === null || v === undefined ? '–' : `${Math.round(v)} lb`);
export const one = (v: number | null | undefined): string => (v === null || v === undefined ? '–' : v.toFixed(1));
export const int = (v: number | null | undefined): string => (v === null || v === undefined ? '–' : Math.round(v).toLocaleString('en-US'));
export const span = (from: number, to: number): string => (from === to ? String(from) : `${from}–${to}`);
/** A week in a table's cell, as the play log counts it (the first is 1; the playoffs are past `PLAYOFF_WEEK`): "4", "Playoffs 1". */
export const weekCell = (week: number): string => (week < 0 ? '–' : week >= PLAYOFF_WEEK ? `Playoffs ${week - PLAYOFF_WEEK}` : String(week));
/** A name's possessive: "Louisville Gannets' staff", "Honolulu Tempest's staff". */
export const possessive = (name: string): string => (name.endsWith('s') ? `${name}'` : `${name}'s`);

/** A change between two values in the unit's words ("+14.0", "−1 pt", "+4 lb"); null when either is missing. */
export function delta(a: number | null, b: number | null, unit: 'share' | 'epa' | 'lb' | 'points' | 'count' | 'yards' | 'text'): string | null {
  if (a === null || b === null || unit === 'text') return null;
  const d = b - a, sign = d > 0 ? '+' : d < 0 ? '−' : '±', m = Math.abs(d);
  switch (unit) {
    case 'share': return `${sign}${(m * 100).toFixed(1)} pts`;
    case 'epa': return `${sign}${m.toFixed(2)}`;
    case 'lb': return `${sign}${Math.round(m)} lb`;
    case 'points': case 'yards': return `${sign}${m.toFixed(1)}`;
    case 'count': return `${sign}${Math.round(m)}`;
  }
}

export function unitWords(v: number | null, unit: 'share' | 'epa' | 'lb' | 'points' | 'count' | 'yards' | 'text'): string {
  switch (unit) {
    case 'share': return pct(v);
    case 'epa': return epa(v);
    case 'lb': return lb(v);
    case 'points': case 'yards': return one(v);
    case 'count': return int(v);
    case 'text': return '–';
  }
}

export const DOWN_WORDS = ['Try', '1st', '2nd', '3rd', '4th'];
/** Distance buckets (`distanceEdges` 4, 7, 11). */
export const DIST_WORDS = ['1–3 to go', '4–6 to go', '7–10 to go', '11+ to go'];
/** Field zones by yards to the goal (`zoneEdges` 10, 20, 50, 80). */
export const ZONE_WORDS = ['Inside the 10', 'Inside the 20', 'Their side', 'Own side', 'Backed up'];

/** What a measure is called and how its values read. */
export const MEASURE_WORDS: Record<Measure, { label: string; fmt: (v: number) => string; signed?: boolean }> = {
  snaps: { label: 'Snaps', fmt: int },
  share: { label: 'Share of snaps', fmt: (v) => pct(v, 1) },
  epa: { label: 'Points added', fmt: (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)}`, signed: true },
  epaPerPlay: { label: 'Points added a play', fmt: epa, signed: true },
  yards: { label: 'Yards', fmt: int },
  yardsPerPlay: { label: 'Yards a play', fmt: one },
  successes: { label: 'Successful plays', fmt: int },
  successRate: { label: 'Success rate', fmt: (v) => pct(v, 1) },
};

/** Counting carrier moves: what the measures mean there (warehouse `Query.table` 'moves'). */
export const MOVE_MEASURE_WORDS: Partial<Record<Measure, { label: string; fmt: (v: number) => string; signed?: boolean }>> = {
  snaps: { label: 'Tries', fmt: int },
  share: { label: 'Share of moves', fmt: (v) => pct(v, 1) },
  successes: { label: 'Tackles broken', fmt: int },
  successRate: { label: 'Win rate', fmt: (v) => pct(v, 1) },
  yards: { label: 'Yards after', fmt: int },
  yardsPerPlay: { label: 'Yards after a try', fmt: one },
};

export const COLUMN_WORDS: Partial<Record<QueryColumn, string>> = {
  move: 'Carrier\'s first move', won: 'Beat his man', moveWins: 'Tackles broken by a move',
  season: 'Season', family: 'Concept', call: 'Defense', off: 'Offense', def: 'Defense (team)', down: 'Down', dist: 'Distance', zone: 'Field zone', type: 'Run or pass', body: 'Ball carrier', program: 'Play', week: 'Week',
};

/** One value of a column in words. */
export function valueWords(col: QueryColumn, v: number, dict: Dictionary, vocab: Vocabulary): string {
  switch (col) {
    case 'season': return String(v);
    case 'family': { const k = dict.families[v]; return k ? vocab.family(k) : '–'; }
    case 'call': { const k = dict.calls[v]; return k ? vocab.call(k) : '–'; }
    case 'off': case 'def': { const k = dict.teams[v]; return k ? vocab.team(k).name : '–'; }
    case 'program': { const k = dict.programs[v]; return k ? vocab.program(k) : '–'; }
    case 'down': return DOWN_WORDS[v] ?? `${v}th`;
    case 'dist': return DIST_WORDS[v] ?? String(v);
    case 'zone': return ZONE_WORDS[v] ?? String(v);
    case 'type': { const t = PLAY_TYPES[v] ?? 'other'; return t.charAt(0).toUpperCase() + t.slice(1); }
    case 'body': return v === 0 ? 'No carrier' : `${(v - 1) * DEFAULT_INDEX_CONFIG.weightBinLb}–${v * DEFAULT_INDEX_CONFIG.weightBinLb - 1} lb`;
    // The index keeps the week + 1 (0: not known).
    case 'week': return v === 0 ? '–' : weekWords(v - 1);
    case 'move': return v === 0 ? 'No move' : moveLabel(MOVE_KINDS[v - 1] ?? '');
    case 'won': return v ? 'Broke the tackle' : 'Held up';
    default: return String(v);
  }
}
