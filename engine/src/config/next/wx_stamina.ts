import type { DiskRole } from '../disk';

/**
 * Stamina (lane WX): hard work tires a man across a drive, rest brings it back. The pool itself is the game screen's
 * (src/game/next/wx_stamina.ts); the engine only reads `tired`, which each snap's layer carries, so a snap replays.
 */
export interface NextStaminaConfig {
  /** Stamina's own switch, inside the slot's. */
  on: boolean;
  /** This snap's tired men by engine slot, 0 fresh to 1 spent. Men at or under `tired.from` are left out. */
  tired: Record<string, number>;
  /** What tiredness costs: nothing up to `from`, then rising to these losses at 1. */
  effects: {
    from: number;
    /** Shares of top speed, acceleration and turning lost when spent. */
    speed: number;
    accel: number;
    turn: number;
    /** Block power lost when spent (the engine's engagement scale), by rusher and blocker alike. */
    block: number;
  };
  work: {
    /** A yard run counts as (speed / his top speed) to this power: jogging is cheap, sprinting is not. */
    speedPower: number;
    /** The most one snap can cost, in sprinted yards: one long chase is not a whole drive. */
    maxPerSnap: number;
    /** Extra or less cost by position (1 = as measured): covering is harder than the yards show. */
    byRole: Partial<Record<DiskRole, number>>;
    /** A second locked in a block counts as this many sprinted yards. */
    blockYdsPerS: number;
    /** Energy (0 to 1) one sprinted yard costs. */
    costPerYd: number;
    /** Extra cost in full-strength heat (share). */
    heat: number;
    /** Extra cost per lb over his position's neutral weight (less under it), and the most either way (share). */
    perLb: number;
    maxBodyShare: number;
  };
  /** Energy given back in one gap between snaps. */
  rest: {
    /** On the field, after a normal huddle, or in your hurry-up. */
    huddle: number;
    hurry: number;
    /** Off the field for a snap (in place of the huddle). */
    bench: number;
    /** On top of the above: a change of possession, each timeout, each quarter break, halftime. */
    change: number;
    timeout: number;
    quarter: number;
    half: number;
  };
  /** Over this, the screen calls him winded. */
  windedFrom: number;
}

export const DEFAULT_NEXT_STAMINA: NextStaminaConfig = {
  on: true,
  tired: {},
  effects: { from: 0.25, speed: 0.07, accel: 0.12, turn: 0.1, block: 0.12 },
  work: { speedPower: 2, maxPerSnap: 26, byRole: { CB: 1.8, S: 1.1 }, blockYdsPerS: 5, costPerYd: 0.005, heat: 0.3, perLb: 0.002, maxBodyShare: 0.1 },
  rest: { huddle: 0.045, hurry: 0.022, bench: 0.12, change: 0.8, timeout: 0.1, quarter: 0.12, half: 1 },
  windedFrom: 0.5,
};
