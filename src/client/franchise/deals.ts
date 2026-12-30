/**
 * Deals ending (docs/decisions/he_has_a_say.md): each man of your team whose deal is up after this season, what he is
 * weighing, what he would ask and what your staff would do, while there is still time to act; and what each man said
 * last summer, with his reasons. With promises on (docs/decisions/your_word.md), what you can promise each of them, what
 * became of the promises you made, and what your team is known for. A sheet from Roster, there only while the switch is on. The facts and the words are
 * the league's (src/league/mind/stay*.ts); this file only lays them out.
 */
import { fullName, type FranchiseState, type PlayerId, type TeamId } from '../../franchise';
import type { Estimate } from '../../franchise/scouting/types';
import { seasonView } from '../../league/myseason';
import { characterIn } from '../../league/mind/know';
import { answersOf, stayBookOf, type KnownMind, type Range } from '../../league/mind/stay';
import { stayPreview, type StayPreview } from '../../league/mind/stay_before';
import { BEFORE_NOTE, afterWords, beforeWords, type StayLine } from '../../league/mind/stay_words';
import { PROMISE_KINDS, asSettled, everyoneRemembers, promise, standing, takeBack, teamNames, vowsToTell, whyNot, wordReader, wordRules } from '../../league/mind/word';
import { PROMISE_TITLES, nameWords, offerOf, offerWords, runningWords, vowCost, vowWords, type PromiseOffer } from '../../league/mind/word_words';
import { worldOf } from '../../league/saved';
import { sheet, toast } from '../kit';
import { el } from '../ui';

export const DEALS_WORDS = {
  tool: 'Deals ending',
  title: (year: number): string => `Deals ending after ${year}`,
  wanted: 'Your staff wants them back', gone: 'Will be let go', last: (year: number): string => `What they said before ${year}`,
  none: 'No deals end this season.', word: 'Your word',
  moved: 'Your season has moved on. Here is how things stand now.',
};

/** What you know of him, as the range his score is likely in (one sd either side). */
const likely = (e: Estimate): Range => ({ lo: Math.max(0, e.mean - e.sd), hi: Math.min(100, e.mean + e.sd) });
export function knownMind(state: FranchiseState, id: PlayerId): KnownMind {
  const c = characterIn(state, id)?.character;
  return c ? { loyalty: likely(c.loyalty), ambition: likely(c.ambition) } : {};
}

/** Where the sheet reads the franchise, and hands back a changed one (a running sim may refuse it). */
export interface DealsHost { state: () => FranchiseState; edit: (next: FranchiseState) => void }

/**
 * Makes a change on the franchise as it stands now, never on the copy the sheet drew: a sim in the background may have
 * finished weeks or seasons since, and saving the copy would lose them. False, and nothing changed, when it has moved on.
 */
export function editNow(host: DealsHost, drawn: FranchiseState, make: (now: FranchiseState) => FranchiseState): boolean {
  if (host.state() !== drawn) return false;
  host.edit(make(drawn));
  return true;
}

