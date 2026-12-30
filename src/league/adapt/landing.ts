/**
 * Where throws come down, on film (J, 2026-12-29: "Are they not able to see where on the field the ball is being thrown
 * to?"; docs/decisions/defenses_learn.md). Before this a defense's film held the play, the call it met and what came of
 * it, and nothing of the spot. Each throw is marked by the engine (`landingOf`: across from the ball toward the
 * offense's strong side, and past the line), and a season's film adds them up by square of the field. A record only: it
 * says where a defense is being hit and what it cost, never what to do about it. Pure.
 */
import type { Landing } from '../../../engine/src';
import type { TapeLine } from '../match';

export interface LandingConfig {
  /** Off: a game writes no landings, and its film is what it was before. */
  enabled: boolean;
  /** A square of the film's field, in yards. */
  acrossYds: number;
  depthYds: number;
}
export const DEFAULT_LANDING_CONFIG: LandingConfig = { enabled: false, acrossYds: 8, depthYds: 8 };

/** The square a throw came down in: `<across>,<deep>`, counted from the ball (0 across is the square over it). */
export const landKey = (l: Pick<Landing, 'x' | 'y'>, cfg: LandingConfig = DEFAULT_LANDING_CONFIG): string =>
  `${Math.round(l.x / cfg.acrossYds) + 0},${Math.floor(l.y / cfg.depthYds) + 0}`;

/** A spot on the field a defense was thrown at: its middle, the throws there, and what they made (yards, EPA) in all. */
export interface HitSpot { x: number; y: number; throws: number; yards: number; epa: number }

/** A defense's film by spot, the ones that cost it most first (ties by key order). */
export function hitSpots(lines: Readonly<Record<string, TapeLine>> | undefined, cfg: LandingConfig = DEFAULT_LANDING_CONFIG): HitSpot[] {
  return Object.entries(lines ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, l]) => {
    const [x = 0, y = 0] = k.split(',').map(Number);
    return { x: x * cfg.acrossYds, y: (y + 0.5) * cfg.depthYds, throws: l[0], yards: l[1], epa: l[5] / 100 };
  }).sort((a, b) => b.epa - a.epa);
}
