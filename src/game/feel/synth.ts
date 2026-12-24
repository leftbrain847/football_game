/**
 * The game-day sounds as samples, made in code (pure and seeded: the same bytes every time). No recordings, nothing
 * fetched. The client plays them as buffers (src/client/game/feel_sound.ts); a test or a script can read them as numbers.
 *
 * Voices (the cadence, the crowd) are a buzzing source through vowel filters. Pads are struck plastic (a few short rings)
 * over a body thud. All numbers a sound is made of sit in `SYNTH`.
 */

/** Samples per second. The crowd is made at a lower rate: many voices, and nothing worth hearing above 8 kHz. */
export const RATE = 24000;
export const CROWD_RATE = 16000;

export type SampleId = 'padsLight1' | 'padsLight2' | 'padsMid1' | 'padsMid2' | 'padsBig1' | 'padsBig2' | 'turf' | 'slap' | 'boot' | 'down' | 'set' | 'hut' | 'whistle' | 'kill' | 'chant' | 'murmur' | 'cheer' | 'roar' | 'groan';

export interface Sample { data: Float32Array; rate: number }

/** A vowel: its first three resonances, Hz, and how loud each is. */
type Vowel = readonly (readonly [hz: number, gain: number])[];
const VOWEL = {
  ah: [[760, 1], [1250, 0.8], [2600, 0.4]],
  eh: [[600, 1], [1850, 0.9], [2600, 0.45]],
  uh: [[660, 1], [1200, 0.8], [2500, 0.35]],
  ow: [[440, 1], [900, 0.55], [2500, 0.12]],
  oh: [[470, 1], [850, 0.6], [2450, 0.08]],
  ee: [[300, 1], [2250, 0.75], [2900, 0.4]],
  ih: [[420, 1], [1900, 0.8], [2550, 0.4]],
  l: [[360, 1], [1050, 0.35], [2600, 0.12]],
  n: [[270, 1], [1500, 0.12], [2400, 0.05]],
} satisfies Record<string, Vowel>;

export const SYNTH = {
  /**
   * Struck plastic: rings (Hz) and how long each lasts; harder hits have more knocks, more spread and more thud. A
   * phone's speaker plays almost nothing under 300 Hz, so the weight of a hit is `punch` (Hz `punchHz`), not the thud
   * alone: that is what makes a big hit bigger on a phone too.
   */
  pads: {
    rings: [640, 1130, 1720, 2480, 3350],
    ringMs: 13,
    light: { ms: 170, knocks: 2, spreadMs: 10, clack: 0.6, thud: 0.18, thudHz: 120, punch: 0.5, punchHz: 620 },
    mid: { ms: 260, knocks: 3, spreadMs: 16, clack: 0.8, thud: 0.32, thudHz: 95, punch: 1.1, punchHz: 500 },
    big: { ms: 420, knocks: 5, spreadMs: 24, clack: 1, thud: 0.5, thudHz: 72, punch: 1.8, punchHz: 400 },
  },
  /** The quarterback: his pitch when he barks, and how far away he sounds (a low-pass). */
  cadence: { hz: 175, rise: 1.12, lowpassHz: 4200 },
  /** The official's whistle: its pitch, the pea's flutter and depth, its length. */
  whistle: { hz: 2780, flutterHz: 41, flutter: 0.045, ms: 420 },
  /**
   * The home crowd's chant on a big down, two beats and two claps: when each part starts and how long it lasts (ms) in a
   * bar of `barMs`, over `voices` voices that never quite come in together (`looseMs`).
   */
  chant: { barMs: 2000, voices: 26, looseMs: 45, parts: [{ vowel: 'ee', atMs: 0, ms: 330 }, { vowel: 'eh', atMs: 500, ms: 300 }, { vowel: 'n', atMs: 790, ms: 90 }], hiss: { atMs: 870, ms: 130 }, clapsAtMs: [1250, 1550], clappers: 40 },
  /** The crowd's loops: seconds, cross-faded into themselves over `seamS`, and how many voices. */
  crowd: { loopS: 3, seamS: 0.35, voices: 34 },
} as const;

