/** Kicking (lane KI of docs/away/queue.md). A kick meter, and kicks you can see. Off by default: with `enabled` false nothing here is read. */

/** How a kick was struck: what the meter gives and the play log keeps (`next.ki.press`). */
export interface KickPress {
  /** Leg on it: 1 is a full, clean swing; under it is short, over it is overkicked. */
  power: number;
  /** Where he aimed, from -1 (as far left as the meter goes) to 1 (right). 0 is straight on. */
  aim: number;
}

export interface KickMeterConfig {
  /**
   * The press that changes nothing: this far off in power (share of a full swing) and this far off line (yards at the
   * posts), the kick has the engine's own odds. Off line counts the
   * wind: in a crosswind that means aimed off for it. A guess at an ordinary thumb, not a measurement.
   */
  evenPower: number;
  evenAimYds: number;
  /** Field goals and tries. */
  place: {
    /** `aim` 1 points this far wide of the middle, at the posts, in yards. */
    aimYds: number;
    /** Log-odds a perfect strike adds; the same comes off at twice the even press's squared miss, and so on down. */
    gain: number;
    /** The share of the miss that is power (the rest is aim). */
    powerShare: number;
    /** Aimed further off than this (yards at the posts), each further yard takes this off the log-odds: past the post is a miss. */
    edgeYds: number;
    edgeGain: number;
    /** The least the strike can leave of the log-odds: a kick aimed well wide always misses. */
    minShift: number;
  };
  punt: {
    /** `aim` 1 points at a landing this far from the middle of the field, in yards. */
    aimYds: number;
    /** Never less than this share of a full punt (a shank). */
    minShare: number;
    /** A punt coming down this near a sideline is hemmed in: its return goes only `hemmedShare` as far. */
    hemYds: number;
    hemmedShare: number;
  };
  /** How far a crosswind takes a kick off line: this share of its speed across, for the time the ball is up. */
  driftShare: number;
}

export interface NextKiConfig {
  enabled: boolean;
  /** The strike of this one kick (yours, from the meter); null: the engine kicks it, as ever. */
  press: KickPress | null;
  meter: KickMeterConfig;
}

export const DEFAULT_NEXT_KI: NextKiConfig = {
  enabled: false,
  press: null,
  meter: {
    evenPower: 0.07,
    evenAimYds: 1.2,
    place: { aimYds: 12, gain: 0.7, powerShare: 0.4, edgeYds: 2.4, edgeGain: 4, minShift: -14 },
    punt: { aimYds: 32, minShare: 0.2, hemYds: 9, hemmedShare: 0.5 },
    driftShare: 0.15,
  },
};
