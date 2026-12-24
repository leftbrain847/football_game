// Loud sounds made in code (no files to load): gun shots, a cannon, a crash, a thud. Each is a burst of filtered noise with a low
// thump under it and a tail; distance turns it down and dulls it. The browser starts sound only after a touch: call resume()
// from the first one. Silent (and safe) where there is no WebAudio.
//
//   const bang = createBang();   addEventListener('pointerdown', () => bang.resume(), { once: true });
//   bang.play('rifle', { distance: 12 });   bang.play('cannon', { distance: 40 });   bang.muted = true;
export const BANGS = {
  rifle: { gain: 0.9, crack: 0.05, tail: 0.75, cut: 5200, low: 95, thump: 0.13, sweep: 38 }, pistol: { gain: 0.7, crack: 0.035, tail: 0.42, cut: 6500, low: 150, thump: 0.08, sweep: 60 },
  cannon: { gain: 1, crack: 0.16, tail: 2.2, cut: 1300, low: 58, thump: 0.7, sweep: 24 }, crash: { gain: 0.8, crack: 0.2, tail: 1.1, cut: 7000, low: 120, thump: 0.12, sweep: 50 }, thud: { gain: 0.5, crack: 0.02, tail: 0.14, cut: 500, low: 85, thump: 0.12, sweep: 40 },
  firework: { gain: 0.45, crack: 0.07, tail: 1.0, cut: 2400, low: 80, thump: 0.25, sweep: 35 }, near: 6, far: 130, master: 0.6,
};
/** How loud and how bright a sound is at a distance: { gain 0..1, cut (share of its own brightness) }. Pure. */
export function heardAt(distance, C = BANGS) { const d = Math.max(0, distance), g = d <= C.near ? 1 : d >= C.far ? 0 : (C.near / d) * (1 - (d - C.near) / (C.far - C.near)) ** 0.5; return { gain: g, cut: 0.25 + 0.75 * Math.min(1, C.near / Math.max(C.near, d) + 0.1) }; }

export function createBang(C = BANGS, Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext) {
  let ctx = null, noise = null, out = null;
  const open = () => { if (ctx || !Ctx) return ctx; try { ctx = new Ctx(); out = ctx.createDynamicsCompressor(); const m = ctx.createGain(); m.gain.value = C.master; out.connect(m); m.connect(ctx.destination); noise = ctx.createBuffer(1, ctx.sampleRate * 2.5, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } catch { ctx = null; } return ctx; };
  return {
    muted: false, resume() { open()?.resume?.(); },
    /** Returns true if it sounded. */
    play(kind, { distance = 0 } = {}) {
      const K = C[kind], h = heardAt(distance, C); if (!K?.tail || this.muted || h.gain < 0.01 || !ctx || ctx.state !== 'running') return false; const t = ctx.currentTime, g = K.gain * h.gain;
      const n = ctx.createBufferSource(); n.buffer = noise; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(K.cut * h.cut, t); f.frequency.exponentialRampToValueAtTime(Math.max(120, K.cut * h.cut * 0.12), t + K.tail);
      const e = ctx.createGain(); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(g * 0.22, t + K.crack); e.gain.exponentialRampToValueAtTime(0.0005, t + K.tail); n.connect(f); f.connect(e); e.connect(out); n.start(t, Math.random()); n.stop(t + K.tail + 0.05);
      const o = ctx.createOscillator(), oe = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(K.low, t); o.frequency.exponentialRampToValueAtTime(K.sweep, t + K.thump); oe.gain.setValueAtTime(g * 1.1, t); oe.gain.exponentialRampToValueAtTime(0.0005, t + K.thump * 1.6); o.connect(oe); oe.connect(out); o.start(t); o.stop(t + K.thump * 1.7); return true;
    },
  };
}
