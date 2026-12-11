/**
 * A snap's address in the Film Room: season > week > game > drive > snap. The key is the world and the store's
 * `PlayKey` (season, row: the index's row, the rollups' and the recall's); week and game are copied from the index,
 * the drive worked out from it (`driveColumn`), and the row's play number `n` and `check` (its `stateCheck`) copied
 * from the rows when they were read, as a match check: a re-sim or another store that doesn't hold the same play at
 * that row fails `addressMatches` instead of showing a different snap. Pure.
 */
import { SERIES_OUTCOMES } from '../../../engine/src/series/series';
import { COL, PLAY_KINDS, type Warehouse } from '../playlog';
import { playKeyId, type PlayKey } from '../store/recall';
import { findId, type Dictionary, type SeasonIndex } from '../warehouse';

export interface SnapAddress extends PlayKey {
  /** The league's world key (the store's). */
  world: string;
  /** The game's week as the log has it (-1 unknown), and its key in the season's log. */
  week: number;
  game: number;
  /** The drive in its game, from 1 (0: a kickoff, which starts no drive). */
  drive: number;
  /** From the rows, when they were read: the game's play number and the snap's state check. */
  n?: number;
  check?: number;
}

/** A stable id: the world and the play key. */
export const addressId = (a: Pick<SnapAddress, 'world' | 'season' | 'row'>): string => `${a.world}/${playKeyId(a)}`;

const drives = new WeakMap<SeasonIndex['cols']['game'], { kick: number; a: Uint16Array }>();
const KICKOFF = `kick:${PLAY_KINDS[PLAY_KINDS.indexOf('kickoff')]}`;
/** A scrimmage row's safety (a try's outcome is 0 or 2; a kick's isn't read here). */
const SAFETY = SERIES_OUTCOMES.indexOf('safety');

/**
 * Each row's drive in its game (1, 2, …; 0 for a kickoff), from the index alone. A drive is the snaps one offense
 * runs in a row: a new one starts when the offense changes, and after anything that ends a drive: a kick (a punt or
 * a field goal ends the drive it belongs to; a kickoff belongs to none), a try (after its touchdown), a safety.
 * `kickoff`: the family id of `kick:kickoff` in the index's dictionary (-1: none in it).
 */
export function driveColumn(idx: SeasonIndex, kickoff: number): Uint16Array {
  const hit = drives.get(idx.cols.game);
  if (hit && hit.kick === kickoff) return hit.a;
  const { game, off, type, down, family, outcome } = idx.cols, a = new Uint16Array(idx.rows);
  const st = new Map<number, { n: number; open: boolean; off: number }>();
  for (let i = 0; i < idx.rows; i++) {
    const g = game[i]!;
    let s = st.get(g);
    if (!s) { s = { n: 0, open: false, off: -1 }; st.set(g, s); }
    if (type[i] === 3) {
      a[i] = family[i] === kickoff || !s.open ? 0 : s.n;
      s.open = false;
      continue;
    }
    if (!s.open || off[i] !== s.off) { s.n++; s.open = true; s.off = off[i]!; }
    a[i] = s.n;
    // A try ends its touchdown's drive; a safety ends the drive it happened on.
    if (down[i] === 0 || outcome[i] === SAFETY) s.open = false;
  }
  drives.set(idx.cols.game, { kick: kickoff, a });
  return a;
}

/** The kickoff family's id in a dictionary (-1: no kickoff in it). */
export const kickoffId = (dict: Dictionary): number => findId(dict, 'families', KICKOFF);

export interface Drive { drive: number; off: number; rows: number[] }

/** A game's drives in order, each with its offense (a team id) and its rows (kicks that end it included). */
export function drivesOf(idx: SeasonIndex, game: number, dict: Dictionary): Drive[] {
  const col = driveColumn(idx, kickoffId(dict)), out: Drive[] = [];
  for (let i = 0; i < idx.rows; i++) {
    if (idx.cols.game[i] !== game || !col[i]) continue;
    const d = col[i]!;
    let x = out[out.length - 1];
    if (!x || x.drive !== d) { x = { drive: d, off: idx.cols.off[i]!, rows: [] }; out.push(x); }
    x.rows.push(i);
  }
  return out;
}

/** A row's address from its index (and its rows, when read: then `n` and `check` are copied for the match check). */
export function addressOf(world: string, idx: SeasonIndex, row: number, dict: Dictionary, wh?: Warehouse | null): SnapAddress {
  const wk = idx.cols.week[row]!;
  const a: SnapAddress = { world, season: idx.season, row, week: wk ? wk - 1 : -1, game: idx.cols.game[row]!, drive: driveColumn(idx, kickoffId(dict))[row]! };
  const r = wh?.plays[row];
  if (r) { a.n = r[COL.n]!; a.check = r[COL.check]!; }
  return a;
}

/** The log holds the addressed snap at its row: the same game, and the same play number and state check when the address has them. */
export function addressMatches(wh: Warehouse, a: SnapAddress): boolean {
  const r = wh.plays[a.row];
  if (!r || r[COL.game] !== a.game) return false;
  return (a.n === undefined || r[COL.n] === a.n) && (a.check === undefined || r[COL.check] === a.check);
}
