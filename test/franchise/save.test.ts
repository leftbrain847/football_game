import { describe, expect, it } from 'vitest';
import { checksumOf, DEFAULT_SAVE_CONFIG, FRANCHISE_VERSION, generateFranchise, readSave, writeSave, type FranchiseState } from '../../src/franchise';
import {
  deleteSlot, exportSlot, freeSlot, listSlots, loadFranchise, localBackend, memoryBackend, saveFranchise, SAVE_KEYS, slotName, type SaveBackend,
} from '../../src/client/franchise/store';
import { newSeason, type LeagueSeason } from '../../src/league/season';
import { CHECKPOINT_KEY } from '../../src/league/store/rewind';

const F = generateFranchise(21, { userTeamId: null });
const mine: FranchiseState = { ...F, userTeamId: F.league.teams[3]!.id };
const AT = '2026-12-02T12:00:00.000Z';

describe('save text', () => {
  it('round-trips exactly, with a list entry', () => {
    const t = writeSave(mine, 'My run', AT), r = readSave(t);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state).toEqual(mine);
    expect(r.meta).toMatchObject({ name: 'My run', savedAt: AT, teamId: mine.userTeamId, year: mine.clock.year, phase: 'preseason', players: Object.keys(mine.players).length, version: FRANCHISE_VERSION });
    expect(r.notes).toEqual([]);
  });

  it('names an unnamed save after the team, and caps the length', () => {
    const r = readSave(writeSave(mine, '  ', AT));
    expect(r.ok && r.meta.name).toBe(r.ok ? r.meta.teamName : '');
    const long = readSave(writeSave(mine, 'x'.repeat(200), AT));
    expect(long.ok && long.meta.name.length).toBe(DEFAULT_SAVE_CONFIG.maxNameChars);
  });

  it('refuses cut-off, edited, foreign and newer saves with a reason', () => {
    const t = writeSave(mine, 'a', AT);
    const cut = readSave(t.slice(0, t.length - 50));
    expect(cut.ok).toBe(false);
    const edited = readSave(t.replace(/"speed":\d+/, '"speed":7'));
    expect(edited).toEqual({ ok: false, error: expect.stringContaining('checksum') });
    expect(readSave('').ok).toBe(false);
    expect(readSave('{"kind":"team"}').ok).toBe(false);
    expect(readSave(t.replace('"format":1', '"format":99')).ok).toBe(false);
    const newer = JSON.stringify({ ...mine, version: FRANCHISE_VERSION + 1 });
    expect(readSave(newer)).toEqual({ ok: false, error: expect.stringContaining('newer') });
    expect(readSave('x'.repeat(DEFAULT_SAVE_CONFIG.maxImportChars + 1)).ok).toBe(false);
  });

  it('refuses a save whose checksum matches but whose franchise is invalid', () => {
    const bad = JSON.parse(JSON.stringify(mine)) as FranchiseState;
    const id = Object.keys(bad.players)[0]!;
    bad.players[id]!.ratings.speed = 400;
    const r = readSave(writeSave(bad, 'b', AT));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('ratings.speed');
  });

  it('accepts a bare franchise and migrates an old one', () => {
    const { version: _v, ...old } = mine;
    const r = readSave(JSON.stringify(old));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.state.version).toBe(FRANCHISE_VERSION); expect(r.notes.length).toBe(2); }
  });

  it('checksum is stable and sensitive', () => {
    expect(checksumOf('abc')).toBe(checksumOf('abc'));
    expect(checksumOf('abc')).not.toBe(checksumOf('abd'));
    expect(checksumOf('')).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('save slots', () => {
  it('save, list, load, export and delete', async () => {
    const b = memoryBackend();
    expect(await listSlots(b)).toEqual([]);
    const s1 = await saveFranchise(b, null, mine, 'One', AT);
    const s2 = await saveFranchise(b, null, F, 'Two', AT);
    expect([s1, s2]).toEqual(['s1', 's2']);
    expect((await listSlots(b)).map((e) => e.meta.name)).toEqual(['Two', 'One']);
    // Part of a season played: the list has the week that is next (the file's own clock still says preseason).
    expect((await listSlots(b)).map((e) => e.next)).toEqual([undefined, undefined]);
    const season = newSeason(mine), later = memoryBackend();
    const at = async (s: Partial<LeagueSeason>) => {
      const cp = { kind: 'year-checkpoint', v: 1, year: mine.clock.year, week: s.week, season: { ...season, ...s } };
      await saveFranchise(later, 's1', { ...mine, extra: { ...mine.extra, [CHECKPOINT_KEY]: cp } }, 'Going', AT);
      const e = (await listSlots(later))[0]!;
      expect(e.meta.phase).toBe('preseason');
      return e.next;
    };
    const last = season.schedule.weeks;
    expect([await at({ week: 6 }), await at({ week: last }), await at({ week: last, champion: mine.userTeamId })]).toEqual(['week 7 next', 'playoffs', 'season over']);
    const r = await loadFranchise(b, s1);
    expect(r.ok && r.state).toEqual(mine);
    expect(readSave((await exportSlot(b, s1))!).ok).toBe(true);
    expect((await deleteSlot(b, s1)).map((e) => e.slot)).toEqual(['s2']);
    expect((await loadFranchise(b, s1)).ok).toBe(false);
  });

  it('a slot keeps its own name when saved again (a rewound file is not renamed to its team)', async () => {
    const b = memoryBackend();
    const orig = await saveFranchise(b, null, mine, 'Harbor', AT);
    const branch = await saveFranchise(b, null, mine, 'Harbor from 2028 wk 4', AT);
    // The hub saves under the team's name after a sim: the slot keeps the name it was made with.
    await saveFranchise(b, branch, { ...mine, clock: { ...mine.clock, week: 3 } }, 'Harbor', AT);
    const names = Object.fromEntries((await listSlots(b)).map((e) => [e.slot, e.meta.name]));
    expect(names).toEqual({ [orig]: 'Harbor', [branch]: 'Harbor from 2028 wk 4' });
    const r = await loadFranchise(b, branch);
    expect(r.ok && r.meta.name).toBe('Harbor from 2028 wk 4');
    expect(slotName([], 's9', 'New')).toBe('New');
  });

  it('overwriting a slot keeps the old save as a backup that loads if the new one is damaged', async () => {
    const b = memoryBackend();
    const slot = await saveFranchise(b, null, F, 'Run', AT);
    const later: FranchiseState = { ...F, clock: { ...F.clock, week: 2 } };
    await saveFranchise(b, slot, later, 'Run', AT);
    expect((await listSlots(b))).toHaveLength(1);
    const good = await loadFranchise(b, slot);
    expect(good.ok && good.state.clock.week).toBe(2);
    await b.set(`${SAVE_KEYS.prefix}${slot}.save`, '{"kind":"franchise-save", "trunc');
    const r = await loadFranchise(b, slot);
    expect(r.ok && r.state.clock.week).toBe(1);
    expect(r.ok && r.notes[0]).toContain('damaged');
  });

  it('a failed write leaves the old save in place and says why', async () => {
    const inner = memoryBackend();
    const slot = await saveFranchise(inner, null, F, 'Run', AT);
    const full: SaveBackend = { ...inner, set: async (k, v) => { if (k.endsWith('.next')) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; } await inner.set(k, v); } };
    await expect(saveFranchise(full, slot, { ...F, clock: { ...F.clock, week: 5 } }, 'Run', AT)).rejects.toThrow(/out of room/);
    const r = await loadFranchise(inner, slot);
    expect(r.ok && r.state.clock.week).toBe(1);
  });

  it('a damaged slot list reads as empty; slots run out at the configured count', async () => {
    const b = memoryBackend();
    await b.set(SAVE_KEYS.index, 'not json');
    expect(await listSlots(b)).toEqual([]);
    const list = Array.from({ length: DEFAULT_SAVE_CONFIG.maxSlots }, (_, i) => ({ slot: `s${i + 1}`, meta: {} as never }));
    expect(freeSlot(list)).toBeNull();
    expect(freeSlot(list.slice(1))).toBe('s1');
  });

  it('works over localStorage too', async () => {
    const m = new Map<string, string>();
    const b = localBackend({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); } });
    const slot = await saveFranchise(b, null, mine, 'L', AT);
    expect((await loadFranchise(b, slot)).ok).toBe(true);
    expect([...m.keys()].every((k) => k.startsWith(SAVE_KEYS.prefix))).toBe(true);
  });
});