/** A seeded stream of numbers in [0, 1). */
export function stream(seed: number): () => number {
  let x = (seed ^ 0x9e3779b9) | 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

const samples = (ms: number, rate: number): number => Math.max(1, Math.round((ms / 1000) * rate));

/** A resonant band-pass (constant peak gain), run over a source; adds into `out`. */
function band(src: Float32Array, out: Float32Array, hz: number, q: number, gain: number, rate: number): void {
  const w = (2 * Math.PI * Math.min(hz, rate * 0.45)) / rate, alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
  const b0 = alpha / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < src.length; i++) {
    const x = src[i]!;
    const y = b0 * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i] = out[i]! + y * gain;
  }
}

/** One-pole low-pass, in place. */
function dull(a: Float32Array, hz: number, rate: number): Float32Array {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / rate);
  let y = 0;
  for (let i = 0; i < a.length; i++) { y += (a[i]! - y) * k; a[i] = y; }
  return a;
}

/** Scaled so its loudest sample is `peak`, with the first and last few samples eased to 0 (no clicks). */
function finish(a: Float32Array, rate: number, peak = 0.9, easeMs = 2): Float32Array {
  let top = 0;
  for (const v of a) top = Math.max(top, Math.abs(v));
  const g = top > 0 ? peak / top : 0, n = Math.min(samples(easeMs, rate), a.length >> 1);
  for (let i = 0; i < a.length; i++) a[i] = a[i]! * g * Math.min(1, i / n, (a.length - 1 - i) / n);
  return a;
}

export function pads(size: 'light' | 'mid' | 'big', seed: number): Float32Array {
  const P = SYNTH.pads, c = P[size], rnd = stream(seed), n = samples(c.ms, RATE), out = new Float32Array(n);
  for (let k = 0; k < c.knocks; k++) {
    const at = k === 0 ? 0 : samples(rnd() * c.spreadMs, RATE), loud = (k === 0 ? 1 : 0.35 + 0.45 * rnd()) * c.clack;
    for (const hz of P.rings) {
      const f = hz * (0.88 + 0.24 * rnd()), g = loud * (0.4 + 0.6 * rnd()) * (900 / (900 + hz)), tau = samples(P.ringMs, RATE) * (0.5 + rnd()) * (800 / (400 + hz)), ph = rnd() * 6.283;
      const w = (2 * Math.PI * f) / RATE;
      for (let i = at; i < n && i - at < tau * 7; i++) out[i] = out[i]! + g * Math.sin(ph + w * (i - at)) * Math.exp(-(i - at) / tau);
    }
    // The scrape of the shells.
    const scrape = samples(9, RATE);
    for (let i = at; i < Math.min(n, at + scrape * 5); i++) out[i] = out[i]! + (rnd() * 2 - 1) * 0.4 * loud * Math.exp(-(i - at) / scrape);
  }
  // The bodies: a falling thump, and air knocked out (dull noise) under it.
  const air = new Float32Array(n), body = samples(c.ms * 0.22, RATE);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / body;
    phase += (2 * Math.PI * c.thudHz * (0.62 + 0.9 * Math.exp(-t * 2.2))) / RATE;
    out[i] = out[i]! + c.thud * Math.sin(phase) * Math.exp(-t) * Math.min(1, i / 40);
    air[i] = (rnd() * 2 - 1) * c.thud * Math.exp(-t * 1.6);
  }
  // The punch: the same burst of air through the chest and the shells, where a phone can play it.
  const punch = new Float32Array(n);
  band(air, punch, c.punchHz, 1.3, 1, RATE);
  band(air, punch, c.punchHz * 2.3, 1.6, 0.6, RATE);
  let top = 1e-9;
  for (const v of punch) top = Math.max(top, Math.abs(v));
  dull(air, 420, RATE);
  for (let i = 0; i < n; i++) out[i] = Math.tanh((out[i]! + air[i]! + (punch[i]! / top) * c.punch) * 1.5);
  return finish(out, RATE, 0.95, 0.6);
}

