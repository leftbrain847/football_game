/**
 * Deals ending (docs/decisions/he_has_a_say.md): each man of your team whose deal is up after this season, what he is
 * weighing, what he would ask and what your staff would do, while there is still time to act; and what each man said
 * last summer, with his reasons. A sheet from Roster, there only while the switch is on. The facts and the words are
 * the league's (src/league/mind/stay*.ts); this file only lays them out.
 */
import { fullName, type FranchiseState, type Player, type PlayerId, type TeamId } from '../../franchise';
import { apyOf, capHit, capSpace, DEFAULT_CONTRACT_CONFIG, makeContract, minSalary, yearsFor } from '../../franchise/contracts';
import type { Estimate } from '../../franchise/scouting/types';
import type { DealsRoom, DealsRow } from '../../league';
import { withChartInForce } from '../../league/store/charts';
import { ifHeGoes } from '../../league/my_moves';
import { dealsRoomFor, dealsSettled, seasonView, summerOf, withDealCall, type DealCall, type SummerCalls } from '../../league/myseason';
import { characterIn } from '../../league/mind/know';
import { answersOf, stayBookOf, type KnownMind, type Range } from '../../league/mind/stay';
import { previewing, type StayPreview } from '../../league/mind/stay_before';
import { BEFORE_NOTE, BEFORE_ODDS, BLIND_NOTE, afterWords, beforeWords, moneyWords, type StayLine } from '../../league/mind/stay_words';
import { sheet } from '../kit';
import { el } from '../ui';
import { roomWords } from './moves';
import { ratingWords, spotWords } from './trade';

export const DEALS_WORDS = {
  tool: 'Deals ending',
  title: (year: number): string => `Deals ending after ${year}`,
  wanted: 'Your staff will likely want them back', gone: 'Your staff will likely let them go', last: (year: number): string => `What they said before ${year}`,
  none: 'No deals end this season.',
  // Your word on each man.
  before: (year: number): string => `Cap room for ${year}, none of them back`, after: 'With everyone wanted back',
  would: (price: string | null, leaves: number): string => (price ? `Asked back by you, he would want ${price} a season${leaves >= BEFORE_ODDS.might ? ', and might leave all the same' : ''}.` : 'Asked back by you, he would likely leave all the same.'),
  goes: (year: number): string => `Cap room for ${year} if he goes`, stays: (_year: number): string => 'If he stays', wont: 'He won’t', likelyNot: 'Not likely',
  without: 'Without him:', nobody: 'Without him, your starters and unit ratings stay as they are.',
  keep: 'Bring him back', go: 'Let him go', tagKeep: 'You want him back', tagGo: 'You let him go',
  kept: 'You pay what he asks when the season is over, if he would stay and it fits. Change your mind until the draft starts.',
  let: 'He becomes a free agent when his deal ends. If your staff wanted him, he won’t sign with you again before the summer after. Change your mind until the draft starts.',
  open: 'You haven’t said, so your staff decides.', settled: 'The draft has started, so this is settled.',
  real: 'The season is over. These are their answers.', back: 'Staying', leaving: 'Leaving',
  retired: (names: readonly string[]): string => `Retired: ${names.join(', ')}.`,
  reserve: (kept: string): string => `Every team must leave ${kept} free here, for its draft class and free agents. The men you ask for come first, the best of them before the rest.`,
  wait: 'Running the summer ahead', failed: 'The look ahead couldn’t be worked out.',
};

/** What you know of him, as the range his score is likely in (one sd either side). */
const likely = (e: Estimate): Range => ({ lo: Math.max(0, e.mean - e.sd), hi: Math.min(100, e.mean + e.sd) });
export function knownMind(state: FranchiseState, id: PlayerId): KnownMind {
  const c = characterIn(state, id)?.character;
  return c ? { workEthic: likely(c.workEthic), loyalty: likely(c.loyalty), ambition: likely(c.ambition) } : {};
}

/** What keeps his word on the men in the sheet. `state`: the franchise as it is now. `keep` false: it couldn't be kept (the league is simming). */
export interface DealsEdit { state: () => FranchiseState; keep: (next: FranchiseState) => boolean }

