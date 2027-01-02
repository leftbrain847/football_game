/**
 * A small value network: what each option is worth from here, in the units it is taught. Two hidden layers, plain
 * arithmetic (add, multiply, compare), so the same weights and the same inputs give the same answer on every device.
 */
export interface Net { inputs: number; hidden: number; outputs: number; w: Float32Array }

export const netSize = (i: number, h: number, o: number): number => (i + 1) * h + (h + 1) * h + (h + 1) * o;

/**
 * A new mind: every option worth exactly 0, whatever he sees. Only the layers that read the field start from seeded
 * numbers (`draw`, uniform in [0, 1)); they change nothing until he has learned something, but he can't learn without them.
 */
export function newNet(inputs: number, hidden: number, outputs: number, draw: () => number): Net {
  const w = new Float32Array(netSize(inputs, hidden, outputs));
  const a = (inputs + 1) * hidden, b = a + (hidden + 1) * hidden;
  for (let k = 0; k < w.length; k++) {
    const fan = k < a ? inputs : hidden;
    const bias = k < a ? (k + 1) % (inputs + 1) === 0 : (k - (k < b ? a : b) + 1) % (hidden + 1) === 0;
    w[k] = bias ? 0 : ((draw() * 2 - 1) * Math.sqrt(6 / fan)) * (k < b ? 1 : 0);
  }
  return { inputs, hidden, outputs, w };
}

export const copyNet = (n: Net): Net => ({ ...n, w: n.w.slice() });

/** Working space for one pass (kept, so a pass makes no garbage). */
export interface Scratch { h1: Float32Array; h2: Float32Array; out: Float32Array; d1: Float32Array; d2: Float32Array }
export const scratchOf = (n: Pick<Net, 'hidden' | 'outputs'>): Scratch => ({ h1: new Float32Array(n.hidden), h2: new Float32Array(n.hidden), out: new Float32Array(n.outputs), d1: new Float32Array(n.hidden), d2: new Float32Array(n.hidden) });

/** The value of every option for the inputs at `x[at…]`; the answer is in `s.out`. */
export function forward(n: Net, x: Float32Array, at: number, s: Scratch): Float32Array {
  const { inputs: I, hidden: H, outputs: O, w } = n;
  let k = 0;
  for (let j = 0; j < H; j++) {
    let v = 0;
    for (let i = 0; i < I; i++) v += w[k++]! * x[at + i]!;
    v += w[k++]!;
    s.h1[j] = v > 0 ? v : 0.01 * v;
  }
  for (let j = 0; j < H; j++) {
    let v = 0;
    for (let i = 0; i < H; i++) v += w[k++]! * s.h1[i]!;
    v += w[k++]!;
    s.h2[j] = v > 0 ? v : 0.01 * v;
  }
  for (let j = 0; j < O; j++) {
    let v = 0;
    for (let i = 0; i < H; i++) v += w[k++]! * s.h2[i]!;
    s.out[j] = v + w[k++]!;
  }
  return s.out;
}

/** Add to `g` the slope of the error `err[o]` on each output (after `forward` on the same inputs). Zero errors are skipped. `top`: only the last layer's. */
export function backward(n: Net, x: Float32Array, at: number, s: Scratch, err: Float32Array, g: Float32Array, top = false): void {
  const { inputs: I, hidden: H, outputs: O, w } = n;
  const a = (I + 1) * H, b = a + (H + 1) * H;
  if (top) {
    for (let o = 0; o < O; o++) {
      const e = err[o]!, k = b + o * (H + 1);
      if (e === 0) continue;
      for (let i = 0; i < H; i++) g[k + i]! += e * s.h2[i]!;
      g[k + H]! += e;
    }
    return;
  }
  s.d2.fill(0);
  for (let o = 0; o < O; o++) {
    const e = err[o]!;
    if (e === 0) continue;
    const k = b + o * (H + 1);
    for (let i = 0; i < H; i++) { s.d2[i]! += e * w[k + i]!; g[k + i]! += e * s.h2[i]!; }
    g[k + H]! += e;
  }
  s.d1.fill(0);
  for (let j = 0; j < H; j++) {
    const e = s.d2[j]! * (s.h2[j]! > 0 ? 1 : 0.01);
    if (e === 0) continue;
    const k = a + j * (H + 1);
    for (let i = 0; i < H; i++) { s.d1[i]! += e * w[k + i]!; g[k + i]! += e * s.h1[i]!; }
    g[k + H]! += e;
  }
  for (let j = 0; j < H; j++) {
    const e = s.d1[j]! * (s.h1[j]! > 0 ? 1 : 0.01);
    if (e === 0) continue;
    const k = j * (I + 1);
    for (let i = 0; i < I; i++) g[k + i]! += e * x[at + i]!;
    g[k + I]! += e;
  }
}

/** Adam: one step down the slope `g` (cleared after). */
export class Adam {
  private m: Float32Array; private v: Float32Array; private a = 1; private b = 1;
  constructor(size: number, public rate: number) { this.m = new Float32Array(size); this.v = new Float32Array(size); }
  step(w: Float32Array, g: Float32Array, scale: number): void {
    this.a *= 0.9; this.b *= 0.999;
    const ca = 1 / (1 - this.a), cb = 1 / (1 - this.b);
    for (let i = 0; i < w.length; i++) {
      const x = g[i]! * scale;
      const m = (this.m[i] = 0.9 * this.m[i]! + 0.1 * x), v = (this.v[i] = 0.999 * this.v[i]! + 0.001 * x * x);
      w[i]! -= (this.rate * m * ca) / (Math.sqrt(v * cb) + 1e-6);
      g[i] = 0;
    }
  }
}

/** Weights as text (16-bit, each layer's own scale would be finer than needed: one scale for all), and back. */
export interface PackedNet { inputs: number; hidden: number; outputs: number; scale: number; data: string }

export function packNet(n: Net): PackedNet {
  let top = 1e-6;
  for (const v of n.w) top = Math.max(top, Math.abs(v));
  const scale = top / 32767;
  let s = '';
  for (const v of n.w) { const q = Math.round(v / scale) & 0xffff; s += String.fromCharCode(q & 255, q >> 8); }
  return { inputs: n.inputs, hidden: n.hidden, outputs: n.outputs, scale, data: btoa(s) };
}

/** Null when the text isn't a net of its stated shape (a broken or old save). */
export function unpackNet(p: PackedNet): Net | null {
  try {
    const s = atob(p.data), size = netSize(p.inputs, p.hidden, p.outputs);
    if (s.length !== size * 2 || !Number.isFinite(p.scale)) return null;
    const w = new Float32Array(size);
    for (let i = 0; i < size; i++) { const q = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8); w[i] = (q > 32767 ? q - 65536 : q) * p.scale; }
    return { inputs: p.inputs, hidden: p.hidden, outputs: p.outputs, w };
  } catch {
    return null;
  }
}
