/** The Players screen says when new shapes show up, and its "reshape everyone now" box is never ticked unless he ticks it. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { draftOf, startFranchise, type FranchiseState } from '../../src/franchise';
import { applyBarWords, mountSandbox, type SandboxContext } from '../../src/client/sandbox';
import { GUESSED, arrivalWords, reshapeWords, shapedMen, stayWords } from '../../src/client/sandbox/shapes';
import { openLeagueSetup } from '../../src/client/lab/setup';
import { SANDBOX_PRESETS, limitsOf, reshapeEffect, reshapePlayers, shapeArrivals, standardDist } from '../../src/league/sandbox';
import { withRules } from '../../src/league/rulebook';
import { franchiseOf, worldOf } from '../../src/league/saved';
import { setRules } from '../../src/league/world';
import { smallFranchise } from '../league/fixtures';
import { fakePage, type FakeNode } from './fake_dom';

const f = smallFranchise(31), [min, max] = limitsOf('RB', 'weightLb');
const heavy = { RB: { weightLb: { median: 330, p25: 290, p75: 390, min, max } } };
const weight = (s: typeof f): number => { const ids = Object.values(s.rosters).flatMap((r) => [...r.active, ...r.practice, ...r.reserve]).filter((id) => s.players[id]!.position === 'RB'); return ids.reduce((a, id) => a + s.players[id]!.weightLb, 0) / ids.length; };

describe('what reshaping everyone does, in words', () => {
  it('is what applying it does, to the position shaped and no other, and says how to undo it', () => {
    const rows = reshapeEffect(f, heavy), once = reshapePlayers(f, heavy);
    expect(rows.map((r) => r.position)).toEqual(['RB']);
    const w = rows[0]!.moves.find((m) => m.measure === 'weightLb')!;
    expect(w.before).toBeCloseTo(weight(f), 6);
    expect(w.after).toBeCloseTo(weight(once), 6);
    expect(weight(reshapePlayers(once, heavy))).toBe(weight(once));
    expect(reshapeWords(rows, true)[1]).toBe(`${rows[0]!.players} RBs, on average: ${Math.round(w.before)} lb → ${Math.round(w.after)} lb.`);
    expect(reshapeWords(rows, true)[0]).toContain('undo');
  });
  it('says when who had been reshaped is a guess, and when picks already made take the shapes too', () => {
    expect(reshapeWords(reshapeEffect(f, heavy), true, { guessed: true })).toContain(GUESSED);
    expect(reshapeWords(reshapeEffect(f, heavy), true)).not.toContain(GUESSED);
    const picking = { ...f, extra: { ...f.extra, seasonDraft: { year: f.clock.year, picks: [{}], done: false } } };
    expect(stayWords(shapeArrivals(picking, heavy))).toContain('already picked');
    expect(stayWords(shapeArrivals(f, heavy))).toBe('Everyone already in the league stays as he is.');
  });
  it('says so when nobody would change', () => {
    expect(reshapeEffect(f, { RB: { weightLb: standardDist('RB', 'weightLb') } })).toEqual([]);
    expect(reshapeWords([], false)[0]).toContain('nobody would change');
  });
});

describe('when shapes show up, in words', () => {
  it('names the men and the draft that brings them', () => {
    expect(arrivalWords(shapeArrivals(f, heavy), heavy)).toBe(`Your first 330 lb running backs arrive in the ${f.clock.year} draft.`);
    expect(arrivalWords(shapeArrivals(f, {}), {})).toBeNull();
    const s = startFranchise(5, 'pre_draft');
    expect(arrivalWords(shapeArrivals(s, heavy, true), heavy)).toBe(`Your first 330 lb running backs are in this draft (${draftOf(s)!.year}).`);
    expect(arrivalWords(shapeArrivals(reshapePlayers(f, heavy), heavy), heavy)).toMatch(/already, on \d+ RBs/);
    expect(shapedMen('RB', { RB: { athletic: { ...standardDist('RB', 'athletic'), median: 90 } } })).toBe('reshaped running backs');
  });
});

let page: ReturnType<typeof fakePage>;
beforeAll(() => { page = fakePage(); });
afterAll(() => page.restore());
beforeEach(() => page.app.replaceChildren());

describe('the box', () => {
  const mount = (ctx: Omit<SandboxContext, 'onBack'>): void => { mountSandbox(page.app as unknown as HTMLElement, { onBack: () => {}, tab: 'presets', ...ctx }); };
  const giants = (): void => { page.app.byClass('sb-preset')[SANDBOX_PRESETS.findIndex((p) => p.id === 'giants')]!.button('Use this').click(); };
  const box = (): FakeNode => page.app.byClass('sb-check')[0]!.children[0]!;
  const wait = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));

  it('in a league is unticked, and applying changes nobody already there', async () => {
    let s: FranchiseState = f;
    mount({ state: () => s, save: (n) => { s = n; } });
    giants();
    expect(box().checked).toBe(false);
    expect(page.app.byClass('sb-when')[0]!.textContent).toContain(`arrive in the ${f.clock.year} draft`);
    page.app.button('Apply from the next game').click();
    await wait();
    expect(s.extra?.['sandbox']).toBeDefined();
    expect(weight(s)).toBe(weight(f));
  });

  it('in a new franchise is unticked too: only its first draft class changes; ticked, everyone does, and unticked again, nobody', async () => {
    const s0 = startFranchise(5, 'pre_draft');
    let s = s0;
    openLeagueSetup(s0, { save: async (n) => { s = n; }, onDone: () => {}, onLeave: () => {} });
    page.app.button('Open the rules').click();
    page.app.byClass('ui-tab').find((t) => t.textContent === 'Presets')!.click();
    giants();
    expect(box().checked).toBe(false);
    page.app.button('Apply from season 1').click();
    await wait();
    expect(weight(s)).toBe(weight(s0));
    box().checked = true; box().fire('change');
    page.app.button('Apply from season 1').click();
    await wait();
    expect(weight(s)).toBeGreaterThan(weight(s0) + 50);
    expect(box().checked).toBe(true);
    box().checked = false; box().fire('change');
    page.app.button('Apply from season 1').click();
    await wait();
    expect(weight(s)).toBe(weight(s0));
  });
});

describe('the bar at the foot of League rules', () => {
  const bar = (s: FranchiseState): string => {
    mountSandbox(page.app as unknown as HTMLElement, { onBack: () => {}, tab: 'players', state: () => s, save: () => {} });
    return page.app.byClass('sb-applybar-txt')[0]!.textContent;
  };
  it('says the rulebook is bent on every tab, and nothing is only when nothing is', () => {
    const w = worldOf(f), ruled = franchiseOf(setRules(w, withRules({}, { downs: 3 })), f.userTeamId);
    expect(bar(f)).toBe('Nothing bent: the standard game');
    expect(bar(ruled)).toBe('1 rulebook change in effect');
    expect(applyBarWords(false, 2, 1)).toBe('2 changes in effect, and 1 in the rulebook');
    expect(applyBarWords(true, 1, 1)).toBe('1 change not applied yet');
  });
});
