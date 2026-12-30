/** The "Deals ending" sheet (src/client/franchise/deals.ts): up at once, filled when the look ahead is done, still when it is closed. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEALS_WORDS, openDeals } from '../../src/client/franchise/deals';
import { franchiseOf, newWorld } from '../../src/league';
import { withStayBook, type StayAnswer } from '../../src/league/mind/stay';
import * as before from '../../src/league/mind/stay_before';
import { BEFORE_NOTE } from '../../src/league/mind/stay_words';
import { smallFranchise } from '../league/fixtures';
import { fakePage } from './fake_dom';

const world = newWorld(smallFranchise()), team = world.franchise.league.teams[0]!.id, him = world.franchise.rosters[team]!.active[0]!;
const said: StayAnswer = { player: him, team, outcome: 'signed', market: 10000, asked: 9500, years: 6, points: { years: -5, record: 0, late: 0, job: 0, money: 0, star: 0 } };
const state = withStayBook(franchiseOf(world, team), 2027, [said]);
const host = { state: () => state, edit: () => {} };
let page: ReturnType<typeof fakePage>;
beforeEach(() => { page = fakePage(); vi.useFakeTimers(); });
afterEach(() => { page.restore(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('Deals ending', () => {
  it('shows last summer at once, then the men of this one', () => {
    openDeals(host, team);
    expect(page.body.textContent).toContain(DEALS_WORDS.wait);
    expect(page.body.textContent).toContain('Stayed for $9.5M a season, 5% less than the market');
    vi.runAllTimers();
    expect(page.body.textContent).not.toContain(DEALS_WORDS.wait);
    expect(page.body.textContent).toContain(BEFORE_NOTE);
    expect(page.body.byClass('dl-part').length).toBeGreaterThanOrEqual(2);
  });

  it('closed, the work stops', () => {
    const next = vi.fn(() => ({ done: false as const, value: undefined }));
    vi.spyOn(before, 'previewing').mockReturnValue({ next } as unknown as ReturnType<typeof before.previewing>);
    openDeals(host, team);
    vi.advanceTimersToNextTimer(); vi.advanceTimersToNextTimer();
    const ran = next.mock.calls.length;
    expect(ran).toBeGreaterThan(0);
    page.body.buttons().find((b) => b.textContent === '✕')!.click();
    vi.runAllTimers();
    expect(next.mock.calls.length).toBe(ran);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a step that fails says so instead of waiting for good', () => {
    vi.spyOn(before, 'previewing').mockReturnValue({ next: () => { throw new Error('No roster.'); } } as unknown as ReturnType<typeof before.previewing>);
    openDeals(host, team);
    vi.runAllTimers();
    expect(page.body.textContent).toContain(`${DEALS_WORDS.failed} No roster.`);
  });
});