export function openDeals(host: DealsHost, team: TeamId): void {
  let state = host.state();
  const root = el('div', { className: 'dl' }), open = new Set<PlayerId>(), W = wordRules({});
  /** The promise being read before it is given. */
  let asking: string | null = null;
  const year = seasonView(state, team).season.year;
  let shown: ReturnType<typeof sheet> | null = null;
  const apply = (make: (now: FranchiseState) => FranchiseState): void => {
    asking = null;
    if (!editNow(host, state, make)) toast(DEALS_WORDS.moved);
    draw();
  };
  const button = (text: string, onClick: () => void, quiet = false): HTMLElement => el('button', { className: `ds-btn ${quiet ? 'secondary' : 'primary'} dl-btn`, text, onClick });
  const nameOf = (id: PlayerId): string => { const p = state.players[id]; return p ? fullName(p) : 'A player no longer in the league'; };
  const man = (id: PlayerId, headline: string, inside: (HTMLElement | null)[]): HTMLElement => {
    const body = inside.filter((x): x is HTMLElement => !!x);
    const top = [el('span', { className: 'dl-pos', text: state.players[id]?.position ?? '' }), el('span', { className: 'dl-who' }, [el('b', { text: nameOf(id) }), el('span', { text: headline })])];
    if (!body.length) return el('li', { className: 'dl-row' }, top);
    const d = el('details', {}, [el('summary', { className: 'dl-row' }, top), el('div', { className: 'dl-why' }, body)]);
    d.open = open.has(id);
    d.addEventListener('toggle', () => { if (d.open) open.add(id); else open.delete(id); });
    return el('li', {}, [d]);
  };
  const reasons = (lines: readonly StayLine[]): HTMLElement | null => (lines.length ? el('ul', {}, lines.map((l) => el('li', { text: l.text }))) : null);
  const part = (title: string, items: HTMLElement[]): HTMLElement | null => (items.length ? el('section', { className: 'dl-part' }, [el('h3', { text: title }), el('ul', { className: 'dl-list' }, items)]) : null);
  const counted = (title: string, items: HTMLElement[]): HTMLElement | null => part(`${title} (${items.length})`, items);

  const draw = (): void => {
    state = host.state();
    const { season } = seasonView(state, team);
    // A sim has crossed into another season since: a new sheet for it.
    if (shown && season.year !== year) { shown.close(); openDeals(host, team); return; }
    const known = (id: PlayerId): KnownMind => knownMind(state, id), rows = stayPreview(state, team, season, known);
    const stands = W ? asSettled(state, season, W) : state, src = { franchise: stands, ledger: worldOf(state).ledger, season: season.year }, read = W ? wordReader(src, W) : null, vows = W ? vowsToTell(stands, team, season.year, W) : [];
    /** What you can promise him, each with what it does first; asked again before it is given. */
    const promises = (r: StayPreview): HTMLElement | null => {
      const p = state.players[r.player];
      if (!W || !read || !p) return null;
      const each = PROMISE_KINDS.map((kind) => {
        const key = `${r.player}|${kind}`, why = whyNot(state, team, r.player, kind, W);
        if (why === 'already') return el('div', { className: 'dl-offer' }, [el('b', { text: `Promised: ${PROMISE_TITLES[kind]}` }), el('p', { text: 'It is in his price above. He hasn’t signed yet, so you can take it back.' }), button('Take it back', () => apply((now) => takeBack(now, team, r.player, kind)), true)]);
        const x = read(r.player, team, [kind]), offer = offerOf(r, kind, x, p, known(r.player)), w = offerWords(offer, r, x, W);
        const head = [el('b', { text: w.title }), el('p', { text: w.effect })];
        if (!moves(offer)) return el('div', { className: 'dl-offer' }, head);
        if (why === 'tooMany') return el('div', { className: 'dl-offer' }, [...head, el('p', { text: `You have made your ${W.maxPerYear} promises this year.` })]);
        if (why === 'noSpot') return el('div', { className: 'dl-offer' }, [el('b', { text: w.title }), el('p', { text: 'You can’t: every spot at his position is promised or locked for another man.' })]);
        if (asking !== key) return el('div', { className: 'dl-offer' }, [...head, button('Promise it', () => { asking = key; draw(); }, true)]);
        return el('div', { className: 'dl-offer asking' }, [...head, el('p', { text: w.believes }), el('p', { text: w.keep }), el('p', { text: w.breaks }), el('div', { className: 'dl-two' }, [button('Give your word', () => apply((now) => promise(now, team, r.player, kind, W))), button('Not now', () => { asking = null; draw(); }, true)])]);
      });
      return el('div', { className: 'dl-offers' }, [el('h4', { text: 'Your word' }), ...each]);
    };
    const before = (r: StayPreview): HTMLElement => {
      const w = beforeWords(r), wanted = r.staff === 'wants' || r.staff === 'noRoom';
      return man(r.player, w.headline, [reasons(w.lines), w.act ? el('p', { className: 'dl-act', text: w.act }) : null, el('p', { text: w.staff }), W && wanted && vows.some((v) => v.player === r.player && v.state === 'open') ? el('p', { text: runningWords(W) }) : null, wanted ? promises(r) : null]);
    };
    /** Promises that are running or settled, and what your team is known for. */
    const word = (): HTMLElement | null => {
      if (!W) return null;
      const n = nameWords(teamNames(src, W)[team]!, W), said = [...vows].reverse().map((v) => {
        const now = standing(state, v, season.word, W), cost = v.state === 'open' && !now.gone ? null : vowCost(now, W, everyoneRemembers(v, season.year, W), !!state.players[v.player]);
        return el('li', { className: 'dl-vow' }, [el('b', { text: nameOf(v.player) }), el('span', { text: `“${PROMISE_TITLES[v.kind].replace('next season', `in ${v.season}`)}”` }), el('span', { text: vowWords(now, v.state, W) }), cost ? el('span', { className: 'dl-cost', text: cost }) : null, v.state === 'given' ? button('Take it back', () => apply((now) => takeBack(now, team, v.player, v.kind)), true) : null].filter((x): x is HTMLElement => !!x));
      });
      return el('section', { className: 'dl-part' }, [
        el('h3', { text: DEALS_WORDS.word }), el('p', { className: 'dl-name', text: n.headline }), el('ul', { className: 'dl-why0' }, n.lines.map((t) => el('li', { text: t }))),
        ...(said.length ? [el('ul', { className: 'dl-list' }, said)] : []),
      ]);
    };
    const wanted = rows.filter((r) => r.staff === 'wants' || r.staff === 'noRoom'), gone = rows.filter((r) => !wanted.includes(r)), book = stayBookOf(state);
    const said = answersOf(state, team).map((a) => { const w = afterWords(a); return man(a.player, w.headline, [reasons(w.lines)]); });
    const parts = [
      rows.length ? el('p', { className: 'ui-note', text: BEFORE_NOTE }) : el('p', { className: 'ui-note', text: DEALS_WORDS.none }),
      counted(DEALS_WORDS.wanted, wanted.map(before)), word(), counted(DEALS_WORDS.gone, gone.map(before)), book ? counted(DEALS_WORDS.last(book.year), said) : null,
    ];
    root.replaceChildren(...parts.filter((x): x is HTMLElement => !!x));
  };
  draw();
  shown = sheet(DEALS_WORDS.title(year));
  shown.body.replaceChildren(root);
}

/** Does the promise move his price by anything a person would see? */
const moves = (o: PromiseOffer): boolean => Math.round(o.share.lo) !== 0 || Math.round(o.share.hi) !== 0;
