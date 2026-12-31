/** The summer's pages (src/client/franchise/desk.ts): what a tick hands back, and that a page can always be left. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FranchiseState } from '../../src/franchise';
import { capSpace } from '../../src/franchise/contracts';
import { franchiseOf, newWorld, type DealsRoom } from '../../src/league';
import type { SummerAsk, SummerMove } from '../../src/league/decide';
import { newSimJob, SIM_JOB, type SimHost } from '../../src/client/league/job';
import { decidesOf, STAFF_DECIDES, withDecides } from '../../src/league/decide';
import { DECIDES_WORDS, openDecides } from '../../src/client/franchise/decides';
import { askCuts, askDeals, askSigns, askTrades, DESK_WORDS, type DeskHost } from '../../src/client/franchise/desk';
import { smallFranchise } from '../league/fixtures';
import { fakePage, type FakeNode } from './fake_dom';

const world = newWorld(smallFranchise()), [team, other] = world.franchise.league.teams.map((t) => t.id) as [string, string], whole = franchiseOf(world, team), last = world.franchise.league.teams.at(-1)!.id;
/** The league with a dozen of the last team's men on no team: someone to sign. */
const state: FranchiseState = { ...whole, rosters: { ...whole.rosters, [last]: { ...whole.rosters[last]!, active: whole.rosters[last]!.active.slice(12) } } }, year = state.clock.year;
const mine = state.rosters[team]!.active, host: DeskHost = { kicker: '', onBack: () => {}, staffRest: () => {} };
const free = Object.keys(state.players).filter((id) => !Object.values(state.rosters).some((r) => [...r.active, ...r.practice, ...r.reserve].includes(id)));
let page: ReturnType<typeof fakePage>;
beforeEach(() => { page = fakePage(); (globalThis as unknown as { window: { scrollTo: () => void } }).window.scrollTo = () => {}; });
afterEach(() => { page.restore(); vi.restoreAllMocks(); });
const go = (): FakeNode => page.body.byClass('dk-bar')[0]!.buttons()[0]!;
/** Tick or untick a man. */
const tick = (id: string, on = true): void => { const b = page.body.all().find((x) => x.tagName === 'input' && x.dataset['key'] === id)!; b.checked = on; b.fire('change'); };
const on = (id: string): boolean => page.body.all().find((x) => x.tagName === 'input' && x.dataset['key'] === id)!.checked;
const ask = (x: Partial<SummerAsk>, s: FranchiseState = state): SummerAsk => ({ step: 'sign', year, team, ideas: [], state: s, ...x });

