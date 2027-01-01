/**
 * Deals ending (docs/decisions/he_has_a_say.md): each man of your team whose deal is up after this season, what he is
 * weighing, what he would ask and what your staff would do, while there is still time to act; and what each man said
 * last summer, with his reasons. With promises on (docs/decisions/your_word.md), what you can promise each of them, what
 * became of the promises you made, and what your team is known for. A sheet from Roster, there only while the switch is on. The facts and the words are
 * the league's (src/league/mind/stay*.ts); this file only lays them out.
 */
import { fullName, type FranchiseState, type Player, type PlayerId, type TeamId } from '../../franchise';
import { apyOf, capHit, capSpace, DEFAULT_CONTRACT_CONFIG, makeContract, minSalary, yearsFor } from '../../franchise/contracts';
import type { Estimate } from '../../franchise/scouting/types';
import type { DealsRoom, DealsRow } from '../../league';
import { withChartInForce } from '../../league/store/charts';
import { rulesToLearn } from '../../league/store/rewind';
import { ifHeGoes } from '../../league/my_moves';
import { dealsRoomFor, dealsSettled, seasonView, summerOf, withDealCall, type DealCall, type SummerCalls } from '../../league/myseason';
import { characterIn } from '../../league/mind/know';
import { answersOf, stayBookOf, type KnownMind, type Range } from '../../league/mind/stay';
import { previewing, type StayPreview } from '../../league/mind/stay_before';
import { BEFORE_NOTE, BEFORE_ODDS, BLIND_NOTE, afterWords, beforeWords, moneyWords, type StayLine } from '../../league/mind/stay_words';
import { PROMISE_KINDS, asSettled, everyoneRemembers, promise, standing, takeBack, teamNames, vowsToTell, whyNot, wordReader, wordRules, type PromiseKind } from '../../league/mind/word';
import { PROMISE_TITLES, nameWords, offerOf, offerWords, runningWords, vowCost, vowWords, type PromiseOffer } from '../../league/mind/word_words';
import { worldOf } from '../../league/saved';
import { learnFirst, type LearnHost } from '../league/learn_first';
import { sheet, toast } from '../kit';
import { el } from '../ui';
import { roomWords } from './moves';
import { ratingWords, spotWords } from './trade';

export const DEALS_WORDS = {
  tool: 'Deals ending',
  title: (year: number): string => `Deals ending after ${year}`,
  wanted: 'Your staff will likely want them back', gone: 'Your staff will likely let them go', last: (year: number): string => `What they said before ${year}`,
  none: 'No deals end this season.', word: 'Your word',
  moved: 'Your season has moved on. Here is how things stand now.', again: 'Running the summer ahead with that in it',
  ask: 'What would he say?', withIt: 'Promised that:', inAnswer: 'It was counted in his answer. If he signed, it holds from next season.',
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
  simming: 'The league is simming: wait for it to stop.',
  wait: 'Running the summer ahead', failed: 'The look ahead couldn’t be worked out.',
};

/** What you know of him, as the range his score is likely in (one sd either side). */
const likely = (e: Estimate): Range => ({ lo: Math.max(0, e.mean - e.sd), hi: Math.min(100, e.mean + e.sd) });
export function knownMind(state: FranchiseState, id: PlayerId): KnownMind {
  const c = characterIn(state, id)?.character;
  return c ? { workEthic: likely(c.workEthic), loyalty: likely(c.loyalty), ambition: likely(c.ambition) } : {};
}

/**
 * Makes a change on the franchise as it stands now, never on the copy the sheet drew: a sim in the background may have
 * finished weeks or seasons since, and a promise worked out for the old one would be given blind. False, and nothing
 * changed, when it has moved on, or it couldn't be kept.
 */
export function editNow(host: DealsEdit, drawn: FranchiseState, make: (now: FranchiseState) => FranchiseState): boolean {
  return host.state() === drawn && host.keep(make(drawn));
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
  /** What he can be promised, and what it does (absent: nothing to promise him). */
  offers?: () => HTMLElement | null;
}

/**
 * `open` the sheet, once the league is ready for it. The season over, its answers come from the real summer, which starts
 * from what the teams have practiced: after a rule change they haven't yet, and working that out inside the sheet froze
 * the page (minutes on a phone), unsaved, again at every promise. So it is learned first, as before the draft room: the
 * page alive, its progress told, and saved. While the season is on, nothing in the sheet needs it.
 */
