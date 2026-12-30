import { DEFAULT_NEXT_ALLEY, type NextAlleyConfig } from './rf2_alley';

/** Run defense (lane RF of docs/away/queue.md). Gap fits, force and spill, linebackers who shed. Off by default: with `enabled` false nothing here is read. */
export interface NextRfConfig {
  enabled: boolean;
  /**
   * Gaps are the spaces between blockers and move with them. Each down lineman has one; a gap is plugged while a
   * defender on the line stands within `plugYds` of it across the field. The rest of the run support takes the open gaps.
   */
  plugYds: number;
  /** The line ends where the next blocker is more than this far off, in yards: a tight end split wide has no gap beside him. */
  wallSplitYds: number;
  /** Playing a linebacker or the filling safety yourself: while he is within `acrossYds` of his gap and no deeper than `deepYds` past the line, the rest leave it to you. (A lineman's gap is his by standing in it: `plugYds`.) */
  trust: { acrossYds: number; deepYds: number };
  /** Reading run: a man's read time × (1 − `perAwareness` × awareness Δ). A blitzer doesn't wait. */
  read: { perAwareness: number; /** Safeties and corners: `run.secondaryReadMs` (which difficulty moves) × this. */ secondaryFactor: number; /** Linebackers: `run.lbReadMs` × this. */ backerFactor: number; /** How late a linebacker or safety sees the carrier cut: his reaction delay × this (the engine keeps about 700 ms of what was seen, so no later than that). */ lagFactor: number };
  /**
   * What the linebackers think the ball is doing before the handoff: the back's flow, moved toward the pulling linemen by
   * `pullShare` + `pullPerAwareness` × awareness Δ (0 = he takes the false step on a counter, 1 = he runs with the pullers).
   */
  key: { pullShare: number; pullPerAwareness: number };
  /** Every `everyMs` the second level sorts out its gaps again; a gap already taken counts as `keepS` more urgent, in seconds. */
  sort: { everyMs: number; keepS: number; /** A gap the ball is moving away from is this much less urgent, in seconds. */ awayS: number };
  /** Waiting in his gap (all of it shallower near the goal, `defense.compress`): this deep past the line until the ball is `lateS` from it, down at `fillYds` once it is `nowS` away. */
  fill: { patientYds: number; safetyYds: number; fillYds: number; lateS: number; nowS: number };
  /** Short yardage: with `withinYds` or fewer to gain, every depth past the line is at most this share of itself. The last safety stays back. */
  short: { withinYds: number; depthShare: number };
  /** The end man on the ball's side. Force: outside the ball by `outsideYds`. Spill (two deep safeties): tight off the last blocker's hip, `hipYds` outside him. */
  edge: { outsideYds: number; hipYds: number; upfieldYds: number; /** The man outside the ball aims this far ahead of it, in seconds. */ leadS: number; /** The ball has bounced once it will be outside the last blocker this soon, in seconds. */ seeS: number; /** A corner comes up to this deep outside the ball, and goes for it this near. */ cornerYds: number; closeYds: number;
    /**
     * Near the goal the corner's depth shrinks as every other defender's does (`defense.compress`). Off, he waits
     * `cornerYds` past the ball wherever it is: from the 2 that is past the goal line, and the runner scores in front of him.
     */
    cornerNearGoal: boolean };
  /** A blocked man comes off when the ball runs at him: his chance to shed × `factor` with the ball within `acrossYds` across and `depthYds` in depth. */
  shed: { factor: number; perShedding: number; acrossYds: number; depthYds: number };
  /** The last safety keeps this far over the ball (less near the goal) until it is `untilYds` past the line. */
  post: { overYds: number; untilYds: number };
  /** A safety fills inside the corner on a run outside (lane RF2). */
  alley: NextAlleyConfig;
}

export const DEFAULT_NEXT_RF: NextRfConfig = {
  enabled: false,
  plugYds: 1.1,
  wallSplitYds: 8,
  trust: { acrossYds: 3, deepYds: 8 },
  read: { perAwareness: 0.4, secondaryFactor: 1.5, backerFactor: 1, lagFactor: 1.3 },
  key: { pullShare: 0.35, pullPerAwareness: 0.65 },
  sort: { everyMs: 100, keepS: 0.4, awayS: 0.35 },
  fill: { patientYds: 5, safetyYds: 7, fillYds: 3.5, lateS: 0.6, nowS: 0.2 },
  short: { withinYds: 2.5, depthShare: 0.3 },
  edge: { outsideYds: 3, hipYds: 0.4, upfieldYds: 1, leadS: 0.35, seeS: 0.4, cornerYds: 2.5, closeYds: 3.5, cornerNearGoal: false },
  shed: { factor: 1.5, perShedding: 0.6, acrossYds: 1.6, depthYds: 2.5 },
  post: { overYds: 8, untilYds: 3 },
  alley: DEFAULT_NEXT_ALLEY,
};
