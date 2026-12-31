/** What the designers say about when a design is really used (docs/decisions/understanding_impacts.md). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import { startFranchise, type FranchiseState } from '../../src/franchise';
import { callsLeft, defenseTitle, designsUsed, type DefenseBookEntry, type DefenseUse } from '../../src/league/adapt/defense_book';
import { newDefenseDesign } from '../../src/league/adapt/defense_design';
import { designOf, giveDesign, newDesign, saveDesign, teamsBehind, teamsWith } from '../../src/league';
import { franchiseDefenseHost, playbookWords } from '../../src/client/designer/host';
import { fakePage } from './fake_dom';
import { coachs, coachsWords, toggled, usedWords, useWith } from '../../src/client/designer/defense_use';

const packs = DEFAULT_GAME_CONFIG.formation.defensePackages, ids = packs.map((p) => p.id);
const entry = (id: string, packageId?: string): DefenseBookEntry => ({ design: { ...newDefenseDesign(id, id), ...(packageId ? { packageId } : {}) }, since: 2026, origin: 'user' }) as DefenseBookEntry;

const words = (book: DefenseBookEntry[]): Record<string, string> => {
  const used = designsUsed({ defenseBook: book }, ids, 4);
  return Object.fromEntries(book.map((e) => [e.design.id, usedWords(e, used[e.design.id]!, packs)]));
};
const set = (e: DefenseBookEntry, use: DefenseUse): DefenseBookEntry => ({ ...e, use });

describe('when a defense in your book plays, in words', () => {
  it('nobody has set them: the calls the first ones leave, and never "never"', () => {
    const w = words([entry('any'), entry('nick', 'nickel'), entry('late')]);
    expect(w['nick']).toBe('Your staff plays it on every Nickel call');
    expect(w['any']).toMatch(/^Your staff plays it on every .+ call$/);
    expect(w['late']).toContain('only when you call it');
    expect(Object.values(w).join()).not.toMatch(/never/i);
    expect(words([entry('a')])['a']).toBe('Your staff plays it on every call');
  });

  it('a set one says its share, when, and what the others take', () => {
    const nick = set(entry('nick', 'nickel'), { downs: [3, 4], toGo: ['long'], often: 0.25 });
    const w = words([nick, entry('any')]);
    expect(w['nick']).toBe('Your staff plays it on 25% of its Nickel calls on 3rd and 4th down with 7 or more to go');
    expect(w['any']).toBe('Your staff plays it on the calls your other defenses leave');
    expect(words([set(entry('a'), { often: 0 })])['a']).toBe('Played only when you call it');
    const two = words([set(entry('a'), { often: 1 }), set(entry('b'), { often: 1 })]);
    expect(two['a']).toBe('Your staff plays it on 50% of its calls, not 100%: your other defenses want the same snaps');
  });

  it('one the staff drew up is left to it while its coach learns, until you set it', () => {
    const own = { ...entry('own'), origin: 'invented' as const };
    expect([coachs(own, true), coachs(own, false), coachs({ ...own, use: { often: 0.5 } }, true), coachs(entry('mine'), true)]).toEqual([true, false, false, false]);
    // What your own leave it: nothing under one that takes every call, the rest beside one with a share.
    expect(callsLeft({ defenseBook: [entry('mine')] }, ids, 4)).toEqual([]);
    expect(callsLeft({ defenseBook: [set(entry('mine'), { often: 1 })] }, ids, 4)).toEqual([]);
    expect(callsLeft({ defenseBook: [set(entry('mine', 'nickel'), { often: 0.25 })] }, ids, 4)).toEqual(ids);
    expect(coachsWords(false)).toContain('only when you call it');
    const bare = { ...own, design: { ...own.design, name: '' } };
    expect([defenseTitle(bare, [own, bare]), defenseTitle(own, [own, bare]), defenseTitle({ ...bare, origin: 'user' }, [])]).toEqual(['Staff defense 1', 'own', 'New defense']);
  });

  it('the chips: none or all of a kind is any', () => {
    expect(toggled(undefined, 3, [1, 2, 3, 4])).toEqual([3]);
    expect(toggled([3], 1, [1, 2, 3, 4])).toEqual([1, 3]);
    expect(toggled([3], 3, [1, 2, 3, 4])).toBeUndefined();
    expect(toggled([1, 2, 3], 4, [1, 2, 3, 4])).toBeUndefined();
    expect(useWith({ downs: [3], often: 1 }, { downs: undefined })).toEqual({ often: 1 });
  });
});

describe('a play edited after it went in a playbook', () => {
  it('is said to be behind there until it is added again', () => {
    const f = startFranchise(7, 'post_draft'), me = f.league.teams[0]!.id, d = newDesign('user.1', 'pass', 'Mine');
    const g = giveDesign(saveDesign({ ...f, userTeamId: me }, d), d.id, [me]);
    if (!g.ok) throw new Error(g.reasons.join());
    expect([teamsWith(g.state, d.id), teamsBehind(g.state, d)]).toEqual([[me], []]);
    const edited = { ...d, name: 'Mine, better' }, s: FranchiseState = saveDesign(g.state, edited);
    expect(teamsBehind(s, designOf(s, d.id)!)).toEqual([me]);
    const again = giveDesign(s, d.id, [me]);
    expect(again.ok && teamsBehind(again.state, edited)).toEqual([]);
    expect(playbookWords(0, 0)).toBe('In no playbook yet.');
    expect(playbookWords(1, 1)).toContain('before your last change');
    expect(playbookWords(2, 0)).toBe('In 2 playbooks. Deleting it here leaves it in those playbooks.');
  });
});

describe('a defense\'s page keeps when it is played at once', () => {
  const start = () => {
    const f = startFranchise(7, 'post_draft'), me = f.league.teams[0]!.id;
    let s: FranchiseState = { ...f, userTeamId: me }, busy = false;
    const host = franchiseDefenseHost({ state: () => s, save: (n) => { s = n; }, busy: () => busy, storage: null });
    const d = host.create('Mine');
    if ('reason' in d) throw new Error(d.reason);
    return { host, book: host.book!, d, sim: (on: boolean) => { busy = on; } };
  };

  it('a new one starts at the share it was given; the package goes on the design as the book has it, and its use stays', () => {
    const { host, book, d } = start();
    expect(book.put(d, { often: 0.25 })).toBeTruthy();
    expect(book.setUse(d.id, { downs: [3], often: 0.5 })).toBe(true);
    expect(book.setPackage(d.id, 'nickel')).toBe(true);
    expect(book.kept(d.id)).toMatchObject({ packageId: 'nickel', men: d.men });
    expect(host.designs()[0]!.note).toBe('Your staff plays it on 50% of its Nickel calls on 3rd down');
    expect(book.setPackage(d.id, undefined)).toBe(true);
    expect('packageId' in book.kept(d.id)!).toBe(false);
    expect(book.use(d.id)).toEqual({ downs: [3], often: 0.5 });
    expect(book.take(d.id)).toBe(true);
    expect(book.has(d.id)).toBe(false);
  });

  it('while the league sims, nothing is changed or said to be', () => {
    const page = fakePage(new Map());
    try {
      const { book, d, sim } = start();
      book.put(d, { often: 0.25 });
      sim(true);
      expect([book.setUse(d.id, { often: 1 }), book.setPackage(d.id, 'dime'), book.take(d.id)]).toEqual([false, false, false]);
      expect(book.use(d.id)).toEqual({ often: 0.25 });
    } finally { page.restore(); }
  });
});