/** A price a season as next season's cap reads it (a deal's first year is its cheapest). */
const firstYear = (p: Player, year: number, apy: number, seed: number): number => capHit(makeContract(apy, yearsFor(p, year, seed), year, { min: minSalary(p), bonusShare: DEFAULT_CONTRACT_CONFIG.bonusShare, guaranteed: 0 }), year);

/** "$4.1M", "$4.1M to $5.2M". */
const between = (lo: number, hi: number): string => (roomWords(lo) === roomWords(hi) ? roomWords(lo) : `${roomWords(lo)} to ${roomWords(hi)}`);

/** One man in the sheet, whichever way his price was worked out. */
interface Man {
  id: PlayerId;
  headline: string;
  lines: readonly StayLine[];
  act: string | null;
  staff: string;
  /** What he'd count against next season's cap if he is back (null: nobody can say, or he won't be). */
  hit: Range | null;
  /** The season over: next season's room if he goes and if he stays, everyone else settled again round him (null: he won't). */
  rooms?: () => { goes: number; stays: number | null };
  /** Back, as things stand. */
  back: boolean;
  /** The person's word can still move him. */
  yours: boolean;
}

/**
 * `edit`: the person can say who he wants back (src/league/myseason/summer.ts). Without it the sheet only tells.
 */
