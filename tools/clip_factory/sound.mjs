// The clip's sound, made here from noise and tones (no recordings, no music): a crowd that swells to the end of the
// play, the snap, the hits and the whistle, laid to the same cut the picture follows. 48 kHz mono WAV. Seeded: the
// same clip sounds the same twice.
const RATE = 48000;

/** @param {{shots: {from: number, to: number, speed: number, view: string}[], seconds: number, endMs: number}} plan */
export function soundFor(plan, events, spec) {
  const N = Math.round(plan.seconds * RATE), a = new Float64Array(N);
  let s = 0x9e3779b9 ^ [...String(spec.id)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
  const rnd = () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d); s = Math.imul(s ^ (s >>> 12), 0x297a2d39); s ^= s >>> 15; return ((s >>> 0) / 2147483648) - 1; };
  // Sim ms → clip seconds, in the live shot.
  const live = plan.shots[0], at = (ms) => (ms - live.from) / 1000 / live.speed;
  const end = at(plan.endMs), scored = spec.after[0] !== spec.before[0] || spec.after[1] !== spec.before[1];
  // The crowd: brown-ish noise through two gentle filters, slow murmur, up to the end of the play and a long way down.
  let lo = 0, lo2 = 0, hp = 0;
  const gainAt = (t) => { const up = t < end ? Math.min(1, Math.max(0, (t - end + 2.5) / 2.5)) ** 2 : Math.exp(-(t - end) / (scored ? 3.5 : 1.6)); return 0.10 + (scored ? 0.34 : 0.2) * up; };
  for (let i = 0; i < N; i++) {
    const t = i / RATE;
    lo += 0.11 * (rnd() - lo); lo2 += 0.16 * (lo - lo2); hp += 0.006 * (lo2 - hp);
    a[i] += (lo2 - hp) * 5 * gainAt(t) * (1 + 0.12 * Math.sin(2 * Math.PI * 0.7 * t) + 0.08 * Math.sin(2 * Math.PI * 1.9 * t + 1));
  }
  const add = (t0, dur, f) => { const i0 = Math.round(t0 * RATE); for (let i = 0; i < dur * RATE; i++) if (i0 + i >= 0 && i0 + i < N) a[i0 + i] += f(i / RATE); };
  const thud = (t, v) => { let y = 0; add(t, 0.22, (x) => { y += 0.2 * (rnd() - y); return v * (0.8 * Math.sin(2 * Math.PI * (85 - 120 * x) * x) * Math.exp(-x * 18) + 1.6 * y * Math.exp(-x * 45)); }); };
  const whistle = (t) => add(t, 0.5, (x) => 0.10 * Math.min(1, x * 60) * Math.min(1, (0.5 - x) * 25) * Math.sin(2 * Math.PI * 2850 * x + 5 * Math.sin(2 * Math.PI * 38 * x)));
  let last = -1;
  for (const e of events) {
    const t = at(e.ms);
    if (e.type === 'snap') thud(t, 0.22);
    if (['tackle', 'wrap', 'brokenTackle', 'sack'].includes(e.type) && t - last > 0.12) { thud(t, e.type === 'tackle' || e.type === 'sack' ? 0.6 : 0.35); last = t; }
    if (e.type === 'catch' || e.type === 'interception') thud(t, 0.25);
  }
  whistle(end + 0.12);
  // Slow and close: the same hits, once, low.
  let from = (live.to - live.from) / 1000 / live.speed;
  for (const sh of plan.shots.slice(1)) {
    for (const e of events) if (e.ms >= sh.from && e.ms <= sh.to && ['tackle', 'brokenTackle', 'catch', 'interception', 'sack'].includes(e.type)) thud(from + (e.ms - sh.from) / 1000 / sh.speed, 0.45);
    from += (sh.to - sh.from) / 1000 / sh.speed;
  }
  // Ends gently; soft limit.
  const buf = Buffer.alloc(44 + N * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 2, 40);
  for (let i = 0; i < N; i++) { const fade = Math.min(1, i / (0.08 * RATE), (N - i) / (0.4 * RATE)); buf.writeInt16LE(Math.round(Math.tanh(a[i] * 1.4) * fade * 30000), 44 + i * 2); }
  return buf;
}
