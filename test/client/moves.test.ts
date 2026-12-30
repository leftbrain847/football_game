/** Sign or cut (src/client/franchise/moves.ts) and your word on Deals ending (deals.ts): what each says before you do it, and that it does that. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { capSpace } from '../../src/franchise/contracts';
import { overall, releasePlayer, whereIs, type FranchiseState } from '../../src/franchise';
import { DEALS_WORDS, openDeals, roomHeadline } from '../../src/client/franchise/deals';
import { MOVES_WORDS, openMoves, openMoveSheet, roomWords, whyNot, type MovesHost } from '../../src/client/franchise/moves';
import { franchiseOf, newSeason, newWorld } from '../../src/league';
import { checkMove } from '../../src/league/my_moves';
import { dealsRoomOf, summerOf, withDealCall } from '../../src/league/myseason';
import { CHECKPOINT_KEY } from '../../src/league/store/rewind';
import { smallFranchise } from '../league/fixtures';
import { fakePage, type FakeNode } from './fake_dom';

const world = newWorld(smallFranchise()), team = world.franchise.league.teams[0]!.id, other = world.franchise.league.teams[1]!.id;
const start = franchiseOf(world, team), year = start.clock.year;
const best = (s: FranchiseState, t: string, pos: string): string => s.rosters[t]!.active.filter((id) => s.players[id]!.position === pos).sort((a, b) => overall(s.players[b]!) - overall(s.players[a]!))[0]!;
const free = best(start, other, 'WR'), base = ((): FranchiseState => { const s = releasePlayer(start, free); return { ...s, players: { ...s.players, [free]: { ...s.players[free]!, contract: null } } }; })();

let page: ReturnType<typeof fakePage>, state: FranchiseState, kept: number, busy: boolean;
const host: MovesHost = { team, state: () => state, keep: (next) => { if (busy) return false; state = next; kept++; return true; } };
const sheets = (): FakeNode[] => page.body.byClass('ui-sheet');
beforeEach(() => { page = fakePage(); vi.useFakeTimers(); state = base; kept = 0; busy = false; });
afterEach(() => { page.restore(); vi.useRealTimers(); });

describe('one move, before you make it', () => {
  it('signing with a full roster: his price, who goes, the room before and after; then exactly that', () => {
    openMoveSheet(host, { kind: 'sign', player: free });
    const text = page.body.textContent, before = capSpace(base, team, year);
    expect(text).toContain('Someone has to go');
    expect(text).toContain(`${MOVES_WORDS.now}${roomWords(before)}`);
    expect(text).toContain(MOVES_WORDS.yours);
    const after = page.body.byClass('mv-room')[0]!.children[1]!.textContent;
    page.body.byClass('mv-do')[0]!.click();
    expect(kept).toBe(1);
    expect(whereIs(state, free)?.teamId).toBe(team);
    expect(after).toBe(`${MOVES_WORDS.after}${roomWords(capSpace(state, team, year))}`);
    expect(sheets()).toHaveLength(0);
  });

  it('a cut that can’t be made says why and has nothing to press', () => {
    const k = best(base, team, 'K');
    openMoveSheet(host, { kind: 'cut', player: k });
    expect(page.body.textContent).toContain(whyNot(checkMove(base, team, { kind: 'cut', player: k })));
    expect(page.body.byClass('mv-do')[0]!.disabled).toBe(true);
  });

  it('while the league sims nothing is kept and the sheet stays', () => {
    openMoveSheet(host, { kind: 'cut', player: best(base, team, 'WR') });
    busy = true;
    page.body.byClass('mv-do')[0]!.click();
    expect(state).toBe(base);
    expect(sheets()).toHaveLength(1);
  });
});

describe('the lists', () => {
  it('a man cut from yours is gone from it at once, and the page under it is told', () => {
    const closed = vi.fn(), id = [...base.rosters[team]!.active].sort((a, b) => overall(base.players[b]!) - overall(base.players[a]!)).find((x) => checkMove(base, team, { kind: 'cut', player: x }).ok)!, name = `${base.players[id]!.firstName} ${base.players[id]!.lastName}`;
    openMoves(host, closed);
    page.body.button(MOVES_WORDS.mine).click();
    page.body.byClass('mv-row').find((r) => r.textContent.includes(name))!.click();
    page.body.byClass('mv-do')[0]!.click();
    expect(page.body.byClass('mv-row').some((r) => r.textContent.includes(name))).toBe(false);
    page.body.button('✕').click();
    expect(closed).toHaveBeenCalledWith(true);
  });
});

describe('your word on Deals ending', () => {
  const over = (): FranchiseState => ({ ...base, extra: { ...base.extra, [CHECKPOINT_KEY]: { kind: 'year-checkpoint', v: 1, year, week: 5, season: { ...newSeason(base), week: 5, champion: other }, check: 0 } } });

  it('the season over: real answers; Let him go is kept, shown and taken back by a second tap', () => {
    state = over();
    openDeals(state, team, { state: () => state, keep: host.keep });
    vi.runAllTimers();
    expect(page.body.textContent).toContain(DEALS_WORDS.real);
    const rows = page.body.all().filter((n) => n.tagName === 'details'), room = page.body.byClass('mv-room')[0]!.textContent;
    const first = rows[0]! as FakeNode & { open: boolean };
    first.open = true; first.fire('toggle');
    // The rooms shown for him are what the summer comes to each way.
    const tiles = first.byClass('mv-room')[0]!.children.map((c) => c.textContent), id = dealsRoomOf(state).rows.find((r) => first.textContent.includes(base.players[r.player]!.lastName))!.player;
    const roomIf = (call: 'keep' | 'go'): string => roomWords(dealsRoomOf(withDealCall(state, id, call)).room.after);
    expect(tiles[0]).toContain(roomIf('go'));
    if (dealsRoomOf(withDealCall(state, id, 'keep')).rows.find((r) => r.player === id)!.ends === 'signed') expect(tiles[1]).toContain(roomIf('keep'));
    first.button(DEALS_WORDS.go).click();
    const said = summerOf(state, year)!.deals;
    expect(Object.values(said)).toEqual(['go']);
    expect(page.body.textContent).toContain(DEALS_WORDS.tagGo);
    expect(page.body.byClass('mv-room')[0]!.textContent).not.toBe(room);
    page.body.buttons().find((b) => b.textContent === DEALS_WORDS.go && b.attrs['aria-pressed'] === 'true')!.click();
    expect(summerOf(state, year)).toBeNull();
    expect(page.body.byClass('mv-room')[0]!.textContent).toBe(room);
  });

  it('a practice squad man whose deal is up: nothing to cut, and nothing said of what it would cost', () => {
    const s = over(), id = s.rosters[team]!.active[0]!, p = s.players[id]!;
    state = { ...s, players: { ...s.players, [id]: { ...p, contract: { startYear: year, salaries: [250], signingBonus: 0, guaranteed: 0 } } }, rosters: { ...s.rosters, [team]: { ...s.rosters[team]!, active: s.rosters[team]!.active.slice(1), practice: [id] } } };
    openMoveSheet(host, { kind: 'cut', player: id });
    expect(page.body.textContent).toContain('nothing to cut');
    expect(page.body.textContent).not.toContain('What it costs');
  });

  it('says plainly how each one ends', () => {
    const contract = { startYear: year, salaries: [1000, 1000], signingBonus: 0, guaranteed: 0 }, row = { player: 'x', staff: 'wants' as const, answer: null, hit: 1000, call: null };
    expect(roomHeadline({ ...row, contract, ends: 'signed' })).toBe('Stays for $1.0M a season for 2 seasons');
    expect(roomHeadline({ ...row, contract, ends: 'noRoom' })).toContain('no room');
    expect(roomHeadline({ ...row, contract, ends: 'letGo' })).toContain('Let go');
    expect(roomHeadline({ ...row, contract: null, ends: 'left' })).toContain('Won’t stay');
  });
});
