import { describe, expect, it } from 'vitest';
import { DEFAULT_DIFFICULTY } from '../../src/game/difficulty';
import { DEFAULT_RUN_REALISM_SETTINGS } from '../../src/game/run_realism';
import { sharedLevel, sharedLevelWords } from '../../src/game/shared_level';

const SOURCES = import.meta.glob<string>('../../src/**/*.ts', { query: '?raw', import: 'default', eager: true });
const src = (p: string): string => SOURCES[`../../${p}`] ?? '';

describe('shared scores play at one level', () => {
  it('is the new player defaults and the standard run realism', () => {
    expect(sharedLevel.difficulty).toEqual(DEFAULT_DIFFICULTY.defaults);
    expect(sharedLevel.realism).toEqual(DEFAULT_RUN_REALISM_SETTINGS);
    expect(sharedLevelWords('the Daily Drive')).toMatch(/^Everyone plays the Daily Drive at the same level: running Pro, passing Pro/);
  });

  it('the Daily Drive and gauntlet snaps ask for it, and the screen then reads nothing stored', () => {
    expect(src('src/client/daily.ts')).toContain("sharedScore: 'the Daily Drive'");
    expect(src('src/client/gauntlet/screen.ts')).toContain('sharedScore:');
    const screen = src('src/client/game/screen.ts');
    expect(screen).toContain('let difficulty = shared ? sharedLevel.difficulty : loadDifficulty(diffStore);');
    expect(screen).toContain('let realism = shared ? sharedLevel.realism : loadRunRealism(diffStore);');
    expect(screen).toContain('auto: false');
  });
});

describe('the shared level stays on the screen', () => {
  it('only the game screen imports it', () => {
    const importers = Object.keys(SOURCES).filter((f) => /from '[^']*shared_level'/.test(SOURCES[f]!)).map((f) => f.replace('../../', ''));
    expect(importers).toEqual(['src/client/game/screen.ts']);
  });
});