/** A body or a ball landing on grass. */
export function turf(seed: number): Float32Array {
  const n = samples(230, RATE), rnd = stream(seed), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (rnd() * 2 - 1) * Math.exp(-i / samples(38, RATE));
  dull(dull(out, 700, RATE), 1100, RATE);
  for (let i = 0; i < n; i++) out[i] = out[i]! + 0.08 * Math.sin((2 * Math.PI * 58 * i) / RATE) * Math.exp(-i / samples(45, RATE));
  return finish(out, RATE);
}

/** Leather into gloves. */
export function slap(seed: number): Float32Array {
  const n = samples(120, RATE), rnd = stream(seed), src = new Float32Array(n), out = new Float32Array(n);
  for (let i = 0; i < n; i++) src[i] = (rnd() * 2 - 1) * (Math.exp(-i / samples(4, RATE)) + 0.25 * Math.exp(-i / samples(22, RATE)));
  band(src, out, 900, 1.1, 1, RATE);
  band(src, out, 2100, 1.4, 0.6, RATE);
  for (let i = 0; i < n; i++) out[i] = out[i]! + 0.22 * Math.sin((2 * Math.PI * 170 * i) / RATE) * Math.exp(-i / samples(16, RATE));
  return finish(out, RATE, 0.9, 0.6);
}

/** A foot through the ball: a hollow thump with a slap on the front. */
export function boot(seed: number): Float32Array {
  const n = samples(210, RATE), rnd = stream(seed), src = new Float32Array(n), out = new Float32Array(n);
  for (let i = 0; i < n; i++) src[i] = (rnd() * 2 - 1) * (0.8 * Math.exp(-i / samples(5, RATE)) + 0.2 * Math.exp(-i / samples(30, RATE)));
  band(src, out, 520, 1.6, 1.4, RATE);
  band(src, out, 1500, 1.3, 0.5, RATE);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / samples(42, RATE);
    phase += (2 * Math.PI * (230 + 260 * Math.exp(-t * 3))) / RATE;
    out[i] = Math.tanh(out[i]! * 1.4 + 0.75 * Math.sin(phase) * Math.exp(-t) * Math.min(1, i / 30));
  }
  return finish(out, RATE, 0.92, 0.8);
}

/** One stretch of speech: a vowel sung at a pitch, a hiss, a burst or a gap. */
type Sound = { ms: number; gain: number } & ({ vowel: Vowel; breath: number } | { hissHz: number } | { gap: true });

const WORDS: Record<'down' | 'set' | 'hut' | 'kill', Sound[]> = {
  // The change of play, called twice.
  kill: [{ hissHz: 2300, ms: 38, gain: 0.55 }, { vowel: VOWEL.ih, breath: 0.12, ms: 130, gain: 1 }, { vowel: VOWEL.l, breath: 0, ms: 85, gain: 0.55 }, { gap: true, ms: 90, gain: 0 }, { hissHz: 2300, ms: 38, gain: 0.55 }, { vowel: VOWEL.ih, breath: 0.12, ms: 130, gain: 1 }, { vowel: VOWEL.l, breath: 0, ms: 85, gain: 0.55 }],
  down: [{ vowel: VOWEL.n, breath: 0, ms: 25, gain: 0.5 }, { hissHz: 2600, ms: 9, gain: 0.5 }, { vowel: VOWEL.ah, breath: 0.12, ms: 170, gain: 1 }, { vowel: VOWEL.ow, breath: 0.08, ms: 110, gain: 0.8 }, { vowel: VOWEL.n, breath: 0, ms: 110, gain: 0.45 }],
  set: [{ hissHz: 5200, ms: 95, gain: 0.3 }, { vowel: VOWEL.eh, breath: 0.12, ms: 170, gain: 1 }, { gap: true, ms: 28, gain: 0 }, { hissHz: 3600, ms: 28, gain: 0.35 }],
  hut: [{ vowel: VOWEL.uh, breath: 1, ms: 45, gain: 0.4 }, { vowel: VOWEL.uh, breath: 0.12, ms: 120, gain: 1 }, { gap: true, ms: 22, gain: 0 }, { hissHz: 3600, ms: 24, gain: 0.35 }],
};