export function openDeals(state0: FranchiseState, team: TeamId, edit?: DealsEdit): void {
  let state = state0;
  const { season } = seasonView(state, team), book = stayBookOf(state), year = season.year + 1, W = DEALS_WORDS;
  const settled = dealsSettled(state), opened = new Set<PlayerId>();
  const top = (id: PlayerId, headline: string, tag = ''): HTMLElement[] => {
    const p = state.players[id];
    return [el('span', { className: 'dl-pos', text: p?.position ?? '' }), el('span', { className: 'dl-who' }, [el('b', { text: p ? fullName(p) : 'A player no longer in the league' }), ...(tag ? [el('span', { className: 'dl-tag', text: tag })] : []), el('span', { text: headline })])];
  };
  const reasons = (lines: readonly StayLine[]): HTMLElement | null => (lines.length ? el('ul', {}, lines.map((l) => el('li', { text: l.text }))) : null);
  const row = (id: PlayerId, headline: string, inside: () => (HTMLElement | null)[], tag = ''): HTMLElement => {
    // Yours to decide: what is inside (your team without him) is worked out as he is opened. Else only if there is any.
    const has = (): HTMLElement[] => inside().filter((x): x is HTMLElement => !!x), now = !edit || opened.has(id) ? has() : null;
    if (now && !now.length) return el('li', { className: 'dl-row' }, top(id, headline, tag));
    const why = el('div', { className: 'dl-why' }, now ?? []), d = el('details', { className: edit ? 'dl-yours' : '' }, [el('summary', { className: 'dl-row' }, top(id, headline, tag)), why]);
    d.open = opened.has(id);
    let filled = !!now;
    d.addEventListener('toggle', () => { if (d.open) { opened.add(id); if (!filled) { filled = true; why.replaceChildren(...has()); } } else opened.delete(id); });
    return el('li', {}, [d]);
  };
  const part = (title: string, items: HTMLElement[]): HTMLElement | null => (items.length ? el('section', { className: 'dl-part' }, [el('h3', { text: `${title} (${items.length})` }), el('ul', { className: 'dl-list' }, items)]) : null);

  const calls = (): SummerCalls['deals'] => summerOf(state, season.year)?.deals ?? {};
  const say = (id: PlayerId, call: DealCall): void => {
    const now = edit!.state();
    if (!edit!.keep(withDealCall(now, id, summerOf(now, season.year)?.deals[id] === call ? null : call))) return;
    state = edit!.state();
    draw();
  };
  /** Cap room next season without him and with him, what changes on your team, and your word. */
  const decide = (m: Man, room: Range | null): (HTMLElement | null)[] => {
    if (!edit || !state.players[m.id]) return [];
    const call = calls()[m.id], h = m.hit;
    const gone = ifHeGoes(withChartInForce(state, team), team, m.id), moved = [...spotWords(state, gone, ''), ratingWords(gone) ?? ''].filter(Boolean);
    const button = (which: DealCall, text: string): HTMLElement => {
      const b = el('button', { className: `x-chip mv-tab${call === which ? ' on' : ''}`, text, onClick: () => say(m.id, which) });
      b.setAttribute('aria-pressed', String(call === which));
      return b;
    };
    // The room is what is left as things stand: he is in it already when he is coming back.
    const x = m.rooms?.(), exact = (k: number): Range => ({ lo: k, hi: k });
    const without = x ? exact(x.goes) : room && (m.back && h ? { lo: room.lo + h.hi, hi: room.hi + h.lo } : room), withHim = x ? (x.stays === null ? null : exact(x.stays)) : without && h && { lo: without.lo - h.hi, hi: without.hi - h.lo };
    return [
      el('div', { className: 'mv-room' }, [
        el('div', {}, [el('span', { text: W.goes(year) }), el('b', { text: without ? between(without.lo, without.hi) : '' })]),
        el('div', { className: withHim && withHim.lo < 0 ? 'bad' : '' }, [el('span', { text: W.stays(year) }), el('b', { text: withHim ? between(withHim.lo, withHim.hi) : season.champion !== null ? W.wont : W.likelyNot })]),
      ]),
      moved.length ? el('div', {}, [el('p', { text: W.without }), el('ul', {}, moved.map((text) => el('li', { text })))]) : el('p', { text: W.nobody }),
      ...(m.yours && !settled ? [el('div', { className: 'mv-tabs' }, [button('keep', W.keep), button('go', W.go)]), el('p', { className: 'dl-word', text: call === 'keep' ? W.kept : call === 'go' ? W.let : W.open })] : [settled ? el('p', { className: 'dl-word', text: W.settled }) : null]),
    ];
  };
  const tagOf = (id: PlayerId): string => { const c = edit && calls()[id]; return c === 'keep' ? W.tagKeep : c === 'go' ? W.tagGo : ''; };
  const drawMan = (m: Man, room: Range | null): HTMLElement => row(m.id, m.headline, () => [reasons(m.lines), m.act ? el('p', { className: 'dl-act', text: m.act }) : null, m.staff ? el('p', { text: m.staff }) : null, ...decide(m, room)], tagOf(m.id));
  const tiles = (before: string, after: string, bad: boolean): HTMLElement => el('div', { className: 'mv-room' }, [
    el('div', {}, [el('span', { text: W.before(year) }), el('b', { text: before })]), el('div', { className: bad ? 'bad' : '' }, [el('span', { text: W.after }), el('b', { text: after })]),
  ]);

  let open = true, draw: () => void = () => {};
  const sh = sheet(W.title(season.year), () => { open = false; }), ahead = el('div', {}, [el('p', { className: 'ui-note', text: `${W.wait}…` })]);
  const last = book ? part(W.last(book.year), answersOf(state, team).map((a) => { const w = afterWords(a); return row(a.player, w.headline, () => [reasons(w.lines)]); })) : null;
  sh.body.replaceChildren(el('div', { className: 'dl' }, [ahead, ...(last ? [last] : [])]));
  const fill = (...xs: (HTMLElement | null)[]): void => ahead.replaceChildren(...xs.filter((x): x is HTMLElement => !!x));

  /** While there are games to play: ranges, from the summer run ahead many times. */
  const before = (rows: StayPreview[]): void => {
    const all = rows.map((r) => ({ r, w: beforeWords(r) }));
    draw = (): void => {
      const said = calls(), men = all.map(({ r, w }): Man & { likely: boolean } => {
        const p = state.players[r.player], a = r.odds.asked ?? r.odds.would?.asked, call = said[r.player];
        return {
          id: r.player, headline: w.headline, lines: w.lines, act: w.act, staff: r.odds.asked || !r.odds.would || !edit || r.staff === 'practice' ? w.staff : `${w.staff} ${W.would(r.odds.would.asked && `${moneyWords(r.odds.would.asked.lo)} to ${moneyWords(r.odds.would.asked.hi)}`, r.odds.would.leaves)}`, likely: w.likely,
          hit: p && a ? { lo: firstYear(p, year, a.lo, state.seed), hi: firstYear(p, year, a.hi, state.seed) } : null,
          back: call ? call === 'keep' : w.likely, yours: r.staff !== 'practice',
        };
      });
      const free = capSpace(state, team, year), back = men.filter((m) => m.back && m.hit);
      const room: Range = { lo: free - back.reduce((x, m) => x + m.hit!.hi, 0), hi: free - back.reduce((x, m) => x + m.hit!.lo, 0) };
      const list = (likely: boolean): HTMLElement[] => men.filter((m) => m.likely === likely).map((m) => drawMan(m, room));
      fill(
        el('p', { className: 'ui-note', text: rows.length ? `${BEFORE_NOTE}${rows.some((r) => r.blind) ? ` ${BLIND_NOTE}` : ''}` : W.none }),
        edit && rows.length ? tiles(roomWords(free), between(room.lo, room.hi), room.lo < 0) : null,
        edit && rows.length ? el('p', { className: 'ui-note', text: W.reserve(moneyWords(DEFAULT_CONTRACT_CONFIG.cap * DEFAULT_CONTRACT_CONFIG.resignRoom)) }) : null,
        part(W.wanted, list(true)), part(W.gone, list(false)),
      );
    };
    draw();
  };
  /** The season over: what each man really answers (`dealsRoomFor`), and how it ends with every word as it stands. */
  const after = (ask: (s: SummerCalls | null) => DealsRoom): void => {
    draw = (): void => {
      const x = ask(summerOf(state, season.year)), room = { lo: x.room.after, hi: x.room.after };
      const rooms = (id: PlayerId): { goes: number; stays: number | null } => {
        const now = summerOf(state, season.year), word = (call: DealCall): DealsRoom => ask({ year: season.year, team, ...now, deals: { ...now?.deals, [id]: call } }), kept = word('keep');
        return { goes: word('go').room.after, stays: kept.rows.find((y) => y.player === id)?.ends === 'signed' ? kept.room.after : null };
      };
      const men = x.rows.map((r) => ({ r, m: { id: r.player, rooms: () => rooms(r.player), headline: roomHeadline(r), lines: r.answer && r.ends !== 'letGo' ? afterWords(r.answer).lines : [], act: null, staff: staffWords(r.staff), hit: r.contract ? { lo: r.hit, hi: r.hit } : null, back: r.ends === 'signed', yours: r.contract !== null } satisfies Man }));
      const list = (signed: boolean): HTMLElement[] => men.filter((y) => (y.r.ends === 'signed') === signed).map((y) => drawMan(y.m, room));
      fill(
        el('p', { className: 'ui-note', text: x.rows.length ? `${W.real}${x.retired.length ? ` ${W.retired(x.retired)}` : ''}` : W.none }),
        x.rows.length ? tiles(roomWords(x.room.before), roomWords(x.room.after), x.room.after < 0) : null,
        x.rows.length ? el('p', { className: 'ui-note', text: W.reserve(moneyWords(x.room.kept)) }) : null,
        part(W.back, list(true)), part(W.leaving, list(false)),
      );
    };
    draw();
  };
  const failed = (e: unknown): void => fill(el('p', { className: 'ui-note', text: `${W.failed} ${e instanceof Error ? e.message : String(e)}` }));
  if (edit && season.champion !== null) { setTimeout(() => { if (!open) return; try { after(dealsRoomFor(state)); } catch (e) { failed(e); } }, 30); return; }
  // A league aged a step, so the sheet is up at once and stays alive; closed, the work stops.
  const run = previewing(state, team, season, (id) => knownMind(state, id));
  const step = (): void => { if (!open) return; try { const x = run.next(); if (x.done) before(x.value); else setTimeout(step); } catch (e) { failed(e); } };
  setTimeout(step);
}

/** Why the staff would or wouldn't have him, once it is this summer's own test. */
const staffWords = (s: DealsRow['staff']): string => ({
  wants: 'Your staff wants him back.',
  tooOld: `Your staff lets men go once they are past ${DEFAULT_CONTRACT_CONFIG.resignMaxAge}.`,
  notGoodEnough: `Your staff would let him go: it keeps men better than ${Math.round(DEFAULT_CONTRACT_CONFIG.resignPct * 100)}% of the league at their position.`,
}[s]);

/** What he says now, and how it ends. */
export function roomHeadline(r: DealsRow): string {
  if (!r.contract) return 'Won’t stay at any price a team would pay';
  const price = `${moneyWords(apyOf(r.contract))} a season for ${r.contract.salaries.length} season${r.contract.salaries.length === 1 ? '' : 's'}`;
  return r.ends === 'signed' ? `Stays for ${price}` : r.ends === 'noRoom' ? `Would stay for ${price}, and there is no room for it` : `Let go. He would stay for ${price}`;
}
