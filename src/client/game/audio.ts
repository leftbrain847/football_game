/**
 * The game's sound on WebAudio, ported from RedZone (games/disk-football/client/src/audio/sound.ts): tones, filtered
 * noise and a pentatonic melody, plus a crowd bed (looped noise, low-passed, with a slow murmur) that swells on big
 * plays. Generated in code; nothing is fetched. Silent until a gesture unlocks audio; the mute choice is remembered.
 */
import { noteHz, swellEnvelope, type Cue, type NoiseSpec, type SoundConfig, type ToneSpec } from '../../game/sound';

const MUTE_KEY = 'football-game.muted';

/**
 * The audio session (navigator.audioSession, Safari only) for sound on and muted. On iPhone, "playback" plays through
 * the silent switch but pauses other audio; "ambient" mixes with it. So muting hands the phone back to your music or
 * podcast, and unmuting takes it again.
 */
export const AUDIO_SESSION = { on: 'playback', muted: 'ambient' } as const;

/** Sound plays only while the page shows and you haven't muted it (a hidden page, the app left: silent). */
export const audioWanted = (hidden: boolean, muted: boolean): boolean => !hidden && !muted;

/** Ask for the session that fits; no-op where the browser has none. */
export function applySession(nav: unknown, muted: boolean): boolean {
  const s = (nav as { audioSession?: { type: string } } | undefined)?.audioSession;
  if (!s) return false;
  try {
    s.type = muted ? AUDIO_SESSION.muted : AUDIO_SESSION.on;
    return true;
  } catch {
    return false;
  }
}
/** Attack of every envelope, in s (avoids clicks). */
const ATTACK_S = 0.006;
/** Envelopes decay to this (exponential ramps can't reach 0). */
const FLOOR = 0.0001;

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private crowd: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted: boolean;
  private bedOn = true;

  private readonly onVisibility = (): void => this.follow();

  constructor(private readonly cfg: SoundConfig) {
    this.muted = read(MUTE_KEY) === '1';
    // Leaving the app (home screen, another tab, the lock button) hides the page: stop the sound until it shows again.
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility);
      window.addEventListener('pagehide', this.onVisibility);
      window.addEventListener('pageshow', this.onVisibility);
    }
  }

  private hidden(): boolean {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden';
  }

  /** Run or stop the context (and hold or hand back the phone's audio) to match whether sound is wanted now. */
  private follow(): void {
    if (!this.ctx) return;
    const on = audioWanted(this.hidden(), this.muted);
    applySession(navigator, !on);
    (on ? this.ctx.resume() : this.ctx.suspend()).catch(() => {});
  }

  /** Call from a user gesture: browsers only start audio after one. */
  unlock(): void {
    if (!this.cfg.enabled) return;
    if (!this.ctx) {
      // Before the context starts: iPhone picks the session (silent switch, other audio) from this.
      applySession(navigator, this.muted);
      const Ctor = (window as { AudioContext?: typeof AudioContext }).AudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.cfg.volume;
      this.master.connect(this.ctx.destination);
      this.startCrowd(this.ctx, this.master);
    }
    // No gesture yet (the tutorial opens on load): resume waits, and a close before then is fine.
    if (this.ctx.state === 'suspended' && audioWanted(this.hidden(), this.muted)) this.ctx.resume().catch(() => {});
  }

  get isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    write(MUTE_KEY, this.muted ? '1' : '0');
    if (this.master) this.master.gain.value = this.muted ? 0 : this.cfg.volume;
    // Muted: stop the context too, so the phone lets other audio play again.
    if (this.ctx) this.follow();
    else applySession(navigator, this.muted);
    return this.muted;
  }

  dispose(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility);
      window.removeEventListener('pagehide', this.onVisibility);
      window.removeEventListener('pageshow', this.onVisibility);
    }
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.master = null;
    this.crowd = null;
  }

  play(cues: readonly Cue[]): void {
    for (const c of cues) {
      if (c.kind === 'tone') this.tone(c.spec, c.gain, c.delayMs);
      else if (c.kind === 'noise') this.noise(c.spec, c.ms, c.gain);
      else if (c.kind === 'note') this.tone({ hz: noteHz(c.step, this.cfg), toHz: null, ...this.cfg.note }, c.gain, c.delayMs);
      else this.swell(c.level);
    }
  }

  /** Where another player of sounds (./feel_sound.ts) plugs in, or null while nothing can sound (no gesture yet, muted). */
  outlet(): { ctx: AudioContext; node: AudioNode } | null {
    const ctx = this.live();
    return ctx && this.master ? { ctx, node: this.master } : null;
  }

  /** The plain crowd bed on or off (off while Game-day sound's own crowd plays). */
  setBed(on: boolean): void {
    if (this.bedOn === on) return;
    this.bedOn = on;
    if (!this.ctx || !this.crowd) return;
    this.crowd.gain.cancelScheduledValues(this.ctx.currentTime);
    this.crowd.gain.value = on ? this.cfg.crowd.bed : 0;
  }

  private live(): AudioContext | null {
    return this.ctx && this.master && !this.muted && this.ctx.state === 'running' ? this.ctx : null;
  }

  private noise(n: NoiseSpec, ms: number, gain: number): void {
    const ctx = this.live();
    if (!ctx || !this.master || ms <= 0) return;
    this.noiseBuf ??= whiteNoise(ctx);
    const at = ctx.currentTime;
    const end = at + ms / 1000;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = n.q;
    filter.frequency.setValueAtTime(n.fromHz, at);
    filter.frequency.exponentialRampToValueAtTime(n.toHz, end);
    const env = ctx.createGain();
    // Swell in and out: the ball arriving, not a burst.
    env.gain.setValueAtTime(FLOOR, at);
    env.gain.exponentialRampToValueAtTime(Math.max(FLOOR, n.gain * gain), at + (end - at) * 0.6);
    env.gain.exponentialRampToValueAtTime(FLOOR, end);
    src.connect(filter).connect(env).connect(this.master);
    src.start(at);
    src.stop(end + 0.02);
  }

  private tone(t: ToneSpec, gain: number, delayMs: number): void {
    const ctx = this.live();
    if (!ctx || !this.master) return;
    const at = ctx.currentTime + delayMs / 1000;
    const end = at + t.ms / 1000;
    const osc = ctx.createOscillator();
    osc.type = t.wave;
    osc.frequency.setValueAtTime(t.hz, at);
    if (t.toHz !== null) osc.frequency.exponentialRampToValueAtTime(t.toHz, end);
    const env = ctx.createGain();
    env.gain.setValueAtTime(FLOOR, at);
    env.gain.exponentialRampToValueAtTime(Math.max(FLOOR, t.gain * gain), at + ATTACK_S);
    env.gain.exponentialRampToValueAtTime(FLOOR, end);
    osc.connect(env).connect(this.master);
    osc.start(at);
    osc.stop(end + 0.02);
  }

  /** The bed: looped noise, low-passed, its level breathing slowly. */
  private startCrowd(ctx: AudioContext, out: GainNode): void {
    const c = this.cfg.crowd;
    this.noiseBuf ??= whiteNoise(ctx);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = c.lowpassHz;
    const murmur = ctx.createGain();
    murmur.gain.value = 1;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = c.murmurHz;
    const depth = ctx.createGain();
    depth.gain.value = c.murmurDepth;
    lfo.connect(depth).connect(murmur.gain);
    this.crowd = ctx.createGain();
    this.crowd.gain.value = this.bedOn ? c.bed : 0;
    src.connect(lp).connect(murmur).connect(this.crowd).connect(out);
    src.start();
    lfo.start();
  }

  private swell(level: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.crowd || !this.bedOn) return;
    const now = ctx.currentTime;
    const g = this.crowd.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    for (const p of swellEnvelope(level, this.cfg.crowd).slice(1)) g.linearRampToValueAtTime(p.gain, now + p.atMs / 1000);
  }
}

function whiteNoise(ctx: AudioContext): AudioBuffer {
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Deterministic noise: any seeded sequence sounds the same as random here.
  let x = 0x9e3779b9;
  for (let i = 0; i < data.length; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    data[i] = ((x >>> 0) / 0xffffffff) * 2 - 1;
  }
  return buf;
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the choice lasts this session.
  }
}
