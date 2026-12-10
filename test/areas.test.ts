import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs tooling script without types
import { areaOf, crossLinks, newLinks, notesProblems } from '../scripts/check_areas.mjs';

const cfg = {
  notes_dir: 'docs/areas',
  unchanged_marker: 'Area notes: unchanged',
  areas: { engine: ['engine/'], league: ['src/league/'], game_screen: ['src/client/game/'], client_shell: ['src/client/'] },
};

describe('check_areas', () => {
  it('longest prefix wins, tests follow their code', () => {
    expect(areaOf('src/client/game/hud.ts', cfg)).toBe('game_screen');
    expect(areaOf('src/client/menu.ts', cfg)).toBe('client_shell');
    expect(areaOf('engine/src/sim/state.ts', cfg)).toBe('engine');
    expect(areaOf('test/client/game/hud.test.ts', cfg)).toBe('game_screen');
    expect(areaOf('README.md', cfg)).toBe(null);
    expect(areaOf('src/league', cfg)).toBe('league'); // a folder import's target
  });

  it('code changes need the area notes, unless the PR says why not', () => {
    const files = ['engine/src/sim/state.ts', 'src/client/menu.ts', 'docs/areas/client_shell.md'];
    expect(notesProblems(files, '', cfg)).toEqual(['engine']);
    expect(notesProblems(files, 'Area notes: unchanged (a rename only)', cfg)).toEqual([]);
    expect(notesProblems(['engine/README.md'], '', cfg)).toEqual([]);
  });

  it('a bare parent-folder import and code after "a//b" in a string still count', () => {
    // src/client/game/deep.ts imports '..' (src/client) and, after a string holding '//', '../menu'
    expect(crossLinks('test/fixtures/areas', cfg)).toContain('game_screen -> client_shell');
  });

  it('finds links between areas and flags new ones', () => {
    const root = 'test/fixtures/areas'; // engine/index.ts <- src/client/game/hud.ts <- src/client/menu.ts
    const links = crossLinks(root, cfg);
    // engine/sim/sub.ts imports the folder '../../src/league' (counted) and mentions '../../src/client/menu' only in a comment (not counted)
    expect(links).toEqual(['client_shell -> game_screen', 'engine -> league', 'game_screen -> client_shell', 'game_screen -> engine']);
    expect(newLinks(links, ['game_screen -> engine', 'client_shell -> game_screen', 'game_screen -> client_shell'])).toEqual(['engine -> league']);
  });
});
