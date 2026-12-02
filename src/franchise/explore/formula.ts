/**
 * Formula columns: a tiny arithmetic language over the table's numeric columns, parsed by hand (never eval), so a
 * player can rank the league by his own idea, e.g. `strength * weight / 100 + speed`.
 *
 *   expr    := compare
 *   compare := sum (( < | <= | > | >= | == | != ) sum)?        → 1 or 0
 *   sum     := product (( + | - ) product)*
 *   product := unary (( * | / | % ) unary)*
 *   unary   := - unary | atom
 *   atom    := number | name | name ( args ) | ( expr )
 *
 * Names are column ids or their short headers, any case (`speed`, `SPD`, `weight`, `fitRB`). Functions: min, max,
 * abs, sqrt, round, floor, ceil, clamp(x, lo, hi), if(cond, a, b), pct(column) (its percentile, 0–100).
 * A missing value anywhere (hidden, no stats, divide by zero) makes the result missing, so it sorts last.
 */
import { DEFAULT_EXPLORE_CONFIG, type FormulaLimits } from './config';
import { percentiles, type PctScope } from './indexes';
import type { ColumnDef, Table } from './table';

export type Node =
  | { t: 'num'; v: number }
  | { t: 'col'; id: string }
  | { t: 'neg'; a: Node }
  | { t: 'bin'; op: BinOp; a: Node; b: Node }
  | { t: 'call'; fn: FnName; args: Node[] }
  | { t: 'pct'; id: string };

export type BinOp = '+' | '-' | '*' | '/' | '%' | '<' | '<=' | '>' | '>=' | '==' | '!=';
const FNS = { min: [1, 16], max: [1, 16], abs: [1, 1], sqrt: [1, 1], round: [1, 1], floor: [1, 1], ceil: [1, 1], clamp: [3, 3], if: [3, 3] } as const;
type FnName = keyof typeof FNS;

export interface FormulaError { message: string; at: number }
export type ParseResult = { ok: true; node: Node; columns: string[] } | { ok: false; error: FormulaError };

interface Tok { k: 'num' | 'name' | 'op' | '(' | ')' | ',' | 'end'; v: string; at: number }

const OPS = ['<=', '>=', '==', '!=', '<', '>', '+', '-', '*', '/', '%'];

function lex(src: string): Tok[] | FormulaError {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (c === ' ' || c === '\t' || c === '\n') { i++; continue; }
    if ((c >= '0' && c <= '9') || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const m = /^(?:\d+\.?\d*|\.\d+)/.exec(src.slice(i))!;
      out.push({ k: 'num', v: m[0], at: i }); i += m[0].length; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      out.push({ k: 'name', v: m[0], at: i }); i += m[0].length; continue;
    }
    if (c === '(' || c === ')' || c === ',') { out.push({ k: c, v: c, at: i }); i++; continue; }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) { out.push({ k: 'op', v: op, at: i }); i += op.length; continue; }
    return { message: `"${c}" isn't part of a formula`, at: i };
  }
  out.push({ k: 'end', v: '', at: src.length });
  return out;
}

/** Column lookup for formulas: ids and short headers, case-insensitive. */
export function nameTable(columns: readonly ColumnDef[]): Map<string, ColumnDef> {
  const m = new Map<string, ColumnDef>();
  for (const c of columns) if (c.kind === 'num') m.set(c.id.toLowerCase(), c);
  for (const c of columns) {
    const s = c.short.toLowerCase();
    if (c.kind === 'num' && c.group !== 'fit' && /^[a-z_][a-z0-9_]*$/.test(s) && !m.has(s)) m.set(s, c);
  }
  return m;
}

const TEXT_HINT = (c: ColumnDef): string => `${c.label} is text; formulas use numbers`;

