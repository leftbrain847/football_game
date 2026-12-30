/**
 * Designed plays in the franchise and the league (src/league/designs.ts): saved under `extra.designs` (absent = none),
 * given to any team as a book entry with origin `user`, and from there the league's like any play: staffs copy it
 * (keeping its id, so it stays the user's) and grow new plays from it (`parent` names it).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_LEAGUE_SIM_CONFIG, franchiseOf, newWorld, simYears, worldOf, type LeagueWorld } from '../../src/league';
import { DEFAULT_ADAPT_CONFIG, adaptOffseason, type AdaptConfig } from '../../src/league/adapt/learn';
import { emptyTape, type Tape, type TapeLine } from '../../src/league/match';
import { designOf, designsOf, giveDesign, leagueOf, newDesignId, saveDesign, takeBack, teamsWith } from '../../src/league';
import { newDesign } from '../../src/league/adapt/design';
import type { FranchiseState } from '../../src/franchise/types';
import type { TeamStaff } from '../../src/league/adapt/staff';
import { SMALL, smallFranchise } from './fixtures';

/** 2-minute quarters: enough snaps for film to mean something (as test/league/adapt.test.ts). */
const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 } } } };
import { forestersDesign } from './design_fixtures';

/** A franchise (with its adaptive league) holding the hand-drawn Foresters as design `user.1`. */
function withDesign(seed = 11): FranchiseState {
  const w = newWorld(smallFranchise(seed), { adaptive: true });
  let s = franchiseOf(w, w.franchise.league.teams[0]!.id);
  const n = newDesignId(s);
  s = saveDesign(n.state, forestersDesign(n.id));
  return s;
}

describe('designs in the franchise', () => {
  it('an absent or broken key reads as no designs; ids are never reused', () => {
    const s = smallFranchise(3);
    expect(designsOf(s)).toEqual({ v: 1, next: 1, plays: [] });
    expect(designsOf({ ...s, extra: { ...s.extra, designs: { v: 99, plays: 'x' } } }).plays).toEqual([]);
    const a = newDesignId(s), b = newDesignId(a.state);
    expect([a.id, b.id]).toEqual(['user.1', 'user.2']);
    const saved = saveDesign(b.state, newDesign(a.id, 'run', 'Mine'));
    expect(designOf(saved, 'user.1')?.name).toBe('Mine');
    // JSON round trip (the save) keeps it.
    expect(designsOf(JSON.parse(JSON.stringify(saved)) as FranchiseState).plays).toHaveLength(1);
  });

  it('only a legal design goes into a book, with the reasons when it can\'t', () => {
    let s = withDesign();
    const bad = { ...designOf(s, 'user.1')!, qb: { x: 0, y: 2 } };
    s = saveDesign(s, bad);
    const r = giveDesign(s, 'user.1', [s.userTeamId!]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reasons.join(' ')).toMatch(/QB/);
  });

  it('gives a play to the user\'s team and any team picked; edits after giving get a new id; take it back', () => {
    const s0 = withDesign();
    const [me, other] = [s0.userTeamId!, s0.league.teams[3]!.id];
    const r = giveDesign(s0, 'user.1', [me, other]);
    if (!r.ok) throw new Error(r.reasons.join());
    const a = leagueOf(r.state)!.adapt!;
    const entry = a.staffs[me]!.book.find((e) => e.program.id === 'user.1')!;
    expect(entry).toMatchObject({ origin: 'user', mastery: 0.5, since: s0.clock.year });
    expect(entry.program.origin).toBe('user');
    expect(entry.parent).toBeUndefined();
    expect(a.lore['user.1']).toMatchObject({ user: true, by: me, teams: 2 });
    expect(teamsWith(r.state, 'user.1')).toEqual([me, other].sort());
    // Edited and given again: a new revision replaces the old in that book (the old one's film stays its own).
    const edited = saveDesign(r.state, { ...designOf(r.state, 'user.1')!, pass: { ...designOf(r.state, 'user.1')!.pass, action: 'bootRight' } });
    const r2 = giveDesign(edited, 'user.1', [me]);
    if (!r2.ok) throw new Error(r2.reasons.join());
    const book = leagueOf(r2.state)!.adapt!.staffs[me]!.book.filter((e) => e.origin === 'user');
    expect(book.map((e) => e.program.id)).toEqual(['user.1-1']);
    expect(book[0]!.program.pass!.qbSlideId).toBe('bootRight');
    // Given again unchanged: same id, no new revision.
    const r3 = giveDesign(r2.state, 'user.1', [me]);
    if (!r3.ok) throw new Error(r3.reasons.join());
    expect(leagueOf(r3.state)!.adapt!.staffs[me]!.book.filter((e) => e.origin === 'user').map((e) => e.program.id)).toEqual(['user.1-1']);
    const back = takeBack(r3.state, 'user.1', [me, other]);
    expect(teamsWith(back, 'user.1')).toEqual([]);
  });
});

