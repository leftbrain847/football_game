/**
 * The rules lab's settings, all in one place (src/league/lab/index.ts runs it). The lab is a designed experiment: a
 * fixed set of snaps (every kind of play against a spread of defensive calls and situations), played by teams of
 * average men under a league's pending rules, then again with one position group made strong and then weak, so each
 * group's worth under those rules shows as the EPA it swings. Everything numeric lives here.
 */
import type { CoverageType } from '../../../engine/src';
import type { Position } from '../../franchise/positions';
import type { PlayProgram } from '../adapt/program';

/** What kind of play a lab play is (the report's rows). */
export type LabPlayType = 'run' | 'short' | 'medium' | 'deep' | 'screen' | 'playAction';
export const LAB_PLAY_TYPES: readonly LabPlayType[] = ['run', 'short', 'medium', 'deep', 'screen', 'playAction'];
export const LAB_TYPE_LABELS: Record<LabPlayType, string> = {
  run: 'Runs', short: 'Short passes', medium: 'Medium passes', deep: 'Deep passes', screen: 'Screens', playAction: 'Play action',
};

/** A position group the lab weighs: its positions and which side of the ball it plays. */
export interface LabGroup { id: string; label: string; positions: Position[]; side: 'offense' | 'defense' }

export const LAB_GROUPS: readonly LabGroup[] = [
  { id: 'QB', label: 'Quarterbacks', positions: ['QB'], side: 'offense' },
  { id: 'RB', label: 'Running backs', positions: ['RB'], side: 'offense' },
  { id: 'WR', label: 'Wide receivers', positions: ['WR'], side: 'offense' },
  { id: 'TE', label: 'Tight ends', positions: ['TE'], side: 'offense' },
  { id: 'OL', label: 'Offensive line', positions: ['OT', 'OG', 'C'], side: 'offense' },
  { id: 'DL', label: 'Defensive line', positions: ['DE', 'DT'], side: 'defense' },
  { id: 'LB', label: 'Linebackers', positions: ['LB'], side: 'defense' },
  { id: 'CB', label: 'Cornerbacks', positions: ['CB'], side: 'defense' },
  { id: 'S', label: 'Safeties', positions: ['S'], side: 'defense' },
];

/** A lab play: an engine play from the standard book (`base.<id>`), or a program of the lab's own (the screen). */
export interface LabPlay { type: LabPlayType; play: string | PlayProgram }

export interface LabDefense { label: string; coverage: CoverageType; blitzers: number }

export interface LabSituation { down: number; distance: number; /** Share of the field's length to the goal. */ toGoal: number }

export interface LabConfig {
  /** Snaps per variant (the base and each strong or weak group). */
  snaps: number;
  plays: LabPlay[];
  defenses: LabDefense[];
  situations: LabSituation[];
  /** Where the ball sits across the field, cycled: yards from the middle (negative = the left hash). */
  spots: number[];
  /** A strong group's ratings sit this many franchise points above the position's average starter; a weak one's below. */
  ratingSwing: number;
  /** A strong group's men weigh this many pounds more than the position's mean; a weak one's less (0: bodies stay). */
  weightSwingLb: number;
  /** How cleanly every play is run (1 = as drawn). */
  mastery: number;
  seed: number;
}

/** A screen to the back: he swings out behind the line and the read starts with him; everyone else clears out. */
export const LAB_SCREEN: PlayProgram = {
  id: 'lab.screen', name: 'Swing screen', kind: 'pass',
  formation: { receivers: ['WR', 'WR', 'TE', 'WR', 'RB'], qbDepthYds: 5 },
  pass: {
    routes: {
      RB: { waypoints: [{ dx: 4, dy: -1.5 }, { dx: 9, dy: -1 }, { dx: 12, dy: 3 }], end: 'continue' },
      X: { waypoints: [{ dx: 0, dy: 12 }], end: 'continue' },
      Z: { waypoints: [{ dx: 0, dy: 12 }], end: 'continue' },
      H: { waypoints: [{ dx: 0, dy: 8 }, { dx: -8, dy: 10 }], end: 'continue' },
      Y: { waypoints: [{ dx: 0, dy: 6 }], end: 'stop' },
    },
    qbSlideId: 'drop', fakeRunId: null, reads: ['RB', 'H', 'Y', 'Z', 'X'], depth: 'short',
  },
};

export const DEFAULT_LAB_CONFIG: LabConfig = {
  snaps: 100,
  plays: [
    { type: 'run', play: 'insideZone' }, { type: 'run', play: 'outsideZone' }, { type: 'run', play: 'power' },
    { type: 'run', play: 'counter' }, { type: 'run', play: 'sweep' }, { type: 'run', play: 'draw' },
    { type: 'short', play: 'slants' }, { type: 'short', play: 'stick' }, { type: 'short', play: 'curlFlat' },
    { type: 'medium', play: 'mesh' }, { type: 'medium', play: 'smash' }, { type: 'medium', play: 'drive' },
    { type: 'deep', play: 'fourVerticals' },
    { type: 'playAction', play: 'paBoot' },
    { type: 'screen', play: LAB_SCREEN },
  ],
  defenses: [
    { label: 'Cover 2', coverage: 'zone', blitzers: 0 },
    { label: 'Cover 3', coverage: 'cover3', blitzers: 0 },
    { label: 'Man', coverage: 'man', blitzers: 0 },
    { label: 'Quarters', coverage: 'quarters', blitzers: 0 },
    { label: 'Cover 1 blitz', coverage: 'cover1', blitzers: 1 },
    { label: 'Tampa 2', coverage: 'tampa', blitzers: 0 },
    { label: 'Run blitz', coverage: 'runBlitz', blitzers: 0 },
  ],
  situations: [
    { down: 1, distance: 10, toGoal: 0.65 },
    { down: 2, distance: 7, toGoal: 0.5 },
    { down: 3, distance: 3, toGoal: 0.4 },
    { down: 1, distance: 10, toGoal: 0.3 },
    { down: 2, distance: 10, toGoal: 0.75 },
    { down: 3, distance: 8, toGoal: 0.55 },
  ],
  spots: [0, -3.08, 3.08],
  ratingSwing: 35,
  weightSwingLb: 0,
  mastery: 1,
  seed: 0x1ab5,
};

/** How the lab's group values become AI draft values (`labPrefs`). */
export interface LabPrefsConfig {
  /**
   * A group's relative worth is its value over the mean of every group's (so a rule that shrinks every group alike
   * moves nobody). Its multiplier is (worth here + prior) / (worth under standard rules + prior): the prior keeps a
   * group the lab barely sees (a small value either way) from swinging on noise.
   */
  prior: number;
  /** The smallest mean group value a lab is scaled by (EPA a snap): a lab where nothing matters moves nobody far. */
  minScale: number;
  /** The most a group's value moves either way. */
  max: number;
  /** Each staff believes the lab this much (a seeded draw per team between the two): 1 = all of it. */
  trust: [number, number];
}

export const DEFAULT_LAB_PREFS: LabPrefsConfig = { prior: 0.5, minScale: 0.03, max: 0.6, trust: [0.6, 1] };