/** Parse a formula against the table's columns. */
export function parseFormula(src: string, columns: readonly ColumnDef[], lim: FormulaLimits = DEFAULT_EXPLORE_CONFIG.formula): ParseResult {
  if (src.length > lim.maxLength) return { ok: false, error: { message: `Keep it under ${lim.maxLength} characters`, at: lim.maxLength } };
  const toks = lex(src);
  if (!Array.isArray(toks)) return { ok: false, error: toks };
  const names = nameTable(columns), text = new Map(columns.filter((c) => c.kind === 'text').map((c) => [c.id.toLowerCase(), c]));
  const used = new Set<string>();
  let p = 0, nodes = 0;
  class Fail extends Error { constructor(readonly e: FormulaError) { super(e.message); } }
  const fail = (message: string, at = toks[p]!.at): never => { throw new Fail({ message, at }); };
  const peek = (): Tok => toks[p]!;
  const node = <N extends Node>(n: N): N => { if (++nodes > lim.maxNodes) fail(`Too long: at most ${lim.maxNodes} parts`); return n; };
  const column = (tk: Tok): ColumnDef => {
    const c = names.get(tk.v.toLowerCase());
    if (c) { used.add(c.id); return c; }
    const tc = text.get(tk.v.toLowerCase());
    return fail(tc ? TEXT_HINT(tc) : `No column called "${tk.v}"`, tk.at);
  };

  const expr = (depth: number): Node => {
    if (depth > lim.maxDepth) fail(`Nested too deep (at most ${lim.maxDepth})`);
    const a = sum(depth);
    const t = peek();
    if (t.k === 'op' && ['<', '<=', '>', '>=', '==', '!='].includes(t.v)) { p++; return node({ t: 'bin', op: t.v as BinOp, a, b: sum(depth) }); }
    return a;
  };
  const sum = (depth: number): Node => {
    let a = product(depth);
    for (let t = peek(); t.k === 'op' && (t.v === '+' || t.v === '-'); t = peek()) { p++; a = node({ t: 'bin', op: t.v, a, b: product(depth) }); }
    return a;
  };
  const product = (depth: number): Node => {
    let a = unary(depth);
    for (let t = peek(); t.k === 'op' && (t.v === '*' || t.v === '/' || t.v === '%'); t = peek()) { p++; a = node({ t: 'bin', op: t.v as BinOp, a, b: unary(depth) }); }
    return a;
  };
  const unary = (depth: number): Node => {
    const t = peek();
    if (t.k === 'op' && t.v === '-') { p++; if (depth > lim.maxDepth) fail('Nested too deep'); return node({ t: 'neg', a: unary(depth + 1) }); }
    if (t.k === 'op' && t.v === '+') { p++; return unary(depth + 1); }
    return atom(depth);
  };
  const atom = (depth: number): Node => {
    const t = peek();
    if (t.k === 'num') { p++; return node({ t: 'num', v: Number(t.v) }); }
    if (t.k === '(') {
      p++;
      const e = expr(depth + 1);
      if (peek().k !== ')') fail('Missing ")"');
      p++;
      return e;
    }
    if (t.k === 'name') {
      p++;
      if (peek().k !== '(') return node({ t: 'col', id: column(t).id });
      const fn = t.v.toLowerCase();
      p++;
      if (fn === 'pct') {
        const a = peek();
        if (a.k !== 'name') fail('pct() takes a column name, e.g. pct(speed)');
        p++;
        const c = column(a);
        if (peek().k !== ')') fail('pct() takes one column');
        p++;
        return node({ t: 'pct', id: c.id });
      }
      if (!(fn in FNS)) fail(`No function called "${t.v}"`, t.at);
      const args: Node[] = [];
      if (peek().k !== ')') {
        args.push(expr(depth + 1));
        while (peek().k === ',') { p++; args.push(expr(depth + 1)); }
      }
      if (peek().k !== ')') fail('Missing ")"');
      p++;
      const [lo, hi] = FNS[fn as FnName];
      if (args.length < lo || args.length > hi) fail(`${fn}() takes ${lo === hi ? lo : `${lo} or more`} value${hi === 1 ? '' : 's'}`, t.at);
      return node({ t: 'call', fn: fn as FnName, args });
    }
    if (t.k === 'end') return fail(p === 0 ? 'Empty formula' : 'The formula ends too soon');
    return fail(`Didn't expect "${t.v}" here`);
  };

  try {
    const n = expr(0);
    if (peek().k !== 'end') fail(`Didn't expect "${peek().v}" here`);
    return { ok: true, node: n, columns: [...used] };
  } catch (e) {
    if (e instanceof Fail) return { ok: false, error: e.e };
    throw e;
  }
}

