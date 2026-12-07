// The ladder moved up one name (J, 2026-12-06): a choice saved under the old names keeps its strength.
import { describe, expect, it } from 'vitest';
import { DIFFICULTY_STORE, loadDifficulty, saveDifficulty } from '../../src/client/difficulty';

class MemoryStore {
  m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
}

describe('difficulty storage', () => {
  it('nothing stored: Pro on both', () => {
    expect(loadDifficulty(new MemoryStore())).toEqual({ run: 'pro', pass: 'pro' });
  });

  it('an old choice is read as the same strength under its new name, saved under the new key, the old one removed', () => {
    const s = new MemoryStore();
    s.setItem(DIFFICULTY_STORE.legacyKey, JSON.stringify({ run: 'rookie', pass: 'pro' }));
    expect(loadDifficulty(s)).toEqual({ run: 'pro', pass: 'allPro' });
    expect(JSON.parse(s.getItem(DIFFICULTY_STORE.key)!)).toEqual({ run: 'pro', pass: 'allPro' });
    expect(s.getItem(DIFFICULTY_STORE.legacyKey)).toBeNull();
    // Read again: not moved up twice.
    expect(loadDifficulty(s)).toEqual({ run: 'pro', pass: 'allPro' });
  });

  it('a choice under the new names wins over an old one', () => {
    const s = new MemoryStore();
    s.setItem(DIFFICULTY_STORE.legacyKey, JSON.stringify({ run: 'legend', pass: 'legend' }));
    saveDifficulty(s, { run: 'rookie', pass: 'hallOfFame' });
    expect(loadDifficulty(s)).toEqual({ run: 'rookie', pass: 'hallOfFame' });
  });
});
