/**
 * Game-day sound on WebAudio: plays the samples of `src/game/feel/synth.ts` as the pure rules ask (`cues.ts` for what a
 * tick sounds like, `crowd.ts` for how loud the stand is). It goes out through `Sound` (./audio.ts), so mute, the silent
 * switch and leaving the app work as they always have. Samples are made between plays, one a frame, never mid-snap.
 */
import type { PlayState } from '../../../engine/src';
import type { CueContext, SoundConfig } from '../../game/sound';
import { chanting, crowdMix, crowdStanding, crowdStep, crowdTarget, QUIET_CROWD, reactionTo, withReaction, type CrowdScene, type CrowdState, type Reaction } from '../../game/feel/crowd';
import { cadenceCues, DEFAULT_FEEL_CUES, gameDayCues, type SampleCue } from '../../game/feel/cues';
import { hitsOf } from '../../game/feel/hits';
import { RECIPES, SAMPLE_IDS, type SampleId } from '../../game/feel/synth';
import type { Sound } from './audio';

export const FEEL_MIX = {
  /** The crowd's three loops at their fullest (before the master volume), and the groan. */
  murmur: 0.1,
  roar: 0.42,
  cheer: 0.3,
  groan: 0.4,
  /** The home crowd's chant for its defense, and how fast it comes and goes (s). */
  chant: 0.26,
  chantFollowS: 0.25,
  /** The groan comes this long after a kick's boot. */
  kickMs: 350,
  /** Each loop plays once left and once right, this much slower on the right: wide, and never the same bar twice. */
  spread: 0.8,
  detune: 0.94,
  /** A hit at the screen's edge is this far to that side (1 = all the way). */
  hitSpread: 0.6,
  /** How quickly a loop's volume follows (s). */
  followS: 0.05,
  /** No sample repeats at the same pitch: up to this share up or down. */
  vary: 0.07,
  /** Everything together stays under the ceiling: a compressor from this level, dB, at this ratio. */
  ceilingDb: -14,
  ratio: 6,
  /** The level of the lot: the settled crowd measures about as loud as the plain bed it replaces (recorded in Chrome). */
  trim: 1.25,
} as const;

const LOOPS = ['murmur', 'roar', 'cheer', 'chant'] as const;
type Loop = (typeof LOOPS)[number];

export class FeelSound {
  private readonly made = new Map<SampleId, AudioBuffer>();
  private bus: { ctx: AudioContext; node: AudioNode; end: AudioNode } | null = null;
  private loops = new Map<Loop, { gain: GainNode; stop: () => void }>();
  private cadence: AudioBufferSourceNode[] = [];
  private crowd: CrowdState = QUIET_CROWD;
  private lined: unknown = null;
  /** The last frame was at the line: a new snap now is a play changed there. */
  private atLine = false;
  private play: string | null = null;
  private count = 0;
  /** How long the chant still sounds after it stops (ms). */
  private chantLeftMs = 0;

  constructor(private readonly sound: Sound, private readonly plain: SoundConfig) {}

  /**
   * One tick's events. `homeBall`: the team the crowd roots for has the ball. `sideOf`: where a spot on the field is on
   * the screen now, -1 (left edge) to 1.
   */
  tick(before: PlayState, now: PlayState, ctx: CueContext, homeBall: boolean, sideOf: (at: { x: number; y: number }) => number = () => 0): void {
    if (now.events.some((e) => e.type === 'snap')) this.hushCadence();
    const { samples, kept } = gameDayCues(now.events, hitsOf(before, now.events), now.tick, ctx, undefined, this.plain, (id) => before.disks.find((d) => d.id === id)?.pos);
    this.sound.play(kept);
    for (const s of samples) this.playSample(s, s.at ? sideOf(s.at) : 0);
    for (const e of now.events) if (e.type === 'ball_down') this.react(reactionTo(e.result, now.situation, homeBall), 180);
  }

  /** A kick shown by its banner alone (no snap is drawn): the boot, then the stand. `r` null = a punt. */
  kick(r: Reaction | null): void {
    this.boot();
    this.react(r, FEEL_MIX.kickMs);
  }

  /** A kick drawn on the field: the boot as the foot meets the ball; the stand, once it is known, by `stand`. */
  boot(): void { this.playSample({ kind: 'sample', id: 'boot', gain: DEFAULT_FEEL_CUES.boot, delayMs: 0 }); }
  stand(r: Reaction | null): void { this.react(r, 0); }

  /** How far the stand is out of its seats (0-1). */
  get standing(): number { return crowdStanding(this.crowd); }

  private react(r: Reaction | null, delayMs: number): void {
    if (!r) return;
    this.crowd = withReaction(this.crowd, r);
    if (r.groan) this.playSample({ kind: 'sample', id: 'groan', gain: FEEL_MIX.groan, delayMs });
  }

