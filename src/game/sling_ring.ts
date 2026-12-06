/**
 * The slingshot's ring (J, 2026-12-06: "QB needs a circle/dial as well. That's what's missing."): while you hold the
 * ball on a pass, a glass ring sits centred on the QB's spot on the screen as a reference for the pull. Its rim is a
 * full pull (`TouchConfig.sling.fullPullPx`, scaled down to fit the screen), its inner hairline the dead zone
 * (`sling.curve.dead`: a pull that short throws nothing), and while you pull a band runs from its centre the way you
 * pull, as far (on the ring's scale) as you've pulled, with the throw's yards and its style: touch or bullet is read
 * from how fast the thumb is moving at that moment, exactly as the release reads it (`slingRelease`), not from the
 * pull's length. Yard marks (`SlingRingConfig.marksYds`) sit where the pull curve puts them.
 *
 * Pure geometry in screen px (y down); `hud.ts` draws it, `screen.ts` feeds it. Every distance comes from the real
 * slingshot settings; the ring's own settings are only how it fits the screen and what it marks.
 */
import type { ThrowStyle, Vec } from '../../engine/src';
import { pullYards, slingRelease, type PullCurve, type Sample, type TouchConfig } from './controls';

export interface SlingRingConfig {
  /** The ring's radius is at most this share of the screen's short side (a full pull is longer than a phone is wide: the ring is the pull scaled down). */
  maxShortShare: number;
  /** Kept at least this far inside the screen's edges, px (the centre slides off the QB when he's near an edge). */
  marginPx: number;
  /** Throw lengths marked inside the ring while you pull, yd (only those a full pull reaches). */
  marksYds: readonly number[];
  /** How it's drawn (hud.ts `drawSlingRing`, the stick's glass): the band's width, px; its opacity when you can throw and when you can't. */
  bandPx: number;
  alpha: number;
  dimAlpha: number;
  /** The pull's band and its tip, and the colour of a bullet (let go now: a bullet); the marks' hairlines and labels. */
  pull: string;
  bullet: string;
  mark: string;
  tipR: number;
  font: string;
}

export const DEFAULT_SLING_RING: SlingRingConfig = {
  maxShortShare: 0.3, marginPx: 8, marksYds: [10, 20, 30, 40, 50],
  bandPx: 9, alpha: 0.85, dimAlpha: 0.35,
  pull: 'rgba(255,255,255,0.9)', bullet: 'rgba(255,214,120,1)', mark: 'rgba(255,255,255,0.32)', tipR: 9,
  font: '600 11px Inter, system-ui, sans-serif',
};

export interface RingGeometry {
  /** Where it's drawn (px): the QB's spot, slid inside the screen when needed. */
  centre: Vec;
  /** The rim: a full pull, px. */
  radiusPx: number;
  /** Ring px per px of pull (≤ 1). */
  scale: number;
  /** The dead zone's radius on the ring, px. */
  deadPx: number;
  /** Each mark that a full pull reaches: its yards and its radius on the ring, px. */
  marks: { yds: number; r: number }[];
}

/** The share of a full pull that throws `yds` (the inverse of `pullYards`); a throw past the curve's reach is a full pull. */
export function pullFractionFor(yds: number, c: PullCurve): number {
  if (yds <= 0) return c.dead;
  if (yds >= c.maxYds) return 1;
  return c.dead + (1 - c.dead) * Math.pow(yds / c.maxYds, 1 / c.exponent);
}

/** The ring for a QB drawn at `qb` (px) on a `w` × `h` screen. */
export function ringGeometry(qb: Vec, w: number, h: number, t: TouchConfig, cfg: SlingRingConfig = DEFAULT_SLING_RING): RingGeometry {
  const radiusPx = Math.max(0, Math.min(t.sling.fullPullPx, cfg.maxShortShare * Math.min(w, h)));
  const scale = t.sling.fullPullPx > 0 ? radiusPx / t.sling.fullPullPx : 0;
  const keep = (v: number, size: number) => {
    const lo = radiusPx + cfg.marginPx, hi = size - radiusPx - cfg.marginPx;
    return lo > hi ? size / 2 : Math.min(hi, Math.max(lo, v));
  };
  const marks = cfg.marksYds.filter((yds) => yds > 0 && yds < t.sling.curve.maxYds).map((yds) => ({ yds, r: pullFractionFor(yds, t.sling.curve) * radiusPx }));
  return { centre: { x: keep(qb.x, w), y: keep(qb.y, h) }, radiusPx, scale, deadPx: t.sling.curve.dead * radiusPx, marks };
}

export interface RingPull {
  /** The band's tip, px from the centre (the way you pull, held to the rim). */
  tip: Vec;
  /** Share of a full pull, 0–1. */
  share: number;
  /** The throw it makes now, yd (0 in the dead zone: no throw). */
  yds: number;
  /** At or past a full pull. */
  full: boolean;
  /** Let go now: a touch ball or a bullet (`slingRelease`); `null` in the dead zone. */
  style: ThrowStyle | null;
}

/** The pull as the ring shows it: `pullPx` from where the thumb landed, `samples` the thumb's recent path, `now` ms. */
export function ringPull(pullPx: Vec, geo: RingGeometry, t: TouchConfig, samples: readonly Sample[], now: number): RingPull {
  const len = Math.hypot(pullPx.x, pullPx.y);
  const share = t.sling.fullPullPx > 0 ? Math.min(1, len / t.sling.fullPullPx) : 0;
  const r = share * geo.radiusPx;
  const tip = len > 0 ? { x: (pullPx.x / len) * r, y: (pullPx.y / len) * r } : { x: 0, y: 0 };
  const yds = pullYards(share, t.sling.curve);
  return { tip, share, yds, full: share >= 1, style: yds > 0 ? slingRelease(samples, now, t).style : null };
}
