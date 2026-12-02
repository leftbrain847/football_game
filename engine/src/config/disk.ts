/** Offense: quarterback, wide receiver, running back, tight end, offensive lineman. */
export const OFFENSE_ROLES = ['QB', 'WR', 'RB', 'TE', 'OL'] as const;
export type OffenseRole = (typeof OFFENSE_ROLES)[number];
/** Defense: a generic defender (small-sided play), defensive lineman, linebacker, cornerback, safety. */
export const DEFENSE_ROLES = ['DEF', 'DL', 'LB', 'CB', 'S'] as const;
export type DefenseRole = (typeof DEFENSE_ROLES)[number];
export const DISK_ROLES = [...OFFENSE_ROLES, ...DEFENSE_ROLES] as const;
export type DiskRole = (typeof DISK_ROLES)[number];
/** Eligible receivers: everyone on offense but the passer and the line. */
export type ReceiverRole = Exclude<OffenseRole, 'QB' | 'OL'>;
export const RECEIVER_ROLES: readonly ReceiverRole[] = ['WR', 'RB', 'TE'];
export const isReceiverRole = (role: DiskRole): role is ReceiverRole => (RECEIVER_ROLES as readonly string[]).includes(role);

/** Physical and contest parameters of one disk. */
export interface DiskParams {
  /** Disk radius in yards. */
  radiusYds: number;
  /** Top speed in yd/s. */
  maxSpeed: number;
  /** Speed change limit in yd/s² (used for both speeding up and slowing down). */
  accel: number;
  /** Heading change limit in rad/s while moving. */
  turnRate: number;
  /** Distance from the ball's target point within which this disk can contest a catch, in yards. */
  catchRadiusYds: number;
  /** One contest scalar (0–1): hands for receivers, coverage for defenders. */
  contestAttribute: number;
}

export interface DiskConfig {
  /** Per-role defaults. */
  roles: Record<DiskRole, DiskParams>;
  /** Per-instance overrides keyed by disk id (e.g. `o1`, `d0`). */
  overrides: Record<string, Partial<DiskParams>>;
}

export const DEFAULT_DISKS: DiskConfig = {
  roles: {
    QB: { radiusYds: 0.88, maxSpeed: 6, accel: 6, turnRate: 5, catchRadiusYds: 1.5, contestAttribute: 0.3 },
    WR: { radiusYds: 0.88, maxSpeed: 10, accel: 10, turnRate: 5.5, catchRadiusYds: 4.5, contestAttribute: 0.7 },
    RB: { radiusYds: 0.88, maxSpeed: 9, accel: 8.5, turnRate: 4.5, catchRadiusYds: 3.9, contestAttribute: 0.55 },
    TE: { radiusYds: 1, maxSpeed: 8.5, accel: 7, turnRate: 3.5, catchRadiusYds: 5.1, contestAttribute: 0.65 },
    OL: { radiusYds: 0.75, maxSpeed: 6.5, accel: 5, turnRate: 3, catchRadiusYds: 0, contestAttribute: 0 },
    DEF: { radiusYds: 0.88, maxSpeed: 9.2, accel: 7, turnRate: 3.5, catchRadiusYds: 4.2, contestAttribute: 0.6 },
    DL: { radiusYds: 0.75, maxSpeed: 7.5, accel: 6, turnRate: 3.2, catchRadiusYds: 1.5, contestAttribute: 0.2 },
    LB: { radiusYds: 0.8, maxSpeed: 8.6, accel: 7, turnRate: 3.5, catchRadiusYds: 3.5, contestAttribute: 0.45 },
    CB: { radiusYds: 0.8, maxSpeed: 9.3, accel: 7.5, turnRate: 3.6, catchRadiusYds: 4.2, contestAttribute: 0.6 },
    S: { radiusYds: 0.8, maxSpeed: 9, accel: 7, turnRate: 3.5, catchRadiusYds: 4.2, contestAttribute: 0.6 },
  },
  overrides: {},
};
