/**
 * The Design library (src/client/design): what's stored is checked on the way in, ids are never reused, copies to and
 * from a franchise are by value, and the quick games' list names every change in force.
 */
import { describe, expect, it } from 'vitest';
import { startFranchise } from '../../src/franchise';
import { newDefenseDesign } from '../../src/league/adapt/defense_design';
import { newDesign, type PlayDesign } from '../../src/league/adapt/design';
import { designsOf, saveDesign } from '../../src/league/designs';
import { defenseBookEntries } from '../../src/league/defense_designs';
import { RULEBOOK, ruleValue } from '../../src/league/rulebook';
import { PHYSICS, SANDBOX_PRESETS, physicsLimits } from '../../src/league/sandbox';
import { copyDefenseToFranchise, copyDefenseToLibrary, copyToFranchise, copyToLibrary } from '../../src/client/design/copy';
import { DESIGN_LIBRARY, deleteLibraryPlay, loadLibrary, nextPlayId, readPlayDesign, saveLibraryDefense, saveLibraryPlay } from '../../src/client/design/library';
import { quickDesigns, quickRulesSummary } from '../../src/client/design/quick_rules';
import { exhibitionLayer, saveExhibition, saveExhibitionBook } from '../../src/client/sandbox/store';
import type { KeyValue } from '../../src/client/teams/store';

const memory = (): KeyValue & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
};

/** A play using every optional part. */
const full = (id: string): PlayDesign => {
  const d = newDesign(id, 'pass', 'Everything');
  d.men[0] = { ...d.men[0]!, route: { kind: 'library', id: 'go' }, number: 81, reported: true };
  d.men[1] = { ...d.men[1]!, route: { kind: 'drawn', end: 'stop', points: [{ x: 1, y: 5 }] } };
  d.qbNumber = 7;
  d.pass.reads = [0, 1];
  d.run.path = [{ x: 2, y: 3 }];
  d.line = [-3.2, -1.6, 0, 1.6, 3.2].map((x) => ({ at: { x, y: 0 }, route: null }));
  return d;
};

describe('the device library', () => {
  it('reads back what it saved, field for field', () => {
    const s = memory(), d = full('user.1'), def = newDefenseDesign('def.1', 'Wall');
    def.men[0] = { at: { x: 2, y: 1 }, duty: { kind: 'pressure' } };
    expect(saveLibraryPlay(s, d)).toBe(true);
    expect(saveLibraryDefense(s, def)).toBe(true);
    expect(loadLibrary(s).plays).toEqual([d]);
    expect(loadLibrary(s).defenses).toEqual([def]);
  });

  it('drops junk and half-plays, never throws', () => {
    const good = full('user.3');
    const bad: unknown[] = [
      null, 7, 'x', [], {}, { ...good, id: 'user.0' }, { ...good, id: '<img>' }, { ...good, name: 5 }, { ...good, kind: 'kick' },
      { ...good, men: good.men.slice(1) }, { ...good, men: [...good.men.slice(1), null] },
      { ...good, men: good.men.map((m) => ({ ...m, role: 'QB' })) }, { ...good, men: good.men.map((m) => ({ ...m, at: { x: 1e999, y: 0 } })) },
      { ...good, men: good.men.map((m) => ({ ...m, route: { kind: 'library', id: 'nope' } })) },
      { ...good, men: good.men.map((m) => ({ ...m, route: { kind: 'drawn', end: 'x', points: [] } })) },
      { ...good, men: good.men.map((m) => ({ ...m, number: 100 })) }, { ...good, men: good.men.map((m) => ({ ...m, motion: 'moonwalk' })) },
      { ...good, qb: null }, { ...good, unbalanced: 2 }, { ...good, line: [] }, { ...good, pass: null },
      { ...good, pass: { ...good.pass, reads: [9] } }, { ...good, pass: { ...good.pass, action: 'punt' } },
      { ...good, run: { ...good.run, scheme: 'nope' } }, { ...good, run: { ...good.run, carrier: -1 } },
      { ...good, run: { ...good.run, path: Array.from({ length: 99 }, () => ({ x: 0, y: 0 })) } },
    ];
    for (const b of bad) expect(readPlayDesign(b), JSON.stringify(b)).toBeNull();
    const s = memory();
    s.map.set(DESIGN_LIBRARY.key, JSON.stringify({ v: 1, nextPlay: 'x', plays: [...bad, { ...good, extra: 'dropped' }, good], defenses: [...bad, { v: 1, id: 'def.1', men: [] }] }));
    const lib = loadLibrary(s);
    expect(lib.plays).toEqual([good]);
    expect(lib.defenses).toEqual([]);
    expect(lib.nextPlay).toBe(4);
    for (const junk of ['nonsense', '[]', '{"v":1,"plays":{}}']) { s.map.set(DESIGN_LIBRARY.key, junk); expect(loadLibrary(s).plays).toEqual([]); }
    const blocked: KeyValue = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
    expect(loadLibrary(blocked).plays).toEqual([]);
    expect(saveLibraryPlay(blocked, good)).toBe(false);
  });

  it('leaves a newer build’s library alone', () => {
    const s = memory(), newer = JSON.stringify({ v: 2, plays: ['?'] });
    s.map.set(DESIGN_LIBRARY.key, newer);
    expect(saveLibraryPlay(s, full('user.1'))).toBe(false);
    expect(s.map.get(DESIGN_LIBRARY.key)).toBe(newer);
  });

  it('is capped and never reuses an id', () => {
    const s = memory();
    for (let i = 1; i <= DESIGN_LIBRARY.maxPlays; i++) expect(saveLibraryPlay(s, newDesign(nextPlayId(loadLibrary(s)), 'run'))).toBe(true);
    expect(saveLibraryPlay(s, newDesign(nextPlayId(loadLibrary(s)), 'run'))).toBe(false);
    const last = `user.${DESIGN_LIBRARY.maxPlays}`;
    deleteLibraryPlay(s, last);
    expect(nextPlayId(loadLibrary(s))).not.toBe(last);
  });
});