  /** Once a drawn frame. `snap` is the snap lined up (its identity): a new one at the line starts the cadence. `play`: the play called. */
  frame(dtMs: number, scene: CrowdScene, snap: unknown, yours: boolean, play: string | null = null): void {
    this.sound.setBed(false);
    const out = this.sound.outlet();
    if (!scene.live) this.makeOne(out?.ctx ?? null);
    // A new snap (an audible is one), the picker or a sheet over the game: the words still to come don't.
    if (this.lined !== snap || !scene.atTheLine) this.hushCadence();
    if (scene.atTheLine && !scene.live && this.lined !== snap) {
      this.lined = snap;
      for (const c of cadenceCues(yours, !this.atLine ? 'first' : play !== null && play === this.play ? 'again' : 'changed', undefined, this.plain)) this.playSample(c);
    }
    this.atLine = scene.atTheLine && !scene.live;
    this.play = play;
    this.crowd = crowdStep(this.crowd, crowdTarget(scene), dtMs);
    // Counted down while muted too, so none of it is left over when the sound comes back.
    this.chantLeftMs = chanting(scene) ? FEEL_MIX.chantFollowS * 6000 : Math.max(0, this.chantLeftMs - dtMs);
    if (!this.chantLeftMs) this.drop('chant');
    if (!out) return;
    const mix = { ...crowdMix(this.crowd), chant: chanting(scene) ? 1 : 0 };
    for (const id of LOOPS) {
      // Dropped once it has died away, so the next one starts on its first beat.
      if (id === 'chant' && !mix.chant && !this.chantLeftMs) continue;
      const l = this.loops.get(id) ?? this.startLoop(id);
      l?.gain.gain.setTargetAtTime(mix[id] * FEEL_MIX[id], out.ctx.currentTime, id === 'chant' ? FEEL_MIX.chantFollowS : FEEL_MIX.followS);
    }
  }

  /** Off (the switch, or the game is left): everything stops and the plain bed is back. */
  off(): void {
    if (this.bus) {
      this.hushCadence();
      for (const l of this.loops.values()) l.stop();
      this.loops.clear();
      this.bus.node.disconnect();
      this.bus.end.disconnect();
      this.bus = null;
    }
    this.crowd = QUIET_CROWD;
    this.chantLeftMs = 0;
    this.lined = null;
    this.atLine = false;
    this.sound.setBed(true);
  }

  private makeOne(ctx: AudioContext | null): void {
    if (!ctx) return;
    const id = SAMPLE_IDS.find((k) => !this.made.has(k));
    if (!id) return;
    const s = RECIPES[id](), b = ctx.createBuffer(1, s.data.length, s.rate);
    b.getChannelData(0).set(s.data);
    this.made.set(id, b);
  }

  /** The one way out: every sound here goes through the ceiling, then the game's master volume. */
  private out(): { ctx: AudioContext; node: AudioNode } | null {
    const o = this.sound.outlet();
    if (!o) return null;
    if (!this.bus) {
      const lid = o.ctx.createDynamicsCompressor();
      lid.threshold.value = FEEL_MIX.ceilingDb;
      lid.ratio.value = FEEL_MIX.ratio;
      lid.attack.value = 0.003;
      lid.release.value = 0.18;
      const trim = o.ctx.createGain();
      trim.gain.value = FEEL_MIX.trim;
      lid.connect(trim).connect(o.node);
      this.bus = { ctx: o.ctx, node: lid, end: trim };
    }
    return this.bus;
  }

  private playSample(c: SampleCue, side = 0): void {
    const buffer = this.made.get(c.id), o = buffer ? this.out() : null;
    if (!buffer || !o || c.gain <= 0) return;
    const src = o.ctx.createBufferSource(), g = o.ctx.createGain();
    src.buffer = buffer;
    // A fixed walk of pitches (not random): neighbours always differ.
    src.playbackRate.value = 1 + FEEL_MIX.vary * Math.sin(++this.count * 2.4);
    g.gain.value = c.gain;
    if (side) {
      const pan = o.ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, side)) * FEEL_MIX.hitSpread;
      // A panner plays the middle at 0.71 in each ear; a hit is as loud as an unplaced sound.
      g.gain.value = c.gain * Math.SQRT2;
      src.connect(g).connect(pan).connect(o.node);
    } else src.connect(g).connect(o.node);
    src.start(o.ctx.currentTime + c.delayMs / 1000);
    if (c.cadence) this.cadence.push(src);
  }

  private hushCadence(): void {
    for (const s of this.cadence) s.stop();
    this.cadence = [];
  }

  private drop(id: Loop): void {
    this.loops.get(id)?.stop();
    this.loops.delete(id);
  }

  private startLoop(id: Loop): { gain: GainNode; stop: () => void } | null {
    const buffer = this.made.get(id), o = buffer ? this.out() : null;
    if (!buffer || !o) return null;
    const gain = o.ctx.createGain();
    gain.gain.value = 0;
    gain.connect(o.node);
    // The chant is one crowd in time: both sides the same, nearly in the middle.
    const together = id === 'chant';
    const srcs = (together ? [0] : [-1, 1]).map((side) => {
      const src = o.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.playbackRate.value = side <= 0 ? 1 : FEEL_MIX.detune;
      const pan = o.ctx.createStereoPanner();
      pan.pan.value = side * FEEL_MIX.spread;
      src.connect(pan).connect(gain);
      src.start(0, side <= 0 ? 0 : buffer.duration / 2);
      return src;
    });
    const l = { gain, stop: () => { for (const s of srcs) s.stop(); gain.disconnect(); } };
    this.loops.set(id, l);
    return l;
  }
}