/** The quarterback barks one word. */
export function bark(word: 'down' | 'set' | 'hut' | 'kill', seed: number): Float32Array {
  const C = SYNTH.cadence, rnd = stream(seed), total = WORDS[word].reduce((s, p) => s + p.ms, 0);
  const n = samples(total + 40, RATE), out = new Float32Array(n);
  let at = 0, phase = 0;
  for (const p of WORDS[word]) {
    const len = samples(p.ms, RATE), src = new Float32Array(Math.min(n - at, len + samples(14, RATE))), ease = samples(9, RATE);
    if ('vowel' in p) {
      for (let i = 0; i < src.length; i++) {
        const u = i / len;
        // A shout: the pitch jumps, then drops off; a little roughness.
        const hz = C.hz * (1 + (C.rise - 1) * Math.sin(Math.PI * Math.min(1, u * 1.2)) - 0.1 * u) * (1 + 0.025 * (rnd() * 2 - 1));
        phase = (phase + hz / RATE) % 1;
        // Opens slowly and snaps shut: the snap is what gives a voice its edge.
        const buzz = phase < 0.6 ? (phase / 0.6) ** 2 - 0.2 : -0.2;
        src[i] = (buzz * (1 - p.breath) + (rnd() * 2 - 1) * p.breath) * Math.min(1, i / ease, (src.length - i) / ease);
      }
      const y = new Float32Array(src.length);
      for (const [hz, g] of p.vowel) band(src, y, hz, 5.5, g, RATE);
      let top = 1e-9;
      for (const v of y) top = Math.max(top, Math.abs(v));
      for (let i = 0; i < y.length; i++) out[at + i] = out[at + i]! + (y[i]! / top) * p.gain;
    } else if ('hissHz' in p) {
      for (let i = 0; i < src.length; i++) src[i] = (rnd() * 2 - 1) * Math.min(1, i / 24, (src.length - i) / ease);
      const y = new Float32Array(src.length);
      band(src, y, p.hissHz, 0.9, p.gain, RATE);
      for (let i = 0; i < y.length; i++) out[at + i] = out[at + i]! + y[i]!;
    }
    at += len;
  }
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i]! * 1.8);
  return finish(dull(out, C.lowpassHz, RATE), RATE, 0.9, 3);
}

/** The official's whistle. */
export function whistle(seed: number): Float32Array {
  const W = SYNTH.whistle, n = samples(W.ms, RATE), rnd = stream(seed), out = new Float32Array(n);
  let a = 0, b = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, pea = Math.sin(2 * Math.PI * W.flutterHz * t);
    const hz = W.hz * (1 + W.flutter * pea) * (0.97 + 0.03 * Math.min(1, t / 0.04));
    a += (2 * Math.PI * hz) / RATE;
    b += (2 * Math.PI * hz * 1.21) / RATE;
    out[i] = (Math.sin(a) + 0.35 * Math.sin(b) + 0.12 * (rnd() * 2 - 1)) * (0.72 + 0.28 * pea) * Math.min(1, i / 160, (n - i) / 900);
  }
  return finish(out, RATE);
}

interface CrowdVoice { loHz: number; hiHz: number; glide: number; onMs: [number, number]; offMs: [number, number]; vowel: Vowel; hiss: number; dullHz: number; claps: number }

const CROWD: Record<'murmur' | 'cheer' | 'roar', CrowdVoice> = {
  murmur: { loHz: 95, hiHz: 230, glide: 0.12, onMs: [90, 260], offMs: [40, 700], vowel: VOWEL.uh, hiss: 0.35, dullHz: 1500, claps: 0 },
  cheer: { loHz: 210, hiHz: 520, glide: 0.25, onMs: [350, 1100], offMs: [60, 500], vowel: VOWEL.eh, hiss: 0.7, dullHz: 4200, claps: 26 },
  roar: { loHz: 130, hiHz: 380, glide: 0.15, onMs: [700, 1800], offMs: [20, 250], vowel: VOWEL.ah, hiss: 1.1, dullHz: 2800, claps: 0 },
};