describe('copies are by value', () => {
  it('play: editing either side leaves the other alone', () => {
    const s = memory(), mine = full('user.1');
    saveLibraryPlay(s, mine);
    const league = copyToFranchise(startFranchise(5, 'post_draft'), mine);
    const theirs = designsOf(league).plays[0]!;
    expect(theirs).toEqual({ ...mine, id: theirs.id });
    mine.men[0]!.at.x = 9;
    theirs.name = 'Changed';
    expect(designsOf(league).plays[0]!.men[0]!.at.x).not.toBe(9);
    expect(loadLibrary(s).plays[0]!.name).toBe('Everything');
    saveLibraryPlay(s, { ...loadLibrary(s).plays[0]!, name: 'Later' });
    expect(designsOf(league).plays[0]!.name).toBe('Changed');

    const back = copyToLibrary(s, theirs)!;
    expect(back.id).not.toBe('user.1');
    theirs.men[0]!.at.x = 7;
    expect(loadLibrary(s).plays.find((p) => p.id === back.id)!.men[0]!.at.x).not.toBe(7);
    const edited = saveDesign(league, { ...theirs, name: 'Again' });
    expect(loadLibrary(s).plays.map((p) => p.name)).not.toContain(designsOf(edited).plays[0]!.name);
  });

  it('defense: into your team’s book, and back', () => {
    const s = memory(), def = newDefenseDesign('def.1', 'Wall');
    const start = startFranchise(5, 'post_draft');
    expect(copyDefenseToFranchise({ ...start, userTeamId: null }, def).ok).toBe(false);
    const r = copyDefenseToFranchise({ ...start, userTeamId: start.league.teams[0]!.id }, def);
    if (!r.ok) throw new Error(r.reasons.join());
    const state = r.state, held = defenseBookEntries(state, state.userTeamId!)[0]!.design;
    def.name = 'Renamed';
    expect(held.name).toBe('Wall');
    const kept = copyDefenseToLibrary(s, held)!;
    held.name = 'Theirs';
    expect(loadLibrary(s).defenses.find((d) => d.id === kept.id)!.name).toBe('Wall');
  });
});

describe('the quick games’ rules list', () => {
  it('says nothing is bent with nothing set, and ignores what only a league applies', () => {
    const s = memory();
    expect(quickRulesSummary(s)).toEqual({ bent: false, lines: [] });
    saveExhibition(s, { players: SANDBOX_PRESETS.find((p) => p.settings.players)!.settings.players });
    expect(quickRulesSummary(s).bent).toBe(false);
  });

  it('names every physics dial that is moved', () => {
    for (const p of PHYSICS) {
      const s = memory(), [lo, hi] = physicsLimits(p.id);
      // A wind's direction or gusts do nothing without a wind: set both.
      const wind = p.group === 'Wind' && p.id !== 'windSpeed' ? { windSpeed: 10 } : {};
      saveExhibition(s, { physics: { ...wind, [p.id]: hi !== p.standard ? hi : lo } });
      expect(quickRulesSummary(s).lines.join('\n'), p.id).toContain(p.label);
    }
  });

  it('names every rulebook pick that changes the game', () => {
    for (const r of RULEBOOK) {
      for (const c of r.choices) {
        const s = memory();
        saveExhibitionBook(s, { [r.id]: c.value });
        const changes = JSON.stringify(exhibitionLayer(s)) !== '{}' && ruleValue(exhibitionLayer(s), r) !== ruleValue({}, r);
        if (changes) expect(quickRulesSummary(s).lines.join('\n'), `${r.id}=${String(c.value)}`).toContain(r.label);
      }
    }
  });

  it('names house rules and AI laterals with the rest', () => {
    const s = memory();
    saveExhibition(s, { houseRules: [{ name: 'A', when: [{ id: 'touchdown' }], then: { id: 'incomplete' } }], aiLaterals: 0.05 });
    const lines = quickRulesSummary(s).lines;
    expect(lines.filter((l) => l.startsWith('House rule'))).toHaveLength(1);
    expect(lines).toContain('AI ball carriers lateral (5% a tick)');
  });

  it('offers only the library plays legal under the rules picked', () => {
    const s = memory(), legal = newDesign('user.1', 'pass', 'Fine'), illegal = newDesign('user.2', 'pass', 'Stacked');
    illegal.men = illegal.men.map((m) => ({ ...m, at: { x: 0, y: -5 } }));
    saveLibraryPlay(s, legal);
    saveLibraryPlay(s, illegal);
    expect(quickDesigns(s).map((d) => d.program.id)).toEqual(['user.1']);
  });
});
