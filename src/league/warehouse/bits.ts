/**
 * Byte helpers for the warehouse's packed chunks: unsigned varints, zigzag, and bit-packed integer columns (frame of
 * reference: each value as `value - base` in `width` bits, or the same over row-to-row deltas when that is narrower,
 * as for a sorted column like the week or the game). Pure.
 */

export class ByteWriter {
  private buf = new Uint8Array(1024);
  private n = 0;
  private room(k: number): void {
    if (this.n + k <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.n + k) size *= 2;
    const b = new Uint8Array(size);
    b.set(this.buf.subarray(0, this.n));
    this.buf = b;
  }
  byte(v: number): void { this.room(1); this.buf[this.n++] = v & 255; }
  uvarint(v: number): void { while (v >= 128) { this.byte((v % 128) | 128); v = Math.floor(v / 128); } this.byte(v); }
  varint(v: number): void { this.uvarint(v >= 0 ? v * 2 : -v * 2 - 1); }
  bytes(b: Uint8Array): void { this.room(b.length); this.buf.set(b, this.n); this.n += b.length; }
  get length(): number { return this.n; }
  done(): Uint8Array { return this.buf.slice(0, this.n); }
}

export class ByteReader {
  i = 0;
  constructor(readonly b: Uint8Array) {}
  byte(): number { const v = this.b[this.i++]; if (v === undefined) throw new Error('warehouse: chunk ends early'); return v; }
  uvarint(): number { let z = 0, mul = 1, x: number; do { x = this.byte(); z += (x & 127) * mul; mul *= 128; } while (x & 128); return z; }
  varint(): number { const z = this.uvarint(); return z % 2 === 0 ? z / 2 : -(z + 1) / 2; }
  bytes(k: number): Uint8Array { if (this.i + k > this.b.length) throw new Error('warehouse: chunk ends early'); const s = this.b.subarray(this.i, this.i + k); this.i += k; return s; }
}

/** Bits needed for 0…v. */
export const widthOf = (v: number): number => (v <= 0 ? 0 : Math.floor(Math.log2(v)) + 1);

export type IntArray = Uint8Array | Uint16Array | Uint32Array | Int8Array | Int16Array | Int32Array;

/** Packs unsigned values of `width` bits (≤ 32), little-endian bit order. */
function packBits(vals: ArrayLike<number>, width: number): Uint8Array {
  const out = new Uint8Array(Math.ceil((vals.length * width) / 8));
  if (!width) return out;
  let bit = 0;
  for (let i = 0; i < vals.length; i++) {
    let v = vals[i]!, left = width;
    while (left > 0) {
      const byte = bit >>> 3, off = bit & 7, take = Math.min(8 - off, left);
      out[byte]! |= (v % 2 ** take) << off;
      v = Math.floor(v / 2 ** take);
      bit += take;
      left -= take;
    }
  }
  return out;
}

function unpackBits(b: Uint8Array, n: number, width: number, into: (i: number, v: number) => void): void {
  let bit = 0;
  for (let i = 0; i < n; i++) {
    let v = 0, got = 0;
    while (got < width) {
      const byte = bit >>> 3, off = bit & 7, take = Math.min(8 - off, width - got);
      v += ((b[byte]! >>> off) & ((1 << take) - 1)) * 2 ** got;
      got += take;
      bit += take;
    }
    into(i, v);
  }
}

/** One integer column, bit-packed: mode (0 plain, 1 deltas), first value, base, width, then the bits. */
export function writeColumn(w: ByteWriter, col: ArrayLike<number>): void {
  const n = col.length;
  const frame = (from: number, get: (i: number) => number): { base: number; width: number } => {
    let lo = Infinity, hi = -Infinity;
    for (let i = from; i < n; i++) { const v = get(i); if (v < lo) lo = v; if (v > hi) hi = v; }
    return lo === Infinity ? { base: 0, width: 0 } : { base: lo, width: widthOf(hi - lo) };
  };
  const plain = frame(0, (i) => col[i]!);
  const delta = frame(1, (i) => col[i]! - col[i - 1]!);
  const useDelta = n > 1 && delta.width < plain.width;
  const f = useDelta ? delta : plain;
  const vals = new Float64Array(n);
  for (let i = 0; i < n; i++) vals[i] = useDelta ? (i ? col[i]! - col[i - 1]! - f.base : 0) : col[i]! - f.base;
  w.byte(useDelta ? 1 : 0);
  w.varint(useDelta ? col[0]! : 0);
  w.varint(f.base);
  w.byte(f.width);
  w.bytes(packBits(vals, f.width));
}

export function readColumn(r: ByteReader, into: IntArray): void {
  const n = into.length, mode = r.byte(), first = r.varint(), base = r.varint(), width = r.byte();
  const bits = r.bytes(Math.ceil((n * width) / 8));
  if (mode === 1) { let prev = first; unpackBits(bits, n, width, (i, v) => { prev = i ? prev + v + base : first; into[i] = prev; }); }
  else unpackBits(bits, n, width, (i, v) => { into[i] = v + base; });
}

const enc = new TextEncoder(), dec = new TextDecoder();
export const writeJson = (w: ByteWriter, v: unknown): void => { const b = enc.encode(JSON.stringify(v)); w.uvarint(b.length); w.bytes(b); };
export const readJson = <T>(r: ByteReader): T => JSON.parse(dec.decode(r.bytes(r.uvarint()))) as T;
export const encodeJson = (v: unknown): Uint8Array => enc.encode(JSON.stringify(v));
export const decodeJson = <T>(b: Uint8Array): T => JSON.parse(dec.decode(b)) as T;