/** Many voices at once, each coming and going at its own pitch, as one loop with no seam. */
export function crowdLoop(kind: 'murmur' | 'cheer' | 'roar', seed: number): Float32Array {
  const c = CROWD[kind], S = SYNTH.crowd, rnd = stream(seed), R = CROWD_RATE;
  const n = samples(S.loopS * 1000, R), seam = samples(S.seamS * 1000, R), len = n + seam;
  const src = new Float32Array(len), span = (r: [number, number]) => samples(r[0] + rnd() * (r[1] - r[0]), R);
  for (let v = 0; v < S.voices; v++) {
    const loud = 0.4 + 0.6 * rnd();
    // Each starts somewhere inside a breath, so the loop doesn't open with everyone at once.
    for (let at = -span(c.onMs); at < len; at += span(c.offMs)) {
      const on = span(c.onMs), hz = c.loHz * (c.hiHz / c.loHz) ** rnd(), up = c.glide * (rnd() * 2 - 1);
      let ph = rnd();
      for (let i = Math.max(0, -at); i < on && at + i < len; i++) {
        const u = i / on;
        ph += (hz * (1 + up * u)) / R;
        if (ph >= 1) ph -= 1;
        src[at + i] = src[at + i]! + (ph < 0.4 ? 0.6 : -0.4) * loud * Math.min(1, u * 5, (1 - u) * 4);
      }
      at += on;
    }
  }
  const amount = c.hiss * Math.sqrt(S.voices) * 0.55;
  for (let i = 0; i < len; i++) src[i] = src[i]! + (rnd() * 2 - 1) * amount;
  const out = new Float32Array(len);
  for (const [hz, g] of c.vowel) band(src, out, hz, 1.6, g, R);
  for (let k = 0; k < c.claps * S.loopS; k++) {
    const at = Math.floor(rnd() * (len - 400)), g = 1.6 * (0.3 + 0.7 * rnd());
    for (let i = 0; i < 400; i++) out[at + i] = out[at + i]! + (rnd() * 2 - 1) * g * Math.exp(-i / 60);
  }
  dull(out, c.dullHz, R);
  // The stretch past the end fades out as the start fades in: played round and round, nothing jumps.
  const loop = out.slice(0, n);
  for (let i = 0; i < seam; i++) {
    const u = i / seam;
    loop[i] = out[i]! * Math.sqrt(u) + out[n + i]! * Math.sqrt(1 - u);
  }
  let top = 1e-9;
  for (const v of loop) top = Math.max(top, Math.abs(v));
  for (let i = 0; i < n; i++) loop[i] = (loop[i]! / top) * 0.9;
  return loop;
}

/** One bar of the home crowd's chant, played round and round while their defense digs in. */
export function chant(seed: number): Float32Array {
  const C = SYNTH.chant, R = CROWD_RATE, n = samples(C.barMs, R), rnd = stream(seed), out = new Float32Array(n);
  const voices = Array.from({ length: C.voices }, () => ({ hz: 130 * 2.6 ** rnd(), late: rnd() * C.looseMs, loud: 0.4 + 0.6 * rnd(), ph: rnd() }));
  for (const [k, p] of C.parts.entries()) {
    const src = new Float32Array(n), y = new Float32Array(n), len = samples(p.ms, R);
    for (const v of voices) {
      const at = samples(p.atMs + v.late, R);
      let ph = v.ph;
      for (let i = 0; i < len && at + i < n; i++) {
        const u = i / len;
        // The first word is held high, the second drops.
        ph += (v.hz * (k === 0 ? 1.08 : 1 - 0.12 * u)) / R;
        if (ph >= 1) ph -= 1;
        src[at + i] = src[at + i]! + (ph < 0.4 ? 0.6 : -0.4) * v.loud * Math.min(1, u * 9, (1 - u) * 6);
      }
    }
    const from = samples(p.atMs, R), to = Math.min(n, from + len + samples(C.looseMs, R));
    for (let i = from; i < to; i++) src[i] = src[i]! + (rnd() * 2 - 1) * 1.6 * Math.min(1, (i - from) / 400, (to - i) / 400);
    for (const [hz, g] of VOWEL[p.vowel]) band(src, y, hz, 2.6, g, R);
    for (let i = 0; i < n; i++) out[i] = out[i]! + y[i]!;
  }
  const hiss = new Float32Array(n), h0 = samples(C.hiss.atMs, R), hn = samples(C.hiss.ms, R);
  for (let i = 0; i < hn; i++) hiss[h0 + i] = (rnd() * 2 - 1) * Math.sin((Math.PI * i) / hn);
  band(hiss, out, 5000, 0.8, 1.5, R);
  for (const atMs of C.clapsAtMs) for (let k = 0; k < C.clappers; k++) {
    const at = samples(atMs + rnd() * C.looseMs * 1.4, R), g = 0.5 + rnd();
    for (let i = 0; i < 500 && at + i < n; i++) out[at + i] = out[at + i]! + (rnd() * 2 - 1) * g * Math.exp(-i / 70);
  }
  return finish(dull(out, 5200, R), R, 0.9, 4);
}

