/** The office TV (src/client/office_tv.ts): when it hangs, what it plays and in what order. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { OFFICE_TV, tvNext, tvOn, tvPlaylist } from '../../src/client/office_tv';
import { FIELD_LOOK } from '../../src/game/field_look';
import type { ReelEntry } from '../../src/league/store/reels';

const entry = (label: string): ReelEntry => ({ label } as unknown as ReelEntry);
const reel = (...labels: string[]) => ({ entries: labels.map(entry) });

describe('the office TV', () => {
  it('hangs at five reels, counted over every shelf, and not before (J: "once you add 5 reels")', () => {
    expect(OFFICE_TV.minReels).toBe(5);
    expect(tvOn([reel('a'), reel('b'), reel('c'), reel('d')])).toBe(false);
    expect(tvOn([reel('a'), reel('b'), reel('c'), reel('d'), reel('e')])).toBe(true);
    // five reels count even when some are empty: the TV just has fewer snaps to show
    expect(tvOn([reel(), reel(), reel(), reel(), reel('e')])).toBe(true);
  });

  it('plays every reel\'s snaps in order, reel after reel, then starts over', () => {
    const list = tvPlaylist([reel('a1', 'a2'), reel(), reel('c1')]);
    expect(list.map((e) => e.label)).toEqual(['a1', 'a2', 'c1']);
    const seen: number[] = [];
    let i = -1;
    for (let k = 0; k < 7; k++) { i = tvNext(i, list.length); seen.push(i); }
    expect(seen).toEqual([0, 1, 2, 0, 1, 2, 0]);
    expect(tvNext(-1, 0)).toBe(-1);
  });

  it('the field\'s code loads only when the TV plays: the title screen does not import it up front', () => {
    const src = readFileSync('src/client/office_tv.ts', 'utf8');
    const top = src.slice(0, src.indexOf('export const OFFICE_TV'));
    expect(top).not.toMatch(/replay3d|replay_reel|film\/shelves/);
    expect(src).toMatch(/import\('\.\/game\/replay3d'\)/);
    // text and markup: nothing a player typed goes in as HTML, no inline styles
    expect(src).not.toMatch(/innerHTML|\.style\./);
  });

  it('shows a broadcast: the green-grass look whatever the player plays in, asked of the replay and not stored', () => {
    expect(OFFICE_TV.look).toBe('broadcast');
    expect(FIELD_LOOK.looks.some((l) => l.id === OFFICE_TV.look)).toBe(true);
    const tv = readFileSync('src/client/office_tv.ts', 'utf8'), replay = readFileSync('src/client/game/replay3d.ts', 'utf8');
    expect(tv).toContain('look: OFFICE_TV.look');
    expect(tv).not.toContain('saveFieldLook');
    // the replay takes the embed's look ahead of the stored one, and only for an embed
    expect(replay).toContain('o.embed?.look ? parseFieldLook(o.embed.look) : loadFieldLook(readStore())');
  });
});