export function dealsWhenReady(host: LearnHost, team: TeamId, open: () => void, learn: typeof learnFirst = learnFirst): void {
  if (seasonView(host.state(), team).season.champion === null) return open();
  if (host.busy() && rulesToLearn(host.state())) { toast(DEALS_WORDS.simming, 'bad'); return; }
  if (!learn(host, open)) open();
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

  // Your word (docs/decisions/your_word.md): what you can promise a man, and what became of what you did.
  const rules = edit ? wordRules({}) : null;
  /** The promise being read before it is given; runs the summer ahead again once one is. */
  let asking: string | null = null, rerun: () => void = () => {};
  const press = (text: string, onClick: () => void, quiet = false): HTMLElement => el('button', { className: `ds-btn ${quiet ? 'secondary' : 'primary'} dl-btn`, text, onClick });
  const give = (make: (now: FranchiseState) => FranchiseState): void => {
    asking = null;
    // A sim moved it on since the sheet was drawn: a new sheet, for how things stand now.
    if (edit!.state() !== state) { toast(W.moved); sh.close(); openDeals(edit!.state(), team, edit); return; }
    if (!editNow(edit!, state, make)) return draw();
    state = edit!.state();
    rerun();
  };
  /** The franchise with its promises settled if the season has decided them, and who hears what. */
  const heard = () => { const f = asSettled(state, season, rules!), src = { franchise: f, ledger: worldOf(state).ledger, season: season.year }; return { f, src, read: wordReader(src, rules!) }; };
  /** `effect`: what the promise does, for a man read as ranges (`row`), or from his real answer once the season is over. */
  const offers = (id: PlayerId, effect: (kind: PromiseKind) => { title: string; effect: string | null; moves: boolean; words: () => ReturnType<typeof offerWords> }): HTMLElement | null => dealsSettled(state) ? null : el('div', { className: 'dl-offers' }, [el('h4', { text: W.word }), ...PROMISE_KINDS.map((kind) => {
    const key = `${id}|${kind}`, why = whyNot(state, team, id, kind, rules!), box = (...xs: (HTMLElement | null)[]): HTMLElement => el('div', { className: `dl-offer${asking === key ? ' asking' : ''}` }, xs.filter((x): x is HTMLElement => !!x));
    if (why === 'already') return box(el('b', { text: `Promised: ${PROMISE_TITLES[kind]}` }), el('p', { text: 'It is counted above. He hasn’t signed yet, so you can take it back.' }), press('Take it back', () => give((now) => takeBack(now, team, id, kind)), true));
    if (why === 'noSpot') return box(el('b', { text: PROMISE_TITLES[kind] }), el('p', { text: 'You can’t: every spot at his position is promised or locked for another man.' }));
    if (why === 'tooMany') return box(el('b', { text: PROMISE_TITLES[kind] }), el('p', { text: `You have made your ${rules!.maxPerYear} promises this year.` }));
    if (why) return box(el('b', { text: PROMISE_TITLES[kind] }), el('p', { text: 'You can’t promise him this now.' }));
    const x = effect(kind), head = [el('b', { text: x.title }), x.effect ? el('p', { text: x.effect }) : null];
    if (!x.moves) return box(...head);
    if (asking !== key) return box(...head, press(x.effect ? 'Promise it' : W.ask, () => { asking = key; draw(); }, true));
    const w = x.words();
    return box(el('b', { text: w.title }), el('p', { text: w.effect }), el('p', { text: w.believes }), el('p', { text: w.keep }), el('p', { text: w.breaks }), el('div', { className: 'dl-two' }, [press('Give your word', () => give((now) => promise(now, team, id, kind, rules!))), press('Not now', () => { asking = null; draw(); }, true)]));
  })]);
  /** Promises that are running or settled, and what your team is known for. */
  const wordPart = (): HTMLElement | null => {
    if (!rules) return null;
    const { f, src } = heard(), nm = nameWords(teamNames(src, rules)[team]!, rules), said = [...vowsToTell(f, team, season.year, rules)].reverse().map((v) => {
      const now = standing(state, v, season.word, rules), cost = v.state === 'open' && !now.gone ? null : vowCost(now, rules, everyoneRemembers(v, season.year, rules), !!state.players[v.player]), p = state.players[v.player];
      return el('li', { className: 'dl-vow' }, [el('b', { text: p ? fullName(p) : 'A player no longer in the league' }), el('span', { text: `“${PROMISE_TITLES[v.kind].replace('next season', `in ${v.season}`)}”` }), el('span', { text: v.state === 'given' && dealsSettled(state) ? W.inAnswer : vowWords(now, v.state, rules) }), cost ? el('span', { className: 'dl-cost', text: cost }) : null, v.state === 'given' && !dealsSettled(state) ? press('Take it back', () => give((x) => takeBack(x, team, v.player, v.kind)), true) : null].filter((x): x is HTMLElement => !!x));
    });
    return el('section', { className: 'dl-part' }, [el('h3', { text: W.word }), el('p', { className: 'dl-name', text: nm.headline }), el('ul', { className: 'dl-why0' }, nm.lines.map((t) => el('li', { text: t }))), ...(said.length ? [el('ul', { className: 'dl-list' }, said)] : [])]);
  };
  /** His deal ends while a promise to him is still running this season. */
  const running = (id: PlayerId): HTMLElement | null => (rules && vowsToTell(state, team, season.year, rules).some((v) => v.player === id && v.state === 'open') && season.champion === null ? el('p', { text: runningWords(rules) }) : null);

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
  const drawMan = (m: Man, room: Range | null): HTMLElement => row(m.id, m.headline, () => [reasons(m.lines), m.act ? el('p', { className: 'dl-act', text: m.act }) : null, m.staff ? el('p', { text: m.staff }) : null, running(m.id), ...decide(m, room), m.offers?.() ?? null], tagOf(m.id));
  const tiles = (before: string, after: string, bad: boolean): HTMLElement => el('div', { className: 'mv-room' }, [
    el('div', {}, [el('span', { text: W.before(year) }), el('b', { text: before })]), el('div', { className: bad ? 'bad' : '' }, [el('span', { text: W.after }), el('b', { text: after })]),
  ]);

  let open = true, draw: () => void = () => {};
  const sh = sheet(W.title(season.year), () => { open = false; }), ahead = el('div', {}, [el('p', { className: 'ui-note', text: `${W.wait}…` })]);
  const last = book ? part(W.last(book.year), answersOf(state, team).map((a) => { const w = afterWords(a); return row(a.player, w.headline, () => [reasons(w.lines)]); })) : null;
  sh.body.replaceChildren(el('div', { className: 'dl' }, [ahead, ...(last ? [last] : [])]));
  const fill = (...xs: (HTMLElement | null)[]): void => ahead.replaceChildren(...xs.filter((x): x is HTMLElement => !!x));
  /** Said over what is there while it is worked out again. */
  const note = (text: string): void => { for (const c of ahead.children) (c as HTMLElement).inert = true; ahead.replaceChildren(el('p', { className: 'ui-note dl-busy-note', text }), ...ahead.children); };

  /** While there are games to play: ranges, from the summer run ahead many times. */
  const before = (rows: StayPreview[]): void => {
    const all = rows.map((r) => ({ r, w: beforeWords(r) }));
    draw = (): void => {
      const read = rules && heard().read;
      const said = calls(), men = all.map(({ r, w }): Man & { likely: boolean } => {
        const p = state.players[r.player], a = r.odds.asked ?? r.odds.would?.asked, call = said[r.player];
        return {
          id: r.player, headline: w.headline, lines: w.lines, act: w.act, staff: r.odds.asked || !r.odds.would || !edit || r.staff === 'practice' ? w.staff : `${w.staff} ${W.would(r.odds.would.asked && `${moneyWords(r.odds.would.asked.lo)} to ${moneyWords(r.odds.would.asked.hi)}`, r.odds.would.leaves)}`, likely: w.likely,
          hit: p && a ? { lo: firstYear(p, year, a.lo, state.seed), hi: firstYear(p, year, a.hi, state.seed) } : null,
          back: call ? call === 'keep' : w.likely, yours: r.staff !== 'practice',
          // A man the summer lets go or who retires has nothing to weigh, unless you say you want him back.
          ...(read && r.odds.retires < 1 && (call === 'keep' || r.odds.letGo + r.odds.retires < 1) ? { offers: () => offers(r.player, (kind) => {
            const x = read(r.player, team, [kind]), o = offerOf(r, kind, x, knownMind(state, r.player)), words = offerWords(o, r, x, rules!);
            return { title: words.title, effect: words.effect, moves: moves(o), words: () => words };
          }) } : {}),
        };
      });
      const free = capSpace(state, team, year), back = men.filter((m) => m.back && m.hit);
      const room: Range = { lo: free - back.reduce((x, m) => x + m.hit!.hi, 0), hi: free - back.reduce((x, m) => x + m.hit!.lo, 0) };
      const list = (likely: boolean): HTMLElement[] => men.filter((m) => m.likely === likely).map((m) => drawMan(m, room));
      fill(
        el('p', { className: 'ui-note', text: rows.length ? `${BEFORE_NOTE}${rows.some((r) => r.blind) ? ` ${BLIND_NOTE}` : ''}` : W.none }),
        edit && rows.length ? tiles(roomWords(free), between(room.lo, room.hi), room.lo < 0) : null,
        edit && rows.length ? el('p', { className: 'ui-note', text: W.reserve(moneyWords(DEFAULT_CONTRACT_CONFIG.cap * DEFAULT_CONTRACT_CONFIG.resignRoom)) }) : null,
        part(W.wanted, list(true)), wordPart(), part(W.gone, list(false)),
      );
    };
    draw();
  };
  /** The season over: what each man really answers (`dealsRoomFor`), and how it ends with every word as it stands. */
  const after = (ask0: (s: SummerCalls | null) => DealsRoom): void => {
    let ask = ask0, tried: { key: string; ask: (s: SummerCalls | null) => DealsRoom } | null = null;
    // A promise changes what he says: his summer is run up to the deals again with it.
    rerun = (): void => { tried = null; note(`${W.again}…`); setTimeout(() => { if (!open) return; try { ask = dealsRoomFor(state); draw(); } catch (e) { failed(e); } }, 30); };
    draw = (): void => {
      const x = ask(summerOf(state, season.year)), room = { lo: x.room.after, hi: x.room.after };
      const rooms = (id: PlayerId): { goes: number; stays: number | null } => {
        const now = summerOf(state, season.year), word = (call: DealCall): DealsRoom => ask({ year: season.year, team, ...now, deals: { ...now?.deals, [id]: call } }), kept = word('keep');
        return { goes: word('go').room.after, stays: kept.rows.find((y) => y.player === id)?.ends === 'signed' ? kept.room.after : null };
      };
      const men = x.rows.map((r) => ({ r, m: { id: r.player, rooms: () => rooms(r.player), headline: roomHeadline(r), lines: r.answer && r.ends !== 'letGo' ? afterWords(r.answer).lines : [], act: null, staff: staffWords(r.staff), hit: r.contract ? { lo: r.hit, hi: r.hit } : null, back: r.ends === 'signed', yours: r.contract !== null, ...(rules && r.answer ? { offers: () => offers(r.player, (kind) => ({ title: PROMISE_TITLES[kind], effect: null, moves: true, words: () => {
        const key = `${r.player}|${kind}`, base = offerWords({ kind, share: { lo: 0, hi: 0 }, floor: false, least: false }, { facts: { starts: false } } as StayPreview, heard().read(r.player, team, [kind]), rules);
        if (tried?.key !== key) tried = { key, ask: dealsRoomFor(promise(state, team, r.player, kind, rules)) };
        const then = tried.ask(summerOf(state, season.year)).rows.find((y) => y.player === r.player);
        return { ...base, effect: then ? `${W.withIt} ${roomHeadline(then)}.` : base.effect };
      } })) } : {}) } satisfies Man }));
      const list = (signed: boolean): HTMLElement[] => men.filter((y) => (y.r.ends === 'signed') === signed).map((y) => drawMan(y.m, room));
      fill(
        el('p', { className: 'ui-note', text: x.rows.length ? `${W.real}${x.retired.length ? ` ${W.retired(x.retired)}` : ''}` : W.none }),
        x.rows.length ? tiles(roomWords(x.room.before), roomWords(x.room.after), x.room.after < 0) : null,
        x.rows.length ? el('p', { className: 'ui-note', text: W.reserve(moneyWords(x.room.kept)) }) : null,
        part(W.back, list(true)), wordPart(), part(W.leaving, list(false)),
      );
    };
    draw();
  };
  const failed = (e: unknown): void => fill(el('p', { className: 'ui-note', text: `${W.failed} ${e instanceof Error ? e.message : String(e)}` }));
  if (edit && season.champion !== null) { setTimeout(() => { if (!open) return; try { after(dealsRoomFor(state)); } catch (e) { failed(e); } }, 30); return; }
  // A league aged a step, so the sheet is up at once and stays alive; closed, the work stops.
  // Run again after a promise, with it in: only the newest goes on, and what was there stays, untouchable, until it is done.
  let turn = 0;
  const work = (): void => {
    const mine = ++turn, of = state, run = previewing(of, team, season, (id) => knownMind(of, id));
    const step = (): void => { if (!open || mine !== turn) return; try { const x = run.next(); if (x.done) before(x.value); else setTimeout(step); } catch (e) { failed(e); } };
    setTimeout(step);
  };
  rerun = (): void => { note(`${W.again}…`); work(); };
  work();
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

/** Does the promise move his price by anything a person would see? */
const moves = (o: PromiseOffer): boolean => !o.least && (Math.round(o.share.lo) !== 0 || Math.round(o.share.hi) !== 0);