describe('your summer, a page at a time', () => {
  const room = (before: number, hits: number[]): DealsRoom => ({ year, retired: [], room: { before, after: 0, kept: 1000 }, rows: hits.map((hit, i) => ({ player: mine[i]!, staff: 'wants', answer: null, contract: hit ? { startYear: year, salaries: [hit], guaranteed: 0, signingBonus: 0 } : null, hit, call: null, ends: hit ? 'signed' : 'left' })) });

  it('deals: the staff’s are ticked on Ask me and none on Me; a man who leaves can’t be ticked; too dear stops you', () => {
    const got: string[][] = [], done = (k: ReadonlySet<string>): void => void got.push([...k]);
    askDeals(host, state, room(6000, [3000, 2000, 0]), 'ask', done);
    expect([on(mine[0]!), on(mine[1]!), on(mine[2]!)]).toEqual([true, true, false]);
    expect(page.body.all().find((x) => x.dataset['key'] === mine[2])!.disabled).toBe(true);
    tick(mine[1]!, false);
    go().click();
    expect(got).toEqual([[mine[0]]]);
    askDeals(host, state, room(3500, [3000, 2000, 0]), 'me', done);
    expect(on(mine[0]!)).toBe(false);
    tick(mine[0]!);
    expect(go().disabled).toBe(true);
    // Nobody ticked: always a way on, however little room there is.
    askDeals(host, state, room(-5000, [3000]), 'me', done);
    expect(go().disabled).toBe(false);
  });

  it('cuts: held until enough are ticked; the staff’s own word on where a man goes comes back as it was', () => {
    const many: FranchiseState = { ...state, rosters: { ...state.rosters, [team]: { ...state.rosters[team]!, active: [...mine, ...free].slice(0, 55), practice: [] } } };
    const ids = many.rosters[team]!.active, ideas: SummerMove[] = [{ kind: 'cut', player: ids[54]! }, { kind: 'cut', player: ids[53]!, to: 'practice' }], got: SummerMove[][] = [];
    if (many.players[ids[53]!]!.experience > 2) many.players = { ...many.players, [ids[53]!]: { ...many.players[ids[53]!]!, experience: 0 } };
    askCuts(host, ask({ step: 'roster', ideas }, many), 'ask', (m) => got.push(m));
    expect(go().disabled).toBe(false);
    tick(ids[54]!, false);
    expect(go().disabled).toBe(true);
    tick(ids[54]!);
    go().click();
    expect(got[0]).toEqual(expect.arrayContaining(ideas));
    expect(got[0]!.length).toBe(2);
    // A second tap while it is saved does nothing.
    expect(go().disabled).toBe(true);
  });

  it('signings: a man signed and then cut for another goes with him, both ways; a full roster asks who makes room', () => {
    const [a, b] = free as [string, string], full: FranchiseState = { ...state, rosters: { ...state.rosters, [team]: { ...state.rosters[team]!, active: [...mine, ...free.slice(2)].slice(0, 53) } } };
    const ideas: SummerMove[] = [{ kind: 'sign', player: a, list: 'active', cut: full.rosters[team]!.active[0]!, turn: 0 }, { kind: 'sign', player: b, list: 'active', cut: a, turn: 1 }];
    const market = { deal: () => ({ startYear: year, salaries: [1000], guaranteed: 0, signingBonus: 0 }), left: new Set<string>() }, got: SummerMove[][] = [];
    askSigns(host, ask({ ideas, market }, full), 'ask', (m) => got.push(m));
    tick(a, false);
    expect(on(b)).toBe(false);
    tick(b);
    expect(on(a)).toBe(true);
    go().click();
    expect(got[0]).toEqual(ideas);
    askSigns(host, ask({ market }, full), 'me', (m) => got.push(m));
    tick(a);
    expect(page.body.byClass('dk-extra').length).toBe(1);
    go().click();
    const own = got[1]![0] as Extract<SummerMove, { kind: 'sign' }>;
    expect(own).toMatchObject({ kind: 'sign', player: a, list: 'active' });
    expect(full.rosters[team]!.active).toContain(own.cut);
    expect(own.turn).toBeUndefined();
  });

  it('signings: a price past the cap stops you, but not where the team is short and he signs for the minimum', () => {
    const p = free.find((id) => state.players[id]!.position !== 'K')!, kicker = { ...state.players[free.find((id) => id !== p)!]!, position: 'K' as const }, dear = capSpace(state, team, year) + 5000;
    const s: FranchiseState = { ...state, players: { ...state.players, [kicker.id]: kicker }, rosters: { ...state.rosters, [team]: { ...state.rosters[team]!, active: mine.filter((id) => state.players[id]!.position !== 'K').slice(0, 50) } } };
    const market = { deal: (_id: string, minimum?: boolean) => ({ startYear: year, salaries: [minimum ? 800 : dear + 1e6], guaranteed: 0, signingBonus: 0 }), left: new Set<string>() };
    askSigns(host, ask({ market }, s), 'me', () => {});
    tick(p);
    expect(go().disabled).toBe(true);
    tick(p, false);
    tick(kicker.id);
    expect(go().disabled).toBe(false);
  });

  it('trades: only the ones on Yes', () => {
    const t = (i: number): SummerMove => ({ kind: 'trade', turn: `0:${i}`, sides: { teamId: team, otherTeamId: other, gives: [{ kind: 'player', playerId: mine[i]! }], gets: [{ kind: 'player', playerId: state.rosters[other]!.active[i]! }] } }), got: SummerMove[][] = [];
    askTrades(host, ask({ step: 'trade', ideas: [t(0), t(1)] }), (m) => got.push(m));
    page.body.buttons().filter((b) => b.textContent === 'No')[0]!.click();
    go().click();
    expect(got).toEqual([[t(1)]]);
    expect(page.body.button(DESK_WORDS.staffRest)).toBeDefined();
  });

  it('Who decides: a row for each, saved at the tap; the question about several seasons only when something would wait', () => {
    let s: FranchiseState = withDecides(state, { team, who: { ...STAFF_DECIDES }, simming: 'stop' });
    openDecides({ state: () => s, save: (n) => { s = n; return true; }, onBack: () => {}, kicker: '' });
    const seg = page.body.buttons().filter((b) => b.textContent === 'Me');
    expect(seg.length).toBe(6);
    expect(page.body.textContent).not.toContain(DECIDES_WORDS.many);
    seg[3]!.click();
    expect(decidesOf(s).who).toEqual({ ...STAFF_DECIDES, trade: 'me' });
    page.body.button('Staff answers').click();
    expect(decidesOf(s)).toMatchObject({ simming: 'staff', who: { ...STAFF_DECIDES, trade: 'me' } });
  });
});

describe('a run of several seasons that stops for a summer', () => {
  it('knows how many it has left, after a reload too, until the next run starts', async () => {
    const m = new Map<string, string>(), storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    const h: SimHost = { world: 'w', state: () => state, save: async () => {} };
    const env = { storage, now: () => 0, options: async () => ({}), sim: () => ({ stop: () => {}, running: false, done: Promise.resolve({ seasons: 0, stopped: false, paused: 'summer' as const }) }) };
    const job = newSimJob(env as unknown as Parameters<typeof newSimJob>[0]);
    job.start(h, 10, { year, team, draft: true, summers: true });
    await job.settled();
    expect(job.left('w', state)).toBe(10);
    expect(newSimJob(env as unknown as Parameters<typeof newSimJob>[0]).left('w', state)).toBe(10);
    expect(job.left('another', state)).toBe(0);
    expect(m.get(SIM_JOB.pendingKey)).toBeUndefined();
    const after = newSimJob({ ...env, sim: () => ({ stop: () => {}, running: false, done: Promise.resolve({ seasons: 0, stopped: true }) }) } as unknown as Parameters<typeof newSimJob>[0]);
    after.start(h, 1);
    await after.settled();
    expect(after.left('w', state)).toBe(0);
  });
});