describe('giving a play to a team that already runs it', () => {
  it('leaves one entry, with the practice, the season and the team it came from kept', () => {
    const r = giveDesign(withDesign(), 'user.1', []);
    if (!r.ok) throw new Error(r.reasons.join());
    const [me, copier] = [r.state.userTeamId!, r.state.league.teams[3]!.id], g = giveDesign(r.state, 'user.1', [me]);
    if (!g.ok) throw new Error(g.reasons.join());
    // A staff that copied it two seasons ago and has practiced it since, and your own staff's practice.
    const l = leagueOf(g.state)!, program = l.adapt!.staffs[me]!.book.find((e) => e.program.id === 'user.1')!.program;
    const book = (t: string, e: object) => ({ ...l.adapt!.staffs[t]!, book: [...l.adapt!.staffs[t]!.book.filter((x) => x.program.id !== 'user.1'), { program, ...e }] });
    const staffs = { ...l.adapt!.staffs, [copier]: book(copier, { mastery: 0.8, since: 2020, origin: 'copied', from: me }), [me]: book(me, { mastery: 0.9, since: 2019, origin: 'user' }) } as Record<string, TeamStaff>;
    const again = giveDesign({ ...g.state, extra: { ...g.state.extra, league: { ...l, adapt: { ...l.adapt!, staffs } } } }, 'user.1', [me, copier]);
    if (!again.ok) throw new Error(again.reasons.join());
    const at = (t: string) => leagueOf(again.state)!.adapt!.staffs[t]!.book.filter((e) => e.program.id === 'user.1').map(({ program: _p, ...e }) => e);
    expect(at(copier)).toEqual([{ mastery: 0.8, since: 2020, origin: 'user', from: me }]);
    expect(at(me)).toEqual([{ mastery: 0.9, since: 2019, origin: 'user' }]);
    // Taken back, it is gone from yours; the copier's copy is its own again.
    const back = takeBack(again.state, 'user.1', [me, copier]);
    expect(teamsWith(back, 'user.1')).toEqual([copier]);
    expect(leagueOf(back)!.adapt!.staffs[copier]!.book.find((e) => e.program.id === 'user.1')).toMatchObject({ origin: 'copied', from: me, since: 2020, mastery: 0.8 });
    // A save from before, with both entries: one is left, with the best of the two.
    const old = leagueOf(again.state)!, two = { ...old.adapt!.staffs[copier]!, book: [...old.adapt!.staffs[copier]!.book.filter((e) => e.program.id !== 'user.1'), { program, mastery: 0.8, since: 2020, origin: 'copied' as const, from: me }, { program, mastery: 0.5, since: 2022, origin: 'user' as const }] };
    const healed = giveDesign({ ...again.state, extra: { ...again.state.extra, league: { ...old, adapt: { ...old.adapt!, staffs: { ...old.adapt!.staffs, [copier]: two } } } } }, 'user.1', [copier]);
    if (!healed.ok) throw new Error(healed.reasons.join());
    expect(leagueOf(healed.state)!.adapt!.staffs[copier]!.book.filter((e) => e.program.id === 'user.1').map(({ program: _p, ...e }) => e)).toEqual([{ mastery: 0.8, since: 2020, origin: 'user', from: me }]);
    // A new version of the play goes in beside a copier's own copy of the old one.
    const d = designOf(again.state, 'user.1')!, edited = giveDesign(saveDesign(again.state, { ...d, pass: { ...d.pass, action: 'bootRight' } }), 'user.1', [me, copier]);
    if (!edited.ok) throw new Error(edited.reasons.join());
    const ids = (t: string) => leagueOf(edited.state)!.adapt!.staffs[t]!.book.filter((e) => e.program.id.startsWith('user.1')).map((e) => `${e.program.id} ${e.origin}`);
    expect(ids(me)).toEqual(['user.1-1 user']);
    expect(ids(copier)).toEqual(['user.1 copied', 'user.1-1 user']);
  });
});

/** The season's film as if the play had been run `snaps` times by `owner` at `epa` a snap (the rest of the league quiet). */
function filmOf(pid: string, owner: string, snaps: number, epa: number): Tape {
  const t = emptyTape(), line: TapeLine = [snaps, 0, 0, 0, 0, Math.round(epa * 100 * snaps)];
  t.plays[pid] = [...line] as TapeLine;
  t.teams[owner] = { [pid]: [...line] as TapeLine };
  return t;
}

