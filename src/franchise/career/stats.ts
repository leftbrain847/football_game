/**
 * Box score from the engine's own events: one play's events (every `step`'s, in order) plus who was on the field
 * give each franchise player's stat line for that play. Nothing is estimated: a stat exists only if the sim emitted
 * the event. Pure and deterministic.
 *
 * Attribution: the passer is the play's QB; a carry starts with a handoff, a direct snap, a QB scramble (or the QB
 * keeping a designed run), a catch,
 * a lateral or an interception, and broken tackles and moves go to whoever carries the ball at that moment. Yards are
 * the series' yards for the play (where the ball was spotted), credited to the carry that started it (rushing for a
 * run, receiving and passing for a completion).
 */
import { passerOf, ruledEvents, type HouseRuling, type KickResult, type PlayState, type SeriesOutcome, type SimEvent } from '../../../engine/src';
import type { LineupPlayer } from '../bridge';
import type { PlayerId } from '../types';

/**
 * Stat keys in storage order (a stored line is an array in this order, so never reorder; add new keys at the end).
 * pa/pc/py/pt/pi passing attempts, completions, yards, touchdowns, interceptions thrown; ra/ry/rt rushing; rc/cy/ct
 * receiving; tk tackles; sk sacks; ik interceptions made; bt broken tackles; mv moves that beat a defender.
 * Moves by kind on the carrier (a person's or the AI's, aimed at a man): jk/jkw jukes tried/won, sn/snw spins,
 * sa/saw stiff-arms, tr/trw trucks, hd/hdw hurdles (won = he beat his man: a broken tackle by that move). On the
 * defender: mb beaten by a move (a forced miss), ms moves he stopped (held the carrier).
 * Kicking (`tallyKick`), on whoever kicked it: fga/fgm field goals tried and made, fgl the longest made; the same by distance
 * (`FG_BANDS`: f2 under 30 yards, f3 30–39, f4 40–49, f5 50 and up; a tried, m made); xpa/xpm extra points; pn/pny/pnl
 * punts, yards and longest (a blocked one is a punt of no yards). Kickoffs name no kicker in the engine, so nobody gets one.
 */
