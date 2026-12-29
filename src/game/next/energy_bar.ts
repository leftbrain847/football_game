/**
 * A tired player's energy bar (J, 2026-12-28: "Can we have a visual displaying their stamina/ energy once it drops
 * below a certain point?"): who gets one, how full it is, and where it goes on the screen. Read off the snap's own
 * config (`next.wx.stamina.tired`), so a played, watched or replayed snap shows the same thing. Drawing only: nothing
 * in the simulation reads any of it. Pure: no DOM, no clock.
 */
import type { PlayState, ResolvedConfig } from '../../../engine/src';
import { DEFAULT_NEXT_STAMINA } from '../../../engine/src/config/next/wx_stamina';
import { addWork, energyDuring, type WorkTally } from './wx_stamina';

export interface EnergyBarConfig {
  /**
   * A man who lines up with less energy than this (0 to 1) has a bar until he lines up with more. The default is where
   * tired legs start to cost him speed. Higher than that shows nobody new: a snap's config does not list fresher men.
   */
  showBelow: number;
  /** Under this the bar turns to its low color: where the screen calls him winded. */
  lowBelow: number;
  /** The bar, CSS px, edge included, and its edge. The size is the same however far away he is. */
  widthPx: number;
  heightPx: number;
  edgePx: number;
  /** The bar's middle above the turf, yards, for a man of ordinary height. */
  aboveYds: number;
  colors: { back: string; track: string; tired: string; low: string };
  /** How solid the bars are while the men line up. */
  opacity: number;
  /** How solid once the ball is snapped (J, 2026-12-29: "fade to translucent post-snap"), and how long the change takes, seconds. */
  liveOpacity: number;
  fadeS: number;
  /** Clear space kept round the ball, round a catch dot you can tap, and between two bars, CSS px. */
  ballPx: number;
  dotPx: number;
  gapPx: number;
  /** A bar in the way moves up a bar's height at a time, this many times at most; still in the way, it is left out. */
  moves: number;
}

export const ENERGY_BAR: EnergyBarConfig = {
  showBelow: 1 - DEFAULT_NEXT_STAMINA.effects.from,
  lowBelow: 1 - DEFAULT_NEXT_STAMINA.windedFrom,
  widthPx: 30,
  heightPx: 7,
  edgePx: 1.5,
  aboveYds: 2.45,
  colors: { back: '#0b0f16', track: '#4a5160', tired: '#ffc93c', low: '#ff5a3c' },
  opacity: 0.95,
  liveOpacity: 0.35,
  fadeS: 0.4,
  ballPx: 9,
  dotPx: 14,
  gapPx: 1,
  moves: 3,
};

/** How solid the bars are, `sinceSnapS` seconds after the snap (null: not snapped yet). */
export function barOpacity(sinceSnapS: number | null, cfg: EnergyBarConfig = ENERGY_BAR): number {
  if (sinceSnapS === null) return cfg.opacity;
  const k = cfg.fadeS > 0 ? Math.min(1, Math.max(0, sinceSnapS / cfg.fadeS)) : 1;
  return cfg.opacity + (cfg.liveOpacity - cfg.opacity) * k;
}

/** Seconds since this state's snap, or null before it. */
export const sinceSnapS = (s: Pick<PlayState, 'phase' | 'snapTimeMs' | 'timeMs'>): number | null => (s.phase === 'presnap' ? null : (s.timeMs - (s.snapTimeMs ?? s.timeMs)) / 1000);

/** Energy by player id, for the men who get a bar. */
export type EnergyShown = Readonly<Record<string, number>>;
export const NO_ENERGY: EnergyShown = Object.freeze({});

/** The men who lined up under the level, by engine slot. A config with stamina off, or saved before it existed: nobody. */
export function tiredSlots(config: Pick<ResolvedConfig, 'next'>, cfg: EnergyBarConfig = ENERGY_BAR): string[] {
  const X = config.next?.wx, S = X?.enabled ? X.stamina : null;
  return S?.on ? Object.keys(S.tired).filter((slot) => 1 - S.tired[slot]! < cfg.showBelow) : [];
}

/** One snap's bars: who has one is settled as he lines up; how full it is falls with his work, tick by tick. */
export class EnergyMeter {
  private men: string[] = [];
  private tally: WorkTally = {};
  private now: EnergyShown = NO_ENERGY;

  constructor(private readonly cfg: EnergyBarConfig = ENERGY_BAR) {}

  /** A snap is lined up (again). */
  begin(config: ResolvedConfig): void {
    this.men = tiredSlots(config, this.cfg);
    this.tally = {};
    this.read(config);
  }

  tick(prev: PlayState, curr: PlayState, config: ResolvedConfig): void {
    // A recorded snap can hold two frames of one tick (a call at the line): no time passed, so no work.
    if (this.men.length === 0 || curr.timeMs <= prev.timeMs) return;
    addWork(this.tally, prev, curr, config);
    this.read(config);
  }

  /** What to draw. After the whistle it stays as it ended, until the next line-up. */
  get shown(): EnergyShown { return this.now; }

  private read(config: ResolvedConfig): void {
    this.now = this.men.length ? Object.fromEntries(this.men.map((id) => [id, energyDuring(config, id, this.tally[id] ?? 0)])) : NO_ENERGY;
  }
}

/** The bars at each state of a recorded snap, for a replay. Kept frames can start at the snap, so a man in motion can read a touch fuller than he did live. */
export function energyAlong(states: readonly PlayState[], config: ResolvedConfig, cfg: EnergyBarConfig = ENERGY_BAR): EnergyShown[] {
  const meter = new EnergyMeter(cfg);
  meter.begin(config);
  return states.map((s, i) => {
    if (i > 0) meter.tick(states[i - 1]!, s, config);
    return meter.shown;
  });
}

/** A bar on the screen: its middle, CSS px. */
export interface BarAt { id: string; x: number; y: number; energy: number }

/** Something a bar must not cover (the ball, a control), CSS px. */
export interface KeepClear { x: number; y: number; r: number }

/** Where each bar goes: clear of `keep` and of each other, the most tired man placed first. */
export function placeBars(bars: readonly BarAt[], keep: readonly KeepClear[], cfg: EnergyBarConfig = ENERGY_BAR): BarAt[] {
  const out: BarAt[] = [];
  const hits = (x: number, y: number): boolean =>
    keep.some((k) => Math.abs(k.x - x) < cfg.widthPx / 2 + k.r && Math.abs(k.y - y) < cfg.heightPx / 2 + k.r)
    || out.some((b) => Math.abs(b.x - x) < cfg.widthPx + cfg.gapPx && Math.abs(b.y - y) < cfg.heightPx + cfg.gapPx);
  for (const b of [...bars].sort((p, q) => p.energy - q.energy || (p.id < q.id ? -1 : 1))) {
    for (let k = 0; k <= cfg.moves; k++) {
      const y = b.y - k * (cfg.heightPx + cfg.gapPx);
      if (hits(b.x, y)) continue;
      out.push({ ...b, y });
      break;
    }
  }
  return out;
}