/** The whole stand's "ohhh": it comes in fast, falls and dies away. */
export function groan(seed: number): Float32Array {
  const R = CROWD_RATE, n = samples(1700, R), rnd = stream(seed), src = new Float32Array(n), out = new Float32Array(n);
  for (let v = 0; v < SYNTH.crowd.voices; v++) {
    const start = Math.floor(rnd() * 0.16 * R), hz = 115 * 2.4 ** rnd(), drop = 0.18 + 0.2 * rnd(), long = 0.55 + 0.45 * rnd(), loud = 0.4 + 0.6 * rnd();
    let ph = rnd();
    for (let i = start; i < n; i++) {
      const u = (i - start) / (n * long);
      if (u >= 1) break;
      ph += (hz * (1 - drop * u)) / R;
      if (ph >= 1) ph -= 1;
      src[i] = src[i]! + (ph < 0.4 ? 0.6 : -0.4) * loud * Math.min(1, u * 9) * (1 - u);
    }
  }
  for (let i = 0; i < n; i++) src[i] = src[i]! + (rnd() * 2 - 1) * 2.2 * Math.min(1, i / (0.12 * R)) * (1 - i / n) ** 2;
  for (const [hz, g] of VOWEL.oh) band(src, out, hz, 2, g, R);
  return finish(dull(out, 2000, R), R, 0.9, 20);
}

/** How each sample is made. One at a time (the client makes them between plays: the crowd's take a few ms each). */
export const RECIPES: Record<SampleId, () => Sample> = {
  padsLight1: () => ({ data: pads('light', 11), rate: RATE }),
  padsLight2: () => ({ data: pads('light', 12), rate: RATE }),
  padsMid1: () => ({ data: pads('mid', 21), rate: RATE }),
  padsMid2: () => ({ data: pads('mid', 22), rate: RATE }),
  padsBig1: () => ({ data: pads('big', 31), rate: RATE }),
  padsBig2: () => ({ data: pads('big', 32), rate: RATE }),
  turf: () => ({ data: turf(41), rate: RATE }),
  slap: () => ({ data: slap(42), rate: RATE }),
  boot: () => ({ data: boot(43), rate: RATE }),
  hut: () => ({ data: bark('hut', 53), rate: RATE }),
  set: () => ({ data: bark('set', 52), rate: RATE }),
  down: () => ({ data: bark('down', 51), rate: RATE }),
  whistle: () => ({ data: whistle(61), rate: RATE }),
  kill: () => ({ data: bark('kill', 54), rate: RATE }),
  murmur: () => ({ data: crowdLoop('murmur', 71), rate: CROWD_RATE }),
  roar: () => ({ data: crowdLoop('roar', 73), rate: CROWD_RATE }),
  cheer: () => ({ data: crowdLoop('cheer', 72), rate: CROWD_RATE }),
  groan: () => ({ data: groan(74), rate: CROWD_RATE }),
  chant: () => ({ data: chant(75), rate: CROWD_RATE }),
};
export const SAMPLE_IDS = Object.keys(RECIPES) as SampleId[];