export const STAT_KEYS = ['pa', 'pc', 'py', 'pt', 'pi', 'ra', 'ry', 'rt', 'rc', 'cy', 'ct', 'tk', 'sk', 'ik', 'bt', 'mv', 'jk', 'jkw', 'sn', 'snw', 'sa', 'saw', 'tr', 'trw', 'hd', 'hdw', 'mb', 'ms',
  'fga', 'fgm', 'fgl', 'f2a', 'f2m', 'f3a', 'f3m', 'f4a', 'f4m', 'f5a', 'f5m', 'xpa', 'xpm', 'pn', 'pny', 'pnl'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type StatLine = Partial<Record<StatKey, number>>;

/** Stats that keep the longest: two lines together take the bigger one, never the sum. */
export const LONGEST_KEYS: ReadonlySet<StatKey> = new Set<StatKey>(['fgl', 'pnl']);

/** Every kicking stat (`tallyKick`). */
export const KICK_KEYS: readonly StatKey[] = ['fga', 'fgm', 'fgl', 'f2a', 'f2m', 'f3a', 'f3m', 'f4a', 'f4m', 'f5a', 'f5m', 'xpa', 'xpm', 'pn', 'pny', 'pnl'];

/** Field goals by distance: from this many yards (up to the next band), and the box keys tried and made. */
export const FG_BANDS: readonly { from: number; label: string; tried: StatKey; made: StatKey }[] = [
  { from: 0, label: 'under 30', tried: 'f2a', made: 'f2m' }, { from: 30, label: '30–39', tried: 'f3a', made: 'f3m' },
  { from: 40, label: '40–49', tried: 'f4a', made: 'f4m' }, { from: 50, label: '50+', tried: 'f5a', made: 'f5m' },
];

/** Each move kind's box keys on the carrier: [tried, won]. */
export const MOVE_STAT_KEYS: Readonly<Record<string, readonly [StatKey, StatKey]>> = {
  juke: ['jk', 'jkw'], spin: ['sn', 'snw'], stiffArm: ['sa', 'saw'], truck: ['tr', 'trw'], hurdle: ['hd', 'hdw'],
};

/** A touchdown, as the memory needs it: who, how, how far, and the tackles he broke on the way. */
export interface ScoreMoment {
  id: PlayerId;
  how: 'run' | 'catch' | 'throw';
  yards: number;
  brokenTackles: number;
  /** The receiver, for a touchdown pass. */
  to?: PlayerId;
}

/** A game's box score so far: stat lines by player and the touchdowns in order. */
export interface GameBox {
  lines: Record<PlayerId, StatLine>;
  scores: ScoreMoment[];
  /**
   * Longest run and longest catch this game by player (`[run, catch]`, null = none), kept by the game screen's
   * snaps (`withLongs`), so careers can know a career long. Absent in league boxes.
   */
  long?: Record<PlayerId, [number | null, number | null]>;
}

/**
 * The box after a snap with its longs kept: a player whose carries (`ra`) or catches (`rc`) went up on the snap gets
 * the snap's yards (his `ry` or `cy` change) as a run or catch. Pure; `after` is the snap's `tallyPlay` result.
 */
export function withLongs(before: GameBox, after: GameBox): GameBox {
  let long = before.long ?? {}, changed = false;
  for (const id of Object.keys(after.lines).sort()) {
    const b = before.lines[id] ?? {}, a = after.lines[id]!, cur = long[id] ?? [null, null];
    const next: [number | null, number | null] = [cur[0], cur[1]];
    if ((a.ra ?? 0) > (b.ra ?? 0)) { const y = (a.ry ?? 0) - (b.ry ?? 0); next[0] = next[0] === null ? y : Math.max(next[0], y); }
    if ((a.rc ?? 0) > (b.rc ?? 0)) { const y = (a.cy ?? 0) - (b.cy ?? 0); next[1] = next[1] === null ? y : Math.max(next[1], y); }
    if (next[0] !== cur[0] || next[1] !== cur[1]) { long = { ...long, [id]: next }; changed = true; }
  }
  return changed || before.long ? { ...after, long } : after;
}

export const emptyBox = (): GameBox => ({ lines: {}, scores: [] });

/**
 * Add one play to a box (a new box; the old one is untouched). `ruling`: what a house rule that fired did to the play
 * (`houseRuling` on the series' `last`): a pass ruled incomplete counts the attempt and nothing after the throw (no
 * completion, reception, interception, tackle, yards or touchdown).
 */
export function tallyPlay(box: GameBox, play: Pick<PlayState, 'disks' | 'call'>, allEvents: readonly SimEvent[], onField: Readonly<Record<string, LineupPlayer>>, outcome: SeriesOutcome, yards: number, ruling: HouseRuling | null = null): GameBox {
  const events = ruledEvents(allEvents, ruling);
  const lines: Record<PlayerId, StatLine> = { ...box.lines };
  const pid = (disk: string | null | undefined): PlayerId | null => (disk ? onField[disk]?.id ?? null : null);
  const add = (disk: string | null | undefined, k: StatKey, n = 1): void => {
    const id = pid(disk);
    if (!id || n === 0) return;
    const l = { ...lines[id] };
    l[k] = (l[k] ?? 0) + n;
    lines[id] = l;
  };
  const qb = passerOf(play)?.id ?? null, gain = Math.round(yards);
  let carrier: string | null = null, start: 'run' | 'catch' | null = null, catcher: string | null = null, turnover = false;
  const broke = new Map<string, number>(), beaten = new Set<string>();
  for (const e of events) {
    switch (e.type) {
      // A spike is an incomplete pass in the book; a kneel is a run of his (below: a run with no handoff).
      case 'throw': case 'spike': if (qb) add(qb, 'pa'); break;
      case 'catch': add(e.receiverId, 'rc'); add(qb, 'pc'); carrier = catcher = e.receiverId; start = 'catch'; break;
      case 'handoff': add(e.toId, 'ra'); carrier = e.toId; start = 'run'; break;
      case 'directSnap': add(e.toId, 'ra'); carrier = e.toId; start = 'run'; break;
      // A scramble is a run by the QB (the pass never left his hand).
      case 'scramble': add(e.qbId, 'ra'); carrier = e.qbId; start = 'run'; break;
      case 'lateral': carrier = e.toId; break;
      case 'sack': add(e.rusherId, 'sk'); break;
      case 'tackle': add(e.tacklerId, 'tk'); break;
      case 'interception': add(e.defenderId, 'ik'); add(qb, 'pi'); carrier = e.defenderId; turnover = true; break;
      // Each defender counts once a carry (he may whiff, recover and whiff again).
      case 'brokenTackle': if (carrier && !beaten.has(`${carrier}|${e.defenderId}`)) { beaten.add(`${carrier}|${e.defenderId}`); add(carrier, 'bt'); broke.set(carrier, (broke.get(carrier) ?? 0) + 1); } break;
      case 'move': {
        if (e.outcome === 'beat') add(e.carrierId, 'mv');
        const k = MOVE_STAT_KEYS[e.move];
        if (!e.defenderId || !k) break;
        add(e.carrierId, k[0]);
        if (e.outcome === 'beat') { add(e.carrierId, k[1]); add(e.defenderId, 'mb'); }
        else if (e.outcome === 'held') add(e.defenderId, 'ms');
        break;
      }
      default: break;
    }
  }
  // A designed run with no handoff: the QB kept it.
  if (!start && play.call.type === 'run' && qb && !events.some((e) => e.type === 'sack')) { add(qb, 'ra'); carrier = qb; start = 'run'; }
  const scores = [...box.scores];
  if (start === 'run' && !turnover) {
    const first = events.find((e) => e.type === 'handoff' || e.type === 'directSnap' || e.type === 'scramble');
    const runner = !first ? qb : first.type === 'scramble' ? first.qbId : first.toId;
    add(runner, 'ry', gain);
    if (outcome === 'touchdown' && carrier) { add(carrier, 'rt'); push(scores, pid(carrier), 'run', gain, broke.get(carrier) ?? 0); }
  } else if (start === 'catch' && !turnover && catcher) {
    add(catcher, 'cy', gain); add(qb, 'py', gain);
    if (outcome === 'touchdown' && carrier) {
      add(carrier, 'ct'); add(qb, 'pt');
      push(scores, pid(carrier), 'catch', gain, broke.get(carrier) ?? 0);
      const thrower = pid(qb), to = pid(carrier);
      if (thrower) scores.push({ id: thrower, how: 'throw', yards: gain, brokenTackles: 0, ...(to ? { to } : {}) });
    }
  }
  return { lines, scores, ...(box.long ? { long: box.long } : {}) };
}

/**
 * Add a kick to a box (a new box): a field goal, an extra point or a punt goes on the line of the man who kicked it,
 * whatever his position. Any other kick, or one with no man to name (quick play), leaves the box as it is.
 */
export function tallyKick(box: GameBox, id: PlayerId | null | undefined, kick: Pick<KickResult, 'kind' | 'good' | 'distanceYds'>): GameBox {
  if (!id) return box;
  const yds = Math.round(kick.distanceYds);
  let add: StatLine;
  if (kick.kind === 'fieldGoal') {
    const band = [...FG_BANDS].reverse().find((b) => yds >= b.from) ?? FG_BANDS[0]!;
    add = { fga: 1, [band.tried]: 1, ...(kick.good ? { fgm: 1, [band.made]: 1, fgl: yds } : {}) };
  } else if (kick.kind === 'extraPoint') add = { xpa: 1, ...(kick.good ? { xpm: 1 } : {}) };
  else if (kick.kind === 'punt') add = { pn: 1, ...(yds > 0 ? { pny: yds, pnl: yds } : {}) };
  else return box;
  return { ...box, lines: { ...box.lines, [id]: addLines(box.lines[id] ?? {}, add) } };
}

function push(scores: ScoreMoment[], id: PlayerId | null, how: 'run' | 'catch', yards: number, brokenTackles: number): void {
  if (id) scores.push({ id, how, yards, brokenTackles });
}

/** A line as stored: values in STAT_KEYS order, trailing zeros dropped (a lineman's empty game is `[]`). */
export function packLine(l: StatLine): number[] {
  const out = STAT_KEYS.map((k) => l[k] ?? 0);
  while (out.length && out[out.length - 1] === 0) out.pop();
  return out;
}

export function unpackLine(a: readonly number[]): StatLine {
  const l: StatLine = {};
  STAT_KEYS.forEach((k, i) => { if (a[i]) l[k] = a[i]; });
  return l;
}

export function addLines(a: StatLine, b: StatLine): StatLine {
  const out: StatLine = { ...a };
  for (const k of STAT_KEYS) if (b[k]) out[k] = LONGEST_KEYS.has(k) ? Math.max(out[k] ?? 0, b[k]!) : (out[k] ?? 0) + b[k]!;
  return out;
}
