export const OFFENSE_ROLES = ['QB', 'WR', 'RB', 'TE'] as const;
export type OffenseRole = (typeof OFFENSE_ROLES)[number];
export const DISK_ROLES = [...OFFENSE_ROLES, 'DEF'] as const;
export type DiskRole = (typeof DISK_ROLES)[number];
export type ReceiverRole = Exclude<OffenseRole, 'QB'>;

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
    DEF: { radiusYds: 0.88, maxSpeed: 9.2, accel: 7, turnRate: 3.5, catchRadiusYds: 4.2, contestAttribute: 0.6 },
  },
  overrides: {},
};
