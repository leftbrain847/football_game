/**
 * Tracking measures of one snap, the sim's own "Next Gen Stats": the engine knows where all 22 are on every tick, so
 * pressure, time to throw, QB hits, air yards, separation, the covering defender, passes defended, forced fumbles,
 * yards before contact, missed tackles and the tackler are read off the states as the snap runs (or as it replays: `replayPlay`'s
 * `observe`). Pure; it only watches, the snap is the same with or without it. Who did it is a slot index (0–21,
 * `SLOTS`), -1 none; distances and yards are hundredths.
 */
import type { PlayState, SimEvent, Stone } from '../../../engine/src';
import { hypot } from '../../../engine/src/math/det';
import { SLOTS, type Warehouse } from '../playlog';
import { replayPlay } from '../replay';

export interface TrackingConfig {
  /** A rusher this close to the QB before the ball is out (or a sack) is a pressure (yards). */
  pressureYds: number;
  /** A defender this close to the QB within `hitWindowMs` after the throw hit him (yards). */
  qbHitYds: number;
  hitWindowMs: number;
  /** An incompletion whose nearest defender at the ball's arrival is this close was defended by him (yards). */
  pdYds: number;
  /** A defender this close to the ball carrier has made contact (yards: two players' radii plus the engine's tackle margin, `yac.tackle.marginYds`). A tackle is always contact. */
  contactYds: number;
}

export const DEFAULT_TRACKING: TrackingConfig = { pressureYds: 2.5, qbHitYds: 2, hitWindowMs: 400, pdYds: 2.5, contactYds: 2.3 };

/** The tracking columns, in order (`Warehouse.tracks` rows). */
export const TRACK_COLUMNS = ['tt', 'pressBy', 'hitBy', 'air', 'sep', 'covBy', 'pdBy', 'ffBy', 'ybc', 'contact', 'missBy', 'tklBy'] as const;
export type TrackColumn = (typeof TRACK_COLUMNS)[number];
export const TCOL = Object.fromEntries(TRACK_COLUMNS.map((c, i) => [c, i])) as Record<TrackColumn, number>;
/** A snap nobody tracked (a kick, a try, a row logged before tracking). */
export const NO_TRACK: readonly number[] = [-1, -1, -1, 0, -1, -1, -1, -1, 0, 0, -1, -1];

const slotOf = (id: string | null | undefined): number => (id ? SLOTS.indexOf(id as (typeof SLOTS)[number]) : -1);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => hypot(a.x - b.x, a.y - b.y);
const nearest = (disks: readonly Stone[], to: { x: number; y: number }): { d: Stone; r: number } | null => {
  let best: { d: Stone; r: number } | null = null;
  for (const d of disks) if (d.side === 'defense') { const r = dist(d.pos, to); if (!best || r < best.r) best = { d, r }; }
  return best;
};

/** Watches one snap's states (`see` each, in order) and gives its tracking row. */
export class Tracker {
  private snapMs: number | null = null;
  private los = 0;
  private qb: string | null = null;
  private throwMs: number | null = null;
  private throwTo: string | null = null;
  private arriveMs: number | null = null;
  private airY = 0;
  private pressBy = -1;
  private hitBy = -1;
  private sep = -1;
  private covBy = -1;
  private ffBy = -1;
  private carrier: string | null = null;
  private fromY = 0;
  private contactY: number | null = null;
  private missBy = -1;
  private tklBy = -1;
  private lastY = 0;
  private ballOut = false;
  /** Each carrier move (`move` events, in order): who and where he was. */
  private moves: { carrier: string; y: number }[] = [];
  /** Each ball carrier's last spot while he held it. */
  private heldY = new Map<string, number>();
  constructor(private readonly cfg: TrackingConfig = DEFAULT_TRACKING) {}

  see(s: PlayState): void {
    this.los = s.losY;
    if (s.snapTimeMs !== null && this.snapMs === null) this.snapMs = s.snapTimeMs;
    const qbDisk = s.disks.find((d) => d.role === 'QB');
    if (qbDisk) this.qb = qbDisk.id;
    for (const e of s.events) this.event(e, s);
    const b = s.ball;
    if (b.status === 'held' && b.carrierId) { const h = s.disks.find((d) => d.id === b.carrierId); if (h) this.heldY.set(h.id, h.pos.y); }
    // At the ball's arrival: separation and the covering defender.
    if (this.arriveMs !== null && this.covBy < 0 && (s.timeMs >= this.arriveMs || s.phase !== 'live') && this.throwTo) {
      const t = s.disks.find((d) => d.id === this.throwTo), n = t ? nearest(s.disks, t.pos) : null;
      if (n) { this.covBy = slotOf(n.d.id); this.sep = Math.round(n.r * 100); }
    }
    if (s.phase !== 'live' || !qbDisk) return;
    // Pressure: before the ball is out, the first defender near the QB.
    if (!this.ballOut && this.pressBy < 0 && s.ball.status === 'held' && s.ball.carrierId === qbDisk.id) {
      const n = nearest(s.disks, qbDisk.pos);
      if (n && n.r <= this.cfg.pressureYds) this.pressBy = slotOf(n.d.id);
    }
    // A hit: just after the throw, a defender on the QB.
    if (this.throwMs !== null && this.hitBy < 0 && s.timeMs - this.throwMs <= this.cfg.hitWindowMs) {
      const n = nearest(s.disks, qbDisk.pos);
      if (n && n.r <= this.cfg.qbHitYds) this.hitBy = slotOf(n.d.id);
    }
    // The ball carrier: first contact.
    if (this.carrier && s.ball.status === 'held' && s.ball.carrierId === this.carrier) {
      const c = s.disks.find((d) => d.id === this.carrier);
      if (c) {
        this.lastY = c.pos.y;
        if (this.contactY === null) { const n = nearest(s.disks, c.pos); if (n && n.r <= this.cfg.contactYds) this.contactY = c.pos.y; }
      }
    }
  }

