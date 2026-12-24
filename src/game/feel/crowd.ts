/**
 * The crowd (pure): how loud the stand is and which way it feels, moment by moment. It roots for the home team: loud
 * when the visitors face a big down, hushed for its own quarterback, on its feet for a breakaway, and groaning when it
 * goes wrong. The screen asks once a frame; the client turns the answer into the volume of three loops.
 */
import type { PlayResult, Situation } from '../../../engine/src';

/** What the crowd can see. */
export interface CrowdScene {
  /** Lined up or playing: the down matters. Between plays, picking one, or paused: false, and the stand settles. */
  atTheLine: boolean;
  live: boolean;
  /** The home team has the ball. */
  homeBall: boolean;
  situation: Situation;
  /** Home score minus the visitors', and the seconds left in the game (`null` = no game clock). */
  lead: number;
  secondsLeft: number | null;
  /** A pass in the air: how far downfield it is going from the line, in yards. `null` = none. */
  airYds: number | null;
  /** The ball carrier's yards past the line so far. `null` = nobody is running with it. */
  runYds: number | null;
}

export interface CrowdConfig {
  /** All levels are 0 (silent) to 1 (the loudest the stand gets). */
  settled: number;
  /** Added at the line on 1st to 4th down, for a distance of `shortYds` or less, and near the goal line. */
  down: readonly [number, number, number, number];
  short: number;
  shortYds: number;
  nearGoal: number;
  nearGoalYds: number;
  /** A one-score game late on: up to this much more, over the last `lateS` seconds. */
  late: number;
  lateS: number;
  closePts: number;
  /** The share of all that when the home team has the ball: they hush for him. */
  hush: number;
  /** A deep ball: this much at `deepYds` or more. A long run: this much, from `runFromYds` to `runFullYds`. */
  deep: number;
  deepYds: number;
  run: number;
  runFromYds: number;
  runFullYds: number;
  /** Reactions at the whistle: how loud each is for the side it helps, and how long it holds (ms) before it dies away. */
  react: { touchdown: number; takeaway: number; stop: number; sack: number; conversion: number; bigGain: number; perYd: number; bigGainYds: number; holdMs: number };
  /** The visitors' good plays: this share of the noise (a few of theirs are in), and a groan from `groanFrom` up. */
  visitors: number;
  groanFrom: number;
  /** The chant starts on this down. */
  chantDown: number;
  /** Goal line to goal line. */
  fieldYds: number;
  /** Time constants, ms: how fast the stand rises and settles. */
  riseMs: number;
  settleMs: number;
}

export const DEFAULT_CROWD: CrowdConfig = {
  settled: 0.12,
  down: [0.04, 0.1, 0.34, 0.5],
  short: 0.06,
  shortYds: 2,
  nearGoal: 0.12,
  nearGoalYds: 20,
  late: 0.28,
  lateS: 300,
  closePts: 8,
  hush: 0.3,
  deep: 0.4,
  deepYds: 35,
  run: 0.75,
  runFromYds: 8,
  runFullYds: 35,
  react: { touchdown: 1, takeaway: 0.9, stop: 0.6, sack: 0.65, conversion: 0.5, bigGain: 0.5, perYd: 0.01, bigGainYds: 15, holdMs: 2200 },
  visitors: 0.3,
  groanFrom: 0.5,
  chantDown: 3,
  fieldYds: 100,
  riseMs: 260,
  settleMs: 1500,
};

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** How loud the stand wants to be right now, before any reaction. */
export function crowdTarget(s: CrowdScene, c: CrowdConfig = DEFAULT_CROWD): number {
  if (!s.atTheLine) return c.settled;
  const { down, distance, yardsToGoal } = s.situation;
  let up = c.down[Math.min(4, Math.max(1, Math.round(down))) - 1]!;
  if (distance <= c.shortYds) up += c.short;
  if (yardsToGoal <= c.nearGoalYds) up += c.nearGoal;
  if (s.secondsLeft !== null && Math.abs(s.lead) <= c.closePts) up += c.late * clamp01(1 - s.secondsLeft / c.lateS);
  if (s.homeBall) up *= c.hush;
  // Once the ball is going somewhere nobody hushes; the visitors' long ones bring a gasp, not a roar.
  if (s.live) {
    const theirs = s.homeBall ? 1 : c.visitors;
    if (s.airYds !== null) up = Math.max(up, c.deep * clamp01(s.airYds / c.deepYds));
    if (s.runYds !== null) up = Math.max(up, c.run * theirs * clamp01((s.runYds - c.runFromYds) / (c.runFullYds - c.runFromYds)));
  }
  return clamp01(c.settled + up);
}

/** The stand's answer to a finished play: how loud, and glad (1) or not (-1). */
export interface Reaction { level: number; mood: 1 | -1; groan: boolean }