const num = (v: number): number => (Number.isFinite(v) ? v : NaN);

/** Compile a parsed formula to a row → value function over the table. */
export function compile(t: Table, n: Node, scope: PctScope = 'league'): (row: number) => number {
  switch (n.t) {
    case 'num': return () => n.v;
    case 'col': { const a = t.num.get(n.id); if (!a) return () => NaN; return (r) => a[r]!; }
    case 'pct': { const a = percentiles(t, n.id, scope); return (r) => a[r]!; }
    case 'neg': { const f = compile(t, n.a, scope); return (r) => -f(r); }
    case 'bin': {
      const f = compile(t, n.a, scope), g = compile(t, n.b, scope);
      switch (n.op) {
        case '+': return (r) => f(r) + g(r);
        case '-': return (r) => f(r) - g(r);
        case '*': return (r) => f(r) * g(r);
        case '/': return (r) => num(f(r) / g(r));
        case '%': return (r) => num(f(r) % g(r));
        case '<': return (r) => cmp(f(r), g(r), (x, y) => x < y);
        case '<=': return (r) => cmp(f(r), g(r), (x, y) => x <= y);
        case '>': return (r) => cmp(f(r), g(r), (x, y) => x > y);
        case '>=': return (r) => cmp(f(r), g(r), (x, y) => x >= y);
        case '==': return (r) => cmp(f(r), g(r), (x, y) => x === y);
        case '!=': return (r) => cmp(f(r), g(r), (x, y) => x !== y);
      }
      break;
    }
    case 'call': {
      const fs = n.args.map((a) => compile(t, a, scope));
      const [f0, f1, f2] = fs as [(r: number) => number, ((r: number) => number)?, ((r: number) => number)?];
      switch (n.fn) {
        case 'min': return (r) => fs.reduce((m, f) => Math.min(m, f(r)), Infinity);
        case 'max': return (r) => fs.reduce((m, f) => Math.max(m, f(r)), -Infinity);
        case 'abs': return (r) => Math.abs(f0(r));
        case 'sqrt': return (r) => num(Math.sqrt(f0(r)));
        case 'round': return (r) => Math.round(f0(r));
        case 'floor': return (r) => Math.floor(f0(r));
        case 'ceil': return (r) => Math.ceil(f0(r));
        case 'clamp': return (r) => Math.min(f2!(r), Math.max(f1!(r), f0(r)));
        case 'if': return (r) => { const c = f0(r); return Number.isNaN(c) ? NaN : c !== 0 ? f1!(r) : f2!(r); };
      }
    }
  }
  return () => NaN;
}

const cmp = (x: number, y: number, f: (x: number, y: number) => boolean): number => (Number.isNaN(x) || Number.isNaN(y) ? NaN : f(x, y) ? 1 : 0);

/** Every row's value of a formula, or the first error. */
export function evaluateFormula(t: Table, src: string, scope: PctScope = 'league'): { ok: true; values: Float64Array; columns: string[] } | { ok: false; error: FormulaError } {
  const p = parseFormula(src, t.columns, t.cfg.formula);
  if (!p.ok) return p;
  const f = compile(t, p.node, scope), out = new Float64Array(t.n);
  for (let i = 0; i < t.n; i++) out[i] = f(i);
  return { ok: true, values: out, columns: p.columns };
}
