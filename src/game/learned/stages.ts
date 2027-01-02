/**
 * Trained minds as a small file (docs/learned_stages.md): one file a matchup, each man as he was after 100, 1,000, 5,000
 * and 20,000 practice reps, so "how much has he learned" works the moment the page opens. Nothing is stored for 0 reps:
 * an empty mind is made, never loaded. A file says which options and how many things seen it was trained with, and is
 * refused when the drill has changed since. No DOM, no storage.
 */
import { netSize, type Net } from './net';

export const STAGE_FORMAT = 1;
/** The stages everyone is saved at. 0 is the empty mind. */
export const STAGE_REPS = [0, 100, 1000, 5000, 20_000] as const;
/** The shares of his pay that come from doing his job; the rest is EPA. 0 is "EPA only", 1 is "full". */
export const SHARES = [0, 0.25, 0.5, 0.75, 1] as const;

/** A mind in one byte a weight: every row of weights has its own scale (4 bytes), so small rows keep their detail. */
export interface SmallNet { scales: string; data: string }
/** What a mind must look like to fit a man: how many things he sees, the size of his layers, his options in order. */
export interface Shape { inputs: number; hidden: number; options: readonly string[] }
export interface StageFile {
  format: number;
  /** The matchup's id in the list of matchups. */
  matchup: string;
  /** What each man sees and can do, as trained. Keys are the matchup's own side names. */
  sides: Record<string, Shape>;
  /** How it was trained, to read, not to run: the seed, and in plain words what was practiced. */
  seed: number;
  practiced: string;
  stages: { reps: number; minds: Record<string, SmallNet> }[];
}

const text = (b: Uint8Array): string => { let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s); };
const bytes = (t: string): Uint8Array => { const s = atob(t), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
/** Each row of the network as [where it starts, how long it is]. */
function rowsOf(inputs: number, hidden: number, outputs: number): [number, number][] {
  const rows: [number, number][] = [];
  let at = 0;
  for (const [n, len] of [[hidden, inputs + 1], [hidden, hidden + 1], [outputs, hidden + 1]] as const) for (let i = 0; i < n; i++, at += len) rows.push([at, len]);
  return rows;
}

export function packSmall(n: Net): SmallNet {
  const rows = rowsOf(n.inputs, n.hidden, n.outputs), data = new Uint8Array(n.w.length), scales = new DataView(new ArrayBuffer(rows.length * 4));
  rows.forEach(([at, len], r) => {
    let top = 0;
    for (let i = at; i < at + len; i++) top = Math.max(top, Math.abs(n.w[i]!));
    scales.setFloat32(r * 4, top / 127, true);
    const scale = scales.getFloat32(r * 4, true);
    for (let i = at; i < at + len; i++) data[i] = (scale > 0 ? Math.max(-127, Math.min(127, Math.round(n.w[i]! / scale))) : 0) & 255;
  });
  return { scales: text(new Uint8Array(scales.buffer)), data: text(data) };
}

/** Null when the text isn't a whole mind of this shape. */
export function unpackSmall(p: SmallNet, { inputs, hidden, options }: Shape): Net | null {
  try {
    const outputs = options.length, rows = rowsOf(inputs, hidden, outputs), data = bytes(p.data), sb = bytes(p.scales), w = new Float32Array(netSize(inputs, hidden, outputs));
    if (data.length !== w.length || sb.length !== rows.length * 4) return null;
    const scales = new DataView(sb.buffer);
    for (let r = 0; r < rows.length; r++) {
      const [at, len] = rows[r]!, scale = scales.getFloat32(r * 4, true);
      if (!Number.isFinite(scale)) return null;
      for (let i = at; i < at + len; i++) { const q = data[i]!; w[i] = (q > 127 ? q - 256 : q) * scale; }
    }
    return { inputs, hidden, outputs, w };
  } catch { return null; }
}

/** The minds of a file, by stage and side, or null when it isn't whole or the drill has changed since (`want`: what each man sees and can do now). */
export function readStages(v: unknown, matchup: string, want: Record<string, Pick<Shape, 'inputs' | 'options'>>): { reps: number; nets: Record<string, Net> }[] | null {
  const f = v as StageFile | null;
  try {
    if (!f || f.format !== STAGE_FORMAT || f.matchup !== matchup) return null;
    const sides = Object.keys(want), out: { reps: number; nets: Record<string, Net> }[] = [];
    for (const s of sides) { const a = f.sides[s], b = want[s]!; if (!a || a.inputs !== b.inputs || a.options.join() !== b.options.join()) return null; }
    for (const st of f.stages) {
      const nets: Record<string, Net> = {};
      for (const s of sides) { const n = unpackSmall(st.minds[s]!, f.sides[s]!); if (!n) return null; nets[s] = n; }
      out.push({ reps: st.reps, nets });
    }
    return out.length ? out : null;
  } catch { return null; }
}

/** A file from trained minds (the trainer writes it). The stage at 0 reps is left out. */
export function writeStages(o: { matchup: string; seed: number; practiced: string; options: Record<string, readonly string[]>; stages: readonly { reps: number; nets: Record<string, Net> }[] }): StageFile {
  const kept = o.stages.filter((s) => s.reps > 0), first = kept[0];
  if (!first) throw new Error('No trained stage to write');
  const sides = Object.fromEntries(Object.entries(o.options).map(([s, options]) => [s, { inputs: first.nets[s]!.inputs, hidden: first.nets[s]!.hidden, options }]));
  return { format: STAGE_FORMAT, matchup: o.matchup, sides, seed: o.seed, practiced: o.practiced, stages: kept.map((s) => ({ reps: s.reps, minds: Object.fromEntries(Object.keys(sides).map((k) => [k, packSmall(s.nets[k]!)])) })) };
}

/** One practice rep of the long training: which goal (an index into the drill's goals; null: any situation), and each man's share. */
export interface Lesson { goal: number | null; shares: Record<string, number> }
/**
 * The order of the long training (J: the same few goals over and over, then any situation at all). Every goal comes round
 * with every pair of shares; after `goalsOnly` reps every other rep is any situation. The same order for every matchup.
 */
export function lessonAt(rep: number, goals: number, sides: readonly string[], goalsOnly = 5000): Lesson {
  const any = rep >= goalsOnly && rep % 2 === 1, k = rep >= goalsOnly ? rep >> 1 : rep, shares: Record<string, number> = {};
  let r = Math.floor(k / goals);
  for (const s of sides) { shares[s] = SHARES[r % SHARES.length]!; r = Math.floor(r / SHARES.length); }
  return { goal: any ? null : k % goals, shares };
}