/** The reaction to a play, or `null` when nobody stirs. `s` is the situation it was snapped in. */
export function reactionTo(r: PlayResult, s: Situation, homeBall: boolean, c: CrowdConfig = DEFAULT_CROWD): Reaction | null {
  const R = c.react;
  // How big it was, and whether it was the offense's play or the defense's.
  let size = 0, offense = true;
  const score = r.reason === 'touchdown';
  const made = r.yards >= s.distance || score;
  if (score) size = R.touchdown;
  else if (r.kind === 'defenderWins' || r.kind === 'fumbleLost') { size = R.takeaway; offense = false; }
  // Brought down behind his own goal line: a safety.
  else if (s.yardsToGoal - r.yards >= c.fieldYds) { size = R.takeaway; offense = false; }
  else if (s.down >= 4 && !made) { size = R.takeaway; offense = false; }
  else if (r.reason === 'sack') { size = R.sack; offense = false; }
  else if (r.yards >= R.bigGainYds) size = Math.min(R.touchdown, R.bigGain + R.perYd * (r.yards - R.bigGainYds));
  else if (s.down >= 3 && made) size = R.conversion;
  else if (s.down === 3) { size = R.stop; offense = false; }
  if (size <= 0) return null;
  const glad = offense === homeBall;
  return { level: glad ? size : size * c.visitors, mood: glad ? 1 : -1, groan: !glad && size >= c.groanFrom };
}

/** The stand's answer to a kick at the posts: `forHome` = the home team kicked it. */
export function kickReaction(good: boolean, forHome: boolean, extraPoint: boolean, c: CrowdConfig = DEFAULT_CROWD): Reaction {
  const glad = good === forHome, size = good && extraPoint ? c.react.bigGain * 0.6 : good ? c.react.conversion * 1.3 : c.react.takeaway * 0.8;
  return { level: glad ? size : size * c.visitors, mood: glad ? 1 : -1, groan: !glad && size >= c.groanFrom };
}

/** A kick as the game log keeps it (`PlayRecord`): who kicked, what, and how it went in words. */
export interface KickRecord { offense: 0 | 1; playId: string; headline: string; detail: string }

/** A game-log line as the stand hears it: not a kick (`kick` false), or a kick and its reaction (a plain punt: none). */
export function kickHeard(k: KickRecord | undefined, home: 0 | 1, c: CrowdConfig = DEFAULT_CROWD): { kick: boolean; reaction: Reaction | null } {
  if (!k || !['punt', 'fieldGoal', 'extraPoint'].includes(k.playId)) return { kick: false, reaction: null };
  const ours = k.offense === home;
  if (k.playId !== 'punt') return { kick: true, reaction: kickReaction(/ good$/.test(k.headline) && !/ no good$/.test(k.headline), ours, k.playId === 'extraPoint', c) };
  const size = /returned for a touchdown/.test(k.detail) ? c.react.touchdown : /blocked/.test(k.headline) ? c.react.takeaway : 0;
  return { kick: true, reaction: size > 0 ? { level: ours ? size * c.visitors : size, mood: ours ? -1 : 1, groan: ours } : null };
}

export interface CrowdState {
  /** How loud, 0-1. */
  level: number;
  /** -1 (sick about it) to 1 (delighted); 0 = just noise. */
  mood: number;
  /** The reaction under way and what is left of it. */
  react: { level: number; mood: number; leftMs: number } | null;
}
export const QUIET_CROWD: CrowdState = { level: 0, mood: 0, react: null };

/** A new reaction takes over, unless a louder one in the same mood is still going (an extra point doesn't end a touchdown's roar). */
export const withReaction = (s: CrowdState, r: Reaction, c: CrowdConfig = DEFAULT_CROWD): CrowdState =>
  s.react && s.react.mood === r.mood && s.react.level > r.level ? s : { ...s, react: { level: r.level, mood: r.mood, leftMs: c.react.holdMs } };

/** The stand `dtMs` later. */
export function crowdStep(s: CrowdState, target: number, dtMs: number, c: CrowdConfig = DEFAULT_CROWD): CrowdState {
  const r = s.react;
  const want = r ? Math.max(target * (r.mood < 0 ? c.visitors : 1), r.level) : target;
  const k = 1 - Math.exp(-Math.max(0, dtMs) / (want > s.level ? c.riseMs : c.settleMs));
  const m = 1 - Math.exp(-Math.max(0, dtMs) / (r ? c.riseMs : c.settleMs));
  const left = r ? r.leftMs - dtMs : 0;
  return { level: clamp01(s.level + (want - s.level) * k), mood: s.mood + ((r?.mood ?? 0) - s.mood) * m, react: r && left > 0 ? { ...r, leftMs: left } : null };
}

/** How far out of their seats they are, 0-1 (the drawn stand): up for a big down or a big play, down when it goes wrong. */
export const crowdStanding = (s: CrowdState): number => (s.mood < -0.2 ? 0 : clamp01((s.level - 0.3) / 0.5));

/** Is the home crowd chanting for its defense? At the line, before the snap, on a down that matters (a two-point try is one). */
export const chanting = (s: CrowdScene, c: CrowdConfig = DEFAULT_CROWD): boolean =>
  s.atTheLine && !s.live && !s.homeBall && s.situation.down >= c.chantDown;

/** The volume of the three loops: people talking, the roar, and the cheering (whoops and claps) when it's good. */
export function crowdMix(s: CrowdState): { murmur: number; roar: number; cheer: number } {
  return { murmur: 0.3 + 0.35 * s.level, roar: s.level ** 1.5 * (s.mood < 0 ? 1 + 0.4 * s.mood : 1), cheer: Math.max(0, s.mood) * s.level };
}
