// Moving a league between Safari and the Home Screen app (J, 2026-12-11): one file out, the same save back in;
// a bad file is refused with a reason and changes nothing (src/client/save_move.ts).
import { describe, expect, it } from 'vitest';
import { checksumOf, DEFAULT_SAVE_CONFIG, FRANCHISE_VERSION, generateFranchise, writeSave, type FranchiseState } from '../../src/franchise';
import { exportSlot, listSlots, loadFranchise, saveFranchise, type SaveBackend } from '../../src/client/franchise/store';
import { fileTooBig, importLeague, leagueFile, leagueFileName, planImport, readLeagueFile, SAVE_MOVE, writeFailed } from '../../src/client/save_move';

const F = generateFranchise(21, { userTeamId: null });
// A league with the extras a played franchise carries: designs, the sandbox, a plays lineage (a rewound file's parent).
const mine: FranchiseState = {
  ...F, userTeamId: F.league.teams[3]!.id,
  extra: { ...F.extra, designs: { v: 1, plays: [] }, sandbox: {}, plays: { world: 'w_child', parent: { world: 'w_root', through: 2030 } } },
};
const AT = '2026-12-02T12:00:00.000Z', NOW = '2026-12-11T09:00:00.000Z';

/** A memory backend whose every key can be compared before and after. */
function tracked(failOn?: (key: string) => boolean): SaveBackend & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return {
    kind: 'memory', m, get: async (k) => m.get(k) ?? null,
    set: async (k, v) => { if (failOn?.(k)) throw new Error('disk said no'); m.set(k, v); },
    remove: async (k) => { m.delete(k); },
  };
}
/** A slot's key in the store (src/client/franchise/store.ts SAVE_KEYS). */
const key = (slot: string, part: string): string => `fg.franchise.v1.${slot}.${part}`;
const other: FranchiseState = { ...F, userTeamId: F.league.teams[7]!.id };

