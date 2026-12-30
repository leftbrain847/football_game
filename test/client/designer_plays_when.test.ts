/** What the designers say about when a design is really used (docs/decisions/understanding_impacts.md). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG } from '../../engine/src';
import { startFranchise, type FranchiseState } from '../../src/franchise';
import { defenseDesignFor, packagesPlayed, type DefenseBookEntry } from '../../src/league/adapt/defense_book';
import { newDefenseDesign } from '../../src/league/adapt/defense_design';
import { designOf, giveDesign, newDesign, saveDesign, teamsBehind, teamsWith } from '../../src/league';
import { playbookWords, playedOnWords } from '../../src/client/designer/host';

const packs = DEFAULT_GAME_CONFIG.formation.defensePackages, ids = packs.map((p) => p.id);
const entry = (id: string, packageId?: string): DefenseBookEntry => ({ design: { ...newDefenseDesign(id, id), ...(packageId ? { packageId } : {}) }, since: 2026, origin: 'user' }) as DefenseBookEntry;

describe('when a defense in your book plays', () => {
  it('is asked of the function the games use, package by package', () => {
    const defenseBook = [entry('any'), entry('nick', 'nickel'), entry('late')], on = packagesPlayed({ defenseBook }, ids);
    for (const p of ids) expect(on[defenseDesignFor({ defenseBook }, { packageId: p })!.id]).toContain(p);
    expect(on).toEqual({ any: ids.filter((p) => p !== 'nickel'), nick: ['nickel'], late: [] });
    expect(playedOnWords(on['nick']!, packs)).toBe('plays on every Nickel call, yours too');
    expect(playedOnWords(on['late']!, packs)).toContain('never plays');
    expect(playedOnWords(ids, packs)).toBe('plays on every defense your team calls, yours too');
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
