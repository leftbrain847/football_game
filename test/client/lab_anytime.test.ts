import { describe, expect, it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_LAB_CONFIG, labHeadlines, rulesKey, type LabResult } from '../../src/league/lab';
import { withStudy } from '../../src/league/lab/setup';
import { leagueFor, withLeague } from '../../src/league/saved';
import { withRules } from '../../src/league/rulebook';
import type { labPair } from '../../src/client/lab/run';
import { keepLab, labAt, labCard, LAB_ANYTIME } from '../../src/client/lab/anytime';
import { fakePage } from './fake_dom';

/** A lab with every group worth `v`, receivers worth `wr`. */
const lab = (epa: number, wr: number): LabResult => {
  const line = (e: number): [number, number, number, number] => [20, 20 * e, 10, 100];
  return { snaps: 100, epa, success: 0.5, byType: { run: line(epa), short: line(epa), medium: line(epa), deep: line(epa), screen: line(epa), playAction: line(epa) }, byPlay: {}, groups: Object.fromEntries(['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'CB', 'S'].map((g) => [g, { strong: 0, weak: 0, value: g === 'WR' ? wr : 0.2 }])) } as unknown as LabResult;
};

describe('the rules lab on Design, at any time', () => {
  const fresh = generateFranchise(5, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
  const bent = withLeague(fresh, { ...leagueFor(fresh), rules: withRules(leagueFor(fresh).rules, { downs: 3 }) });

  it('shows the lab the league has while its rules stand, and none once they change', () => {
    const studied = withStudy(bent, lab(0.1, 0.6), lab(0.1, 0.2));
    expect(labAt({ state: studied }).lab!.here.epa).toBe(0.1);
    expect(labAt({ state: bent }).lab).toBeNull();
    const changed = withLeague(studied, { ...leagueFor(studied), rules: withRules(leagueFor(studied).rules, { downs: 4 }) });
    expect(labAt({ state: changed }).lab).toBeNull();
  });

  it('a lab run here is found again by its rules, for a league or quick games, and only the newest are kept', () => {
    const { rules, key } = labAt({ state: bent });
    keepLab(key, { here: lab(0.3, 0.2), standard: lab(0.1, 0.2) });
    expect(labAt({ state: bent }).lab!.here.epa).toBe(0.3);
    expect(labAt({ layer: rules }).lab!.here.epa).toBe(0.3);
    for (let i = 0; i < LAB_ANYTIME.kept; i++) keepLab(`other${i}`, { here: lab(0, 0.2), standard: lab(0, 0.2) });
    expect(labAt({ state: bent }).lab).toBeNull();
    expect(labAt({ layer: {} }).key).toBe(rulesKey({}));
  });

  it('says nothing of the staffs, who do not read it', () => {
    const here = lab(0.1, 0.8), standard = lab(0.1, 0.2), said = labHeadlines(here, standard, undefined, false);
    expect(labHeadlines(here, standard).some((t) => /^Staffs will value/.test(t))).toBe(true);
    expect(said.length).toBe(labHeadlines(here, standard).length);
    expect(said.join(' ')).not.toMatch(/staff/i);
    // More and less are against the other positions, and say so.
    expect(said.find((t) => t.startsWith('Wide receivers'))).toMatch(/^Wide receivers: worth more next to the other positions\. Strong against weak/);
  });

  it('the card offers the run, then its findings and the report, and never touches the league', async () => {
    const page = fakePage();
    try {
      const card = (state: typeof bent) => labCard({ from: () => ({ state }), league: true, redraw: () => {} }) as unknown as ReturnType<typeof fakePage>['app'];
      expect(card(bent).buttons().map((b) => b.textContent)).toEqual([LAB_ANYTIME.words.run]);
      const studied = withStudy(bent, lab(0.1, 0.8), lab(0.1, 0.2)), before = JSON.stringify(studied.extra), c = card(studied);
      expect(c.buttons().map((b) => b.textContent)).toEqual([LAB_ANYTIME.words.open]);
      expect(c.byClass('lab-heads')[0]!.children.length).toBeGreaterThan(0);
      page.app.appendChild(c);
      c.buttons()[0]!.click();
      expect(page.app.textContent).toContain('What each position group is worth');
      expect(page.app.textContent).not.toMatch(/draft board/);
      expect(JSON.stringify(studied.extra)).toBe(before);
      // The standard rules: said plainly, and still something to look at.
      expect(card(fresh).textContent).toContain(LAB_ANYTIME.words.standard);
      // Charts draw a tick after they are put on the page.
      await new Promise((r) => setTimeout(r, 0));
    } finally { page.restore(); }
  });

  it('one run at a time for the same rules: a page left and opened again picks it up, and a failure can be tried again', async () => {
    const page = fakePage();
    try {
      let runs = 0, tick = (_d: number, _of: number): void => {}, end = (_ok: boolean): void => {};
      const play: typeof labPair = (_r, _k, progress) => { runs++; tick = progress!; return new Promise((ok, no) => { end = (good) => (good ? ok({ here: lab(0.4, 0.2), standard: lab(0.1, 0.2) }) : no(new Error('broke'))); }); };
      const rules = withLeague(fresh, { ...leagueFor(fresh), rules: withRules(leagueFor(fresh).rules, { downs: 5 }) });
      const open = () => { const c = labCard({ from: () => ({ state: rules }), league: true, redraw: () => {}, play }) as unknown as ReturnType<typeof fakePage>['app']; page.app.replaceChildren(c); return c; };
      const settle = () => new Promise((r) => setTimeout(r, 0)), bar = (c: ReturnType<typeof open>) => c.all().find((n) => n.tagName === 'progress')! as unknown as { value: number; max: number; hidden: boolean };
      const first = open();
      first.buttons()[0]!.click();
      expect(first.buttons()[0]!.disabled).toBe(true);
      tick(7, 38);
      const back = open();
      expect(runs).toBe(1);
      expect([bar(back).value, bar(back).max, bar(back).hidden]).toEqual([7, 38, false]);
      tick(20, 38);
      expect(bar(back).value).toBe(20);
      end(false);
      await settle();
      expect(back.buttons().map((b) => [b.textContent, b.disabled])).toEqual([[LAB_ANYTIME.words.run, false]]);
      back.buttons()[0]!.click();
      expect(runs).toBe(2);
      // Left and back again: when it ends, the card shows it; the report doesn't open by itself.
      const last = open();
      end(true);
      await settle();
      expect(last.buttons().map((b) => b.textContent)).toEqual([LAB_ANYTIME.words.open]);
      expect(labAt({ state: rules }).lab!.here.epa).toBe(0.4);
    } finally { page.restore(); }
  });

  it('the downs each kind of play is on are the ones the report names', () => {
    const { plays, situations, snaps } = DEFAULT_LAB_CONFIG, downs = (type: string): number[] => [...new Set(Array.from({ length: snaps }, (_, i) => i).filter((i) => plays[i % plays.length]!.type === type).map((i) => situations[i % situations.length]!.down))].sort();
    expect({ screen: downs('screen'), deep: downs('deep'), playAction: downs('playAction') }).toEqual({ screen: [3], deep: [1], playAction: [2] });
    for (const t of ['run', 'short', 'medium']) expect(downs(t)).toEqual([1, 2, 3]);
  });
});