describe('moving a league', () => {
  it('export → import round trip: the other device holds the very same save', async () => {
    const safari = tracked(), home = tracked();
    const slot = await saveFranchise(safari, null, mine, 'Cartavious run', AT);
    const entry = (await listSlots(safari))[0]!;
    const f = await leagueFile(safari, entry);
    expect(f).not.toBeNull();
    expect(f!.name).toBe(`cartavious-run-${mine.clock.year}-preseason.league.json`);
    expect(f!.text).toBe(await exportSlot(safari, slot));

    const r = readLeagueFile(f!.text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(planImport(await listSlots(home), r.meta)).toEqual({ kind: 'new' });
    const to = await importLeague(home, r, null, NOW);
    expect(await exportSlot(home, to)).toBe(f!.text);
    const back = await loadFranchise(home, to);
    expect(back.ok && back.state).toEqual(mine);
    expect((await listSlots(home))[0]!.meta).toEqual(entry.meta);
  });

  it('refuses a cut-off, edited, foreign or empty file with a plain reason, and writes nothing', async () => {
    const home = tracked();
    await saveFranchise(home, null, mine, 'Already here', AT);
    const before = new Map(home.m);
    const good = writeSave(mine, 'From Safari', AT);
    const bad = [
      good.slice(0, good.length - 40),
      good.replace('"nextPlayerNo":', '"nextPlayerNo":1'),
      JSON.stringify({ kind: 'plays-season', world: 'w', season: 2030 }),
      'not json at all',
      '',
    ];
    for (const text of bad) {
      const r = readLeagueFile(text);
      expect(r.ok).toBe(false);
      if (r.ok) continue;
      expect(r.error).toMatch(/^That file can’t be opened as a league\. .+ Nothing was changed\.$/);
    }
    expect(home.m).toEqual(before);
  });

  it('never replaces a league without asking; keep both only when a slot is free; full is refused', async () => {
    const home = tracked();
    await saveFranchise(home, null, mine, 'Cartavious run', AT);
    const r = readLeagueFile(writeSave(mine, 'Cartavious run', NOW));
    if (!r.ok) throw new Error(r.error);
    const list = await listSlots(home);
    expect(planImport(list, r.meta)).toEqual({ kind: 'ask', match: list[0], keepBoth: true });
    expect(planImport(list, { ...r.meta, name: 'Another' })).toEqual({ kind: 'new' });
    const full = Array.from({ length: DEFAULT_SAVE_CONFIG.maxSlots }, (_, i) => ({ ...list[0]!, slot: `s${i + 1}` }));
    expect(planImport(full, r.meta)).toMatchObject({ kind: 'ask', keepBoth: false });
    expect(planImport(full, { ...r.meta, name: 'Another' })).toEqual({ kind: 'full' });
    // The player said Replace: the slot now holds the file, its old save kept as the slot's backup.
    const slot = list[0]!.slot;
    expect(await importLeague(home, r, slot, NOW)).toBe(slot);
    expect((await listSlots(home)).length).toBe(1);
    expect((await listSlots(home))[0]!.meta.savedAt).toBe(NOW);
  });

  it('file names are safe and never empty; a file too big is refused unread', () => {
    expect(leagueFileName({ name: '“Bears” / 2nd try!', year: 2031, phase: 'regular_season' })).toBe('bears-2nd-try-2031-regular-season.league.json');
    expect(leagueFileName({ name: '!!!', year: 2031, phase: 'draft' })).toBe('league-2031-draft.league.json');
    expect(fileTooBig(1024)).toBe(false);
    expect(fileTooBig(DEFAULT_SAVE_CONFIG.maxImportChars * 4 + 1)).toBe(true);
  });
});

describe('moving a league: what an import writes, and what it refuses', () => {
  it('Replace: the slot holds the file, its old save goes to the backup, other slots are byte-identical', async () => {
    const home = tracked();
    const a = await saveFranchise(home, null, mine, 'Cartavious run', AT);
    const b = await saveFranchise(home, null, other, 'Other league', AT);
    const oldA = home.m.get(key(a, 'save'))!;
    const otherKeys = [...home.m].filter(([k]) => k.includes(`.${b}.`));
    const r = readLeagueFile(writeSave({ ...mine, nextPlayerNo: mine.nextPlayerNo + 5 }, 'Cartavious run', NOW));
    if (!r.ok) throw new Error(r.error);
    const plan = planImport(await listSlots(home), r.meta);
    expect(plan.kind === 'ask' && plan.match.slot).toBe(a);
    await importLeague(home, r, a, NOW);
    expect(home.m.get(key(a, 'backup'))).toBe(oldA);
    expect(home.m.get(key(a, 'save'))).not.toBe(oldA);
    const back = await loadFranchise(home, a);
    expect(back.ok && back.state.nextPlayerNo).toBe(mine.nextPlayerNo + 5);
    for (const [k, v] of otherKeys) expect(home.m.get(k)).toBe(v);
  });

  it('Keep both: a new slot; the original save and backup untouched', async () => {
    const home = tracked();
    const a = await saveFranchise(home, null, mine, 'Cartavious run', AT);
    await saveFranchise(home, a, mine, 'Cartavious run', NOW); // now it has a backup too
    const before = [...home.m].filter(([k]) => k.includes(`.${a}.`));
    const r = readLeagueFile(writeSave(mine, 'Cartavious run', NOW));
    if (!r.ok) throw new Error(r.error);
    const to = await importLeague(home, r, null, NOW);
    expect(to).not.toBe(a);
    expect((await listSlots(home)).map((e) => e.slot).sort()).toEqual([a, to].sort());
    for (const [k, v] of before) expect(home.m.get(k)).toBe(v);
  });

  it('refuses a file whose checksum is right but whose franchise is invalid', () => {
    const data = JSON.stringify({ ...mine, rosters: 'nope' });
    const meta = { name: 'x', savedAt: AT, teamId: null, teamName: '', year: 2030, phase: 'preseason', week: 0, players: 0, version: FRANCHISE_VERSION, checksum: checksumOf(data) };
    const r = readLeagueFile(`{"kind":"franchise-save","format":1,"meta":${JSON.stringify(meta)},"data":${data}}`);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/problem.*Nothing was changed\.$/);
  });

  it('refuses a save from a newer game (newer file format or newer franchise version)', () => {
    const t = writeSave(mine, 'x', AT);
    const newerFormat = readLeagueFile(t.replace('"format":1', '"format":99'));
    expect(!newerFormat.ok && newerFormat.error).toMatch(/newer version/);
    const newerData = readLeagueFile(JSON.stringify({ ...mine, version: FRANCHISE_VERSION + 1 }));
    expect(!newerData.ok && newerData.error).toMatch(/newer version/);
  });

  it('reads a bare franchise (no save wrapper) and says so', () => {
    const r = readLeagueFile(JSON.stringify(mine));
    expect(r.ok).toBe(true);
    expect(r.ok && r.state).toEqual(mine);
    expect(r.ok && r.notes.join(' ')).toMatch(/without a save wrapper/);
  });

  it('a non-Latin name keeps its letters in the file name', () => {
    expect(leagueFileName({ name: '東京 ベアーズ', year: 2031, phase: 'preseason' })).toBe('東京-ベアーズ-2031-preseason.league.json');
    expect(leagueFileName({ name: 'Ωmega 🏈 Fútbol', year: 2031, phase: 'draft' })).toBe('ωmega-fútbol-2031-draft.league.json');
    expect(leagueFileName({ name: '😀'.repeat(40), year: 2031, phase: 'draft' })).toBe('league-2031-draft.league.json');
  });

  it('a write that fails partway leaves the saves already here intact and is reported, never as "nothing changed"', async () => {
    let fail = false;
    const home = tracked((k) => fail && k.endsWith('.save'));
    const a = await saveFranchise(home, null, other, 'Other league', AT);
    const before = new Map(home.m);
    const r = readLeagueFile(writeSave(mine, 'Cartavious run', NOW));
    if (!r.ok) throw new Error(r.error);
    fail = true;
    const err = await importLeague(home, r, null, NOW).then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(home.m.get(key(a, 'save'))).toBe(before.get(key(a, 'save')));
    expect(await listSlots(home)).toEqual(await listSlots({ ...home, get: async (k) => before.get(k) ?? null }));
    const said = writeFailed(err);
    expect(said).toContain('disk said no');
    expect(said).not.toContain(SAVE_MOVE.copy.nothingChanged);
    expect(SAVE_MOVE.copy.full).toContain(SAVE_MOVE.copy.nothingChanged);
  });
});
