import { describe, expect, it } from 'vitest';
import { DEFAULT_COLUMN_CONFIG, emptyPress, writeColumn } from '../../../src/league/writer/column';
import type { Column } from '../../../src/league/writer/types';
import { BACKGROUND, PHRASES, QUIET, TAKE_PHRASES, THREAD_PHRASES } from '../../../src/league/writer/words';
import { pretend } from './pretend';
import { readBack } from './read_back';

const BANK = [...PHRASES, ...BACKGROUND, ...THREAD_PHRASES, ...TAKE_PHRASES, ...QUIET];

function write(seed: number, years: number): { p: ReturnType<typeof pretend>; columns: Column[]; used: Map<string, number[]> } {
  const p = pretend(seed, years), columns: Column[] = [], used = new Map<string, number[]>();
  let press = emptyPress();
  for (const w of p.weeks) {
    const r = writeColumn({ ...w, threads: p.threads, takes: [] }, press);
    for (const [id, n] of Object.entries(r.press.used)) if (n === r.press.n) used.set(id, [...(used.get(id) ?? []), n]);
    press = r.press;
    columns.push(r.column);
  }
  return { p, columns, used };
}
const books = [1, 2, 3, 4, 5, 6].map((seed) => write(seed, 12));

describe("the writer's words", () => {
  it('claims nothing the facts do not say: every sentence of 72 seasons, worked out again', () => {
    const wrong: string[] = [];
    for (const { p, columns } of books) for (const c of columns) for (const i of [c.headline, ...c.items]) wrong.push(...readBack(i, c.when, 't0', p.facts, p.names));
    expect([...new Set(wrong)].slice(0, 40)).toEqual([]);
  });

  it('uses no phrase twice in nearby weeks', () => {
    for (const { used } of books) for (const [id, ns] of used) ns.forEach((n, i) => { if (i) expect(n - ns[i - 1]!, id).toBeGreaterThan(DEFAULT_COLUMN_CONFIG.gap); });
  });

  it('has read every phrase in the bank at least once', () => {
    const seen = new Set(books.flatMap((b) => [...b.used.keys()]));
    expect(BANK.map((p) => p.id).filter((id) => !seen.has(id))).toEqual([]);
    expect(new Set(BANK.map((p) => p.id)).size).toBe(BANK.length);
  });

  it('is short: a headline, at most three items, about twenty seconds', () => {
    for (const { columns } of books) for (const c of columns) {
      expect(c.items.length).toBeLessThanOrEqual(DEFAULT_COLUMN_CONFIG.items);
      const words = [c.headline, ...c.items].map((i) => i.text).join(' ').split(/\s+/).length;
      expect(words, c.items.map((i) => i.text).join(' ')).toBeLessThanOrEqual(DEFAULT_COLUMN_CONFIG.words);
      expect(c.headline.text.split(/\s+/).length).toBeLessThanOrEqual(9);
    }
  });

  it('writes the same column from the same facts', () => {
    expect(write(3, 2).columns).toEqual(write(3, 2).columns);
  });
});
