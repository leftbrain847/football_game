/**
 * The game's sound, as data (pure): RedZone's cues (games/disk-football/client/src/audio) for the snap, the throw,
 * the catch, a big gain and a touchdown, plus a crowd bed that swells on big plays. Everything is generated in code
 * (WebAudio tones and filtered noise, src/client/game/audio.ts): no sound files, nothing fetched.
 */
import type { SimEvent, ThrowStyle } from '../../engine/src';

/** A short tone: start pitch, optional glide, length and loudness (0-1 before the master volume). */
export interface ToneSpec {
  hz: number;
  /** Glide to this pitch over the tone (`null` = hold). */
  toHz: number | null;
  ms: number;
  gain: number;
  wave: 'sine' | 'triangle' | 'square' | 'sawtooth';
}

/** A breath of filtered noise sweeping between two pitches. */
export interface NoiseSpec {
  fromHz: number;
  toHz: number;
  /** Filter sharpness. */
  q: number;
  gain: number;
}

export interface CrowdConfig {
  /** The bed under every play: filtered noise at this loudness (0-1 before the master volume). */
  bed: number;
  /** Its colour: a low-pass at this pitch, and a slow murmur (Hz, depth 0-1). */
  lowpassHz: number;
  murmurHz: number;
  murmurDepth: number;
  /** A swell: up by this much over `attackMs`, held `holdMs`, back down with this time constant. */
  attackMs: number;
  holdMs: number;
  releaseMs: number;
  /** How far it swells for a big gain, a takeaway and a touchdown. */
  bigGain: number;
  takeaway: number;
  touchdown: number;
}

export interface SoundConfig {
  enabled: boolean;
  /** Master volume, 0-1. */
  volume: number;
  /** Melody: semitone offsets of one octave of the scale (pentatonic keeps any order pleasant). */
  scale: number[];
  /** Pitch of scale step 0, in Hz. */
  rootHz: number;
  /** Highest scale step any sound reaches: rewards climb, but never shrilly. */
  maxStep: number;
  note: { ms: number; gain: number; wave: ToneSpec['wave'] };
  /** A catch rings one scale step higher for every this many yards gained. */
  catchStepYds: number;
  /** A big gain: this many notes up the scale from `fromStep`, this far apart (ms). */
  bigGain: { fromStep: number; notes: number; gapMs: number };
  /** A touchdown runs up the scale: notes, gap (ms). */
  touchdown: { notes: number; gapMs: number };
  snap: ToneSpec;
  /** Ball in flight: a touch ball breathes, a bullet hisses. Lasts the flight. */
  whoosh: Record<ThrowStyle, NoiseSpec>;
  incomplete: ToneSpec;
  interception: ToneSpec;
  tackle: ToneSpec;
  brokenTackle: ToneSpec;
  /** The AI's plays (you watch them at speed) sound this much quieter. */
  theirGain: number;
  crowd: CrowdConfig;
}

export const DEFAULT_SOUND: SoundConfig = {
  enabled: true,
  volume: 0.5,
  scale: [0, 2, 4, 7, 9],
  rootHz: 330,
  maxStep: 7,
  note: { ms: 520, gain: 0.32, wave: 'sine' },
  catchStepYds: 6,
  bigGain: { fromStep: 2, notes: 2, gapMs: 120 },
  touchdown: { notes: 4, gapMs: 110 },
  snap: { hz: 110, toHz: 55, ms: 140, gain: 0.55, wave: 'sine' },
  whoosh: { touch: { fromHz: 500, toHz: 1100, q: 0.9, gain: 0.08 }, bullet: { fromHz: 1400, toHz: 2600, q: 1.6, gain: 0.1 } },
  incomplete: { hz: 196, toHz: 174, ms: 260, gain: 0.18, wave: 'triangle' },
  interception: { hz: 233, toHz: 147, ms: 620, gain: 0.3, wave: 'triangle' },
  tackle: { hz: 90, toHz: 60, ms: 120, gain: 0.45, wave: 'sine' },
  brokenTackle: { hz: 180, toHz: 120, ms: 90, gain: 0.25, wave: 'triangle' },
  theirGain: 0.6,
  crowd: { bed: 0.05, lowpassHz: 900, murmurHz: 0.23, murmurDepth: 0.25, attackMs: 350, holdMs: 1400, releaseMs: 1100, bigGain: 0.12, takeaway: 0.1, touchdown: 0.2 },
};