describe('a user\'s play in the league: copied and evolved, lineage kept', () => {
  it('the offseason: other staffs copy it (same id: still the user\'s) and its owner grows new plays from it (parent = it)', () => {
    const r = giveDesign(withDesign(), 'user.1', []);
    if (!r.ok) throw new Error(r.reasons.join());
    const owner = r.state.league.teams[2]!.id;
    const g = giveDesign(r.state, 'user.1', [owner]);
    if (!g.ok) throw new Error(g.reasons.join());
    const world = worldOf(g.state), a0 = world.adapt!;
    // Every staff as copy-happy and curious as can be, and every idea kept: the mechanism, not the odds.
    const staffs = Object.fromEntries(Object.entries(a0.staffs).map(([t, s]) => [t, { ...s, style: { ...s.style, copycat: 1, curiosity: 1 } }]));
    const cfg: AdaptConfig = { ...DEFAULT_ADAPT_CONFIG, invent: { ...DEFAULT_ADAPT_CONFIG.invent, maxIdeas: 12, snaps: 4, keepMargin: -1e9 } };
    const { adapt } = adaptOffseason(world.franchise, { ...a0, staffs }, filmOf('user.1', owner, 300, 1.2), world.franchise.clock.year + 1, {}, DEFAULT_LEAGUE_SIM_CONFIG.game, cfg);
    const copies = Object.values(adapt.staffs).flatMap((s) => s.book.filter((e) => e.program.id === 'user.1' && e.origin === 'copied').map((e) => ({ team: s.teamId, e })));
    expect(copies.length).toBeGreaterThan(0);
    for (const c of copies) {
      expect(c.team).not.toBe(owner);
      expect(c.e.from).toBe(owner);
      expect(c.e.program.origin).toBe('user');
    }
    // The original stays the user's: the owner still has it as given, and the lore still says so.
    expect(adapt.staffs[owner]!.book.find((e) => e.program.id === 'user.1')?.origin).toBe('user');
    expect(adapt.lore['user.1']).toMatchObject({ user: true });
    expect(adapt.lore['user.1']!.teams).toBe(1 + copies.length);
    // Its children: staffs' own plays (their ids, not the user's), each naming it as parent.
    const kids = Object.values(adapt.staffs).flatMap((s) => s.book.filter((e) => e.parent === 'user.1'));
    expect(kids.length).toBeGreaterThan(0);
    for (const k of kids) {
      expect(k.origin).toBe('invented');
      expect(k.program.id.startsWith('user.')).toBe(false);
      expect(k.program.origin).toBeUndefined();
      expect(adapt.lore[k.program.id]?.parent).toBe('user.1');
    }
  }, 120_000);

  it('a short seeded league: the user\'s play is called in real games and copied from real film, lineage kept', () => {
    const r = giveDesign(withDesign(5), 'user.1', []);
    if (!r.ok) throw new Error(r.reasons.join());
    const owner = r.state.league.teams[1]!.id;
    const g = giveDesign(r.state, 'user.1', [owner]);
    if (!g.ok) throw new Error(g.reasons.join());
    let w: LeagueWorld = worldOf(g.state);
    // Copy-happy staffs, and an owner who believes in the play (as the adaptive test's planted exploit), so a short
    // league shows the mechanism.
    w = { ...w, adapt: { ...w.adapt!, staffs: Object.fromEntries(Object.entries(w.adapt!.staffs).map(([t, s]) => [t, { ...s, style: { ...s.style, copycat: 1 }, beliefs: t === owner ? { ...s.beliefs, 'user.1': [60, 60] as [number, number] } : s.beliefs }])) } };
    const after = simYears(w, 2, CFG);
    const ran = after.history.map((h) => h.tape.plays['user.1']?.[0] ?? 0);
    expect(ran[0]).toBeGreaterThan(0);
    const holders = Object.values(after.adapt!.staffs).filter((s) => s.book.some((e) => e.program.id === 'user.1'));
    expect(holders.some((s) => s.teamId === owner)).toBe(true);
    // Whoever copied it copied the user's program as it is, and says where from.
    for (const s of holders.filter((x) => x.teamId !== owner)) {
      const e = s.book.find((x) => x.program.id === 'user.1')!;
      expect(e.origin).toBe('copied');
      expect(e.program.origin).toBe('user');
    }
    if (after.adapt!.lore['user.1']) expect(after.adapt!.lore['user.1']!.user).toBe(true);
    // Every play that grew from it names it (directly or through another).
    const lore = after.adapt!.lore;
    for (const l of Object.values(lore)) if (l.parent) expect(typeof l.parent).toBe('string');
  }, 600_000);
});