  private event(e: SimEvent, s: PlayState): void {
    switch (e.type) {
      case 'throw':
        this.ballOut = true;
        if (this.throwMs === null) { this.throwMs = e.timeMs; this.throwTo = e.receiverId; this.arriveMs = e.arriveMs; this.airY = e.target.y - s.losY; }
        break;
      case 'sack':
        if (this.pressBy < 0) this.pressBy = slotOf(e.rusherId);
        this.ballOut = true;
        break;
      case 'scramble': this.ballOut = true; this.take(e.qbId, s.losY); break;
      case 'handoff': this.ballOut = true; this.take(e.toId, s.losY); break;
      case 'directSnap': this.ballOut = true; this.take(e.toId, s.losY); break;
      case 'catch': { const c = s.disks.find((d) => d.id === e.receiverId); this.take(e.receiverId, c ? c.pos.y : s.losY); break; }
      // A live ball (`next.bl`): the hit names him; the `fumble` comes only once somebody has it.
      case 'looseBall': if (this.ffBy < 0) this.ffBy = slotOf(e.tacklerId); break;
      case 'fumble': {
        const c = s.disks.find((d) => d.id === e.carrierId), n = c ? nearest(s.disks, c.pos) : null;
        // On a sack the man who made it forced it; else the nearest man.
        const by = s.events.find((x) => x.type === 'sack')?.rusherId ?? n?.d.id;
        if (by && this.ffBy < 0) this.ffBy = slotOf(by);
        break;
      }
      case 'tackle': {
        if (this.tklBy < 0) this.tklBy = slotOf(e.tacklerId);
        if (this.carrier === e.carrierId && this.contactY === null) { const c = s.disks.find((d) => d.id === e.carrierId); if (c) this.contactY = c.pos.y; }
        break;
      }
      case 'move': { const c = s.disks.find((d) => d.id === e.carrierId); this.moves.push({ carrier: e.carrierId, y: c ? c.pos.y : s.losY }); break; }
      case 'brokenTackle': if (this.missBy < 0) this.missBy = slotOf(e.defenderId); break;
      case 'dive': if (!e.made && this.missBy < 0) this.missBy = slotOf(e.defenderId); break;
      default: break;
    }
  }

  private take(id: string, fromY: number): void {
    if (this.carrier) return;
    this.carrier = id; this.fromY = fromY; this.contactY = null;
  }

  /** Each carrier move's yards after (hundredths, in event order): from where he made it to his last spot holding the ball. */
  moveAfter(): number[] {
    return this.moves.map((m) => Math.round(((this.heldY.get(m.carrier) ?? m.y) - m.y) * 100));
  }

  /** The row (`TRACK_COLUMNS`), given how the snap ended. */
  row(end: { incomplete: boolean; interceptedBy: string | null }): number[] {
    const tt = this.throwMs !== null && this.snapMs !== null ? Math.round(this.throwMs - this.snapMs) : -1;
    const pdBy = end.interceptedBy ? slotOf(end.interceptedBy) : end.incomplete && this.covBy >= 0 && this.sep >= 0 && this.sep <= this.cfg.pdYds * 100 ? this.covBy : -1;
    const contacted = this.contactY !== null;
    const ybc = this.carrier ? Math.round(((contacted ? this.contactY! : this.lastY) - this.fromY) * 100) : 0;
    return [tt, this.pressBy, this.hitBy, Math.round(this.airY * 100), this.sep, this.covBy, pdBy, this.ffBy, ybc, contacted ? 1 : 0, this.missBy, this.tklBy];
  }
}

/** The end of a snap as the tracker needs it, from its events. */
export function endOf(events: readonly SimEvent[]): { incomplete: boolean; interceptedBy: string | null } {
  const pick = events.find((e) => e.type === 'interception');
  return { incomplete: events.some((e) => e.type === 'incomplete'), interceptedBy: pick?.type === 'interception' ? pick.defenderId : null };
}

/** A tracking row as fact_play columns (`TRACK_COLUMNS` are fact_play column ids). */
export const trackCols = (row: readonly number[]): Record<TrackColumn, number> => Object.fromEntries(TRACK_COLUMNS.map((c, i) => [c, row[i]!])) as Record<TrackColumn, number>;

/** Track a logged snap again by replaying it (rows logged before schema 3): the same row the sim wrote. */
export function trackPlay(wh: Warehouse, i: number, cfg: TrackingConfig = DEFAULT_TRACKING): number[] {
  const t = new Tracker(cfg);
  const { events } = replayPlay(wh, i, { observe: (s) => t.see(s) });
  return t.row(endOf(events));
}