export type Cue =
  | { kind: 'tone'; spec: ToneSpec; gain: number; delayMs: number }
  | { kind: 'noise'; spec: NoiseSpec; ms: number; gain: number }
  | { kind: 'note'; step: number; gain: number; delayMs: number }
  | { kind: 'swell'; level: number };

export interface CueContext {
  /** A gain of at least this many yards is a big play. */
  bigPlayYds: number;
  /** Sim time runs this many times faster than real time (the AI's plays). */
  speed: number;
  /** Your play, or the AI's. */
  yours: boolean;
}

/** What one tick of the sim sounds like. */
export function cuesFor(events: readonly SimEvent[], ctx: CueContext, cfg: SoundConfig = DEFAULT_SOUND): Cue[] {
  const g = ctx.yours ? 1 : cfg.theirGain;
  const speed = Math.max(1e-3, ctx.speed);
  const out: Cue[] = [];
  const tone = (spec: ToneSpec, gain = 1, delayMs = 0) => out.push({ kind: 'tone', spec, gain: gain * g, delayMs });
  const note = (step: number, delayMs = 0, gain = 1) => out.push({ kind: 'note', step: Math.min(cfg.maxStep, Math.max(0, Math.floor(step))), gain: gain * g, delayMs });
  for (const e of events) {
    switch (e.type) {
      case 'snap':
        tone(cfg.snap);
        break;
      case 'throw':
        out.push({ kind: 'noise', spec: cfg.whoosh[e.style], ms: Math.max(0, e.arriveMs - e.timeMs) / speed, gain: g });
        break;
      case 'lateral':
        out.push({ kind: 'noise', spec: cfg.whoosh.touch, ms: Math.max(0, e.arriveMs - e.timeMs) / speed, gain: 0.7 * g });
        break;
      case 'catch':
        note(Math.max(0, e.yards) / cfg.catchStepYds, 0, 0.6);
        break;
      case 'brokenTackle':
      case 'shakeOff':
        tone(cfg.brokenTackle);
        break;
      // A carrier's move that beats his man sounds like a broken tackle.
      case 'move':
        if (e.outcome === 'beat') tone(cfg.brokenTackle);
        break;
      case 'looseBall':
        tone(cfg.tackle);
        break;
      case 'tackle':
        // Heard already when the ball came out.
        if (events.some((x) => x.type === 'fumble' && x.live)) break;
        tone(cfg.tackle);
        break;
      case 'sack':
        tone(cfg.tackle);
        break;
      case 'incomplete':
        tone(cfg.incomplete);
        break;
      case 'interception':
        tone(cfg.interception);
        out.push({ kind: 'swell', level: cfg.crowd.takeaway });
        break;
      case 'touchdown':
        for (let i = 0; i < cfg.touchdown.notes; i++) note(i + 1, i * cfg.touchdown.gapMs);
        out.push({ kind: 'swell', level: cfg.crowd.touchdown });
        break;
      case 'ball_down':
        if (e.result.outcome !== 'touchdown' && e.result.yards >= ctx.bigPlayYds) {
          for (let i = 0; i < cfg.bigGain.notes; i++) note(cfg.bigGain.fromStep + i, i * cfg.bigGain.gapMs);
          out.push({ kind: 'swell', level: cfg.crowd.bigGain });
        }
        break;
      default:
        break;
    }
  }
  return out;
}

/** A scale step's pitch, in Hz (0 = the root; wraps up into higher octaves). */
export function noteHz(step: number, cfg: SoundConfig = DEFAULT_SOUND): number {
  const n = Math.min(cfg.maxStep, Math.max(0, Math.floor(step)));
  const semis = (cfg.scale[n % cfg.scale.length] ?? 0) + 12 * Math.floor(n / cfg.scale.length);
  return cfg.rootHz * 2 ** (semis / 12);
}

/** The crowd's loudness over a swell: points (ms from now, gain) to ramp through, ending back on the bed. */
export function swellEnvelope(level: number, c: CrowdConfig = DEFAULT_SOUND.crowd): { atMs: number; gain: number }[] {
  const peak = c.bed + Math.max(0, level);
  return [
    { atMs: 0, gain: c.bed },
    { atMs: c.attackMs, gain: peak },
    { atMs: c.attackMs + c.holdMs, gain: peak },
    { atMs: c.attackMs + c.holdMs + c.releaseMs * 3, gain: c.bed },
  ];
}
