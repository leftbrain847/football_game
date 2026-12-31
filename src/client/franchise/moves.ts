/**
 * Sign and cut (docs/decisions/you_run_the_roster.md): the men you could sign and the ones you have, and one sheet for
 * a move that says what it costs and what it does to your team before you make it. The rules, the price and the outcome
 * are the league's (src/league/my_moves.ts), worked out on a copy: this file only lays them out.
 */
import { CHART_SLOTS, DEFAULT_ROSTER_CONFIG, fullName, overall, POSITION_SPECS, POSITIONS, ageOf, type ChartSlot, type FranchiseState, type PlayerId, type Position, type TeamId } from '../../franchise';
import { contracted } from '../../league';
import { vowsOf, wordRules } from '../../league/mind/word';
import { breakWords } from '../../league/mind/word_words';
import { askingOf, checkMove, wordStands, cutsThatFit, moveYear, type Asking, type MoveCheck, type RosterMove } from '../../league/my_moves';
import { moneyWords } from '../../league/mind/stay_words';
import { capHit, capSpace, DEFAULT_CONTRACT_CONFIG, lastYearOf } from '../../franchise/contracts';
import { sheet, toast } from '../kit';
import { el } from '../ui';
import { ratingWords, spotWords } from './trade';

export interface MovesHost {
  team: TeamId;
  /** The franchise as it is now. */
  state: () => FranchiseState;
  /** Keep the franchise after a move. False: it couldn't be (the league is simming). */
  keep: (next: FranchiseState) => boolean;
}

/** How many men a list shows at first, and adds each time; how long the result stays up (ms). */
export const MOVES_UI = { page: 30, toastMs: 4500 };

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
const at = (p: Position): string => POSITION_SPECS[p].label.toLowerCase();
/** Cap room in words: "$4.2M", "$1.1M over". */
export const roomWords = (k: number): string => (k < 0 ? `${moneyWords(-k)} over` : moneyWords(k));

export const MOVES_WORDS = {
  tool: 'Sign or cut', title: 'Sign or cut',
  free: 'Free agents', mine: 'Your players', every: 'Every position', nobody: 'Nobody here.', more: 'Show more',
  sign: 'Sign him', cut: 'Cut him',
  now: 'Cap room now', after: 'After this',
  yours: 'For your team',
  same: 'Your starters and unit ratings stay as they are.',
  bench: 'He joins as a backup.',
  noSpot: 'Every spot he plays is pinned or locked, so he joins as a backup.',
  // The same words in every place a man is let go: what can't be taken back.
  gone: 'He becomes a free agent, and won’t sign with you again until next summer is over.',
  market: 'The market sets his price. Every team would pay the same.',
  marketName: 'The market sets his price, moved a little by what your team is known for.',
  minimum: 'He doesn’t fit your cap room, but you are short at his position. A team may then go over the cap for a man worth about the minimum, and he signs for that.',
};

/** What letting a man go would break: each promise you gave him that is still running (docs/decisions/your_word.md). */
export function brokenBy(state: FranchiseState, team: TeamId, id: PlayerId): string[] {
  const W = wordRules({}), p = state.players[id];
  return W && p ? vowsOf(wordStands(state)).filter((v) => v.team === team && v.player === id && v.state === 'open').map((v) => breakWords(fullName(p), v, W)) : [];
}

/** Why a move can't be made, in words. */
export function whyNot(c: MoveCheck, over = false): string {
  const R = DEFAULT_ROSTER_CONFIG;
  switch (c.why) {
    case 'draft': return 'The draft is on. Nobody can be signed or cut until it is finished and the new season is open.';
    case 'seasonOver': return 'The season is over. Free agents sign after the draft.';
    case 'notFree': return 'He isn’t a free agent.';
    case 'notYours': return 'He isn’t on your team.';
    case 'left': return 'He chose to leave you this summer. He won’t sign with you again before the next one.';
    case 'letGo': return 'You let him go when his deal ended. He won’t sign with you again before next summer.';
    case 'youCut': return 'You let him go this season. He won’t sign with you again until next summer is over.';
    case 'broke': return 'You broke a promise to him. He won’t sign with you while he remembers it.';
    case 'rosterFull': return `You have ${R.activeMax} players, the most a team can have. Someone has to go first.`;
    case 'noRoom': return `He costs ${moneyWords(-c.room.after)} more than you have room for.`;
    case 'needHim': return `Every team needs at least ${c.at!.min} at ${at(c.at!.position)}. ${over ? 'Nobody can be signed until after the draft, so he stays for now.' : 'Sign another one first, or sign one in his place.'}`;
    case 'dealUp': return 'His deal ends with this season, so there is nothing to cut.';
    case 'costsRoom': return `Cutting him takes ${moneyWords(-c.cut!.saves)} more room in ${c.year} than keeping him, and you don’t have it.`;
    default: return '';
  }
}

/** "left tackle", "slot (H)". */
const spotName = (slot: ChartSlot): string => { const l = CHART_SLOTS[slot].label; return l.charAt(0).toLowerCase() + l.slice(1); };
const short = (state: FranchiseState, id: PlayerId): string => { const p = state.players[id]; return p ? `${p.firstName.slice(0, 1)}. ${p.lastName}` : 'He'; };

/** What a free agent signs for: "$4.2M a season for 3 seasons, through 2031. $5.1M of it is guaranteed." */
export function dealWords(c: MoveCheck): string {
  const d = c.deal!, g = d.contract.guaranteed;
  return `${moneyWords(d.apy)} a season for ${plural(d.years, 'season')}, through ${d.through}.${g > 0 ? ` ${moneyWords(g)} of it is guaranteed: cut him and you still pay it.` : ' None of it is guaranteed.'}`;
}

/** What a cut leaves on the cap. */
export function cutWords(state: FranchiseState, c: MoveCheck): string {
  const x = c.cut!, who = short(state, x.player);
  return x.dead > 0 ? `${who} counts ${moneyWords(x.hit)} in ${c.year}. Cut, ${moneyWords(x.dead)} stays on your cap that season: money already promised to him. After that, nothing.`
    : `${who} counts ${moneyWords(x.hit)} in ${c.year}. Cut, all of it comes off your cap.`;
}

/** What a move does on the field: his spot, who takes over where, and every unit rating that moves. */
export function teamWords(state: FranchiseState, c: MoveCheck, incoming: PlayerId | null): string[] {
  const out: string[] = [], i = c.impact;
  if (!i) return out;
  if (incoming) {
    const s = c.spot;
    if (!s) out.push(MOVES_WORDS.noSpot);
    else {
      if (s.from !== incoming) out.push(s.from ? `His fit at ${spotName(s.slot)} is ${s.toFit}. ${short(state, s.from)}’s is ${s.fromFit}.` : `His fit at ${spotName(s.slot)} is ${s.toFit}. Nobody plays there now.`);
      if (!c.starts) out.push(MOVES_WORDS.bench);
    }
  }
  out.push(...spotWords(state, i, incoming ?? ''));
  if (c.cut) { const pos = state.players[c.cut.player]!.position, n = c.next!.rosters[state.userTeamId ?? '']?.active.filter((id) => state.players[id]!.position === pos).length; if (n !== undefined) out.push(`You would have ${n} at ${at(pos)}.`); }
  out.push(ratingWords(i) ?? MOVES_WORDS.same);
  return out;
}

const line = (text: string, className = ''): HTMLElement => el('p', { className: `mv-line${className ? ` ${className}` : ''}`, text });

/** One move, before you make it. `done`: it was made. */
export function openMoveSheet(h: MovesHost, move0: RosterMove, done: () => void = () => {}): void {
  const signing = move0.kind === 'sign', p = h.state().players[move0.player];
  if (!p) return;
  const s = sheet(`${signing ? 'Sign' : 'Cut'} ${fullName(p)}`), body = el('div', { className: 'mv' });
  let move: RosterMove = move0;
  s.body.replaceChildren(body);
  // Who could make room: only looked for when someone has to go.
  let could: PlayerId[] | null = null;
  const draw = (): void => {
    const state = contracted(h.state());
    let c = checkMove(state, h.team, move);
    if (move.kind === 'sign' && !move.cut && (c.why === 'rosterFull' || c.why === 'noRoom')) {
      could ??= cutsThatFit(state, h.team, move.player);
      if (could.length) { move = { ...move, cut: could[0]! }; c = checkMove(state, h.team, move); }
    }
    const season = c.year === state.clock.year ? '' : ` for ${c.year}`;
    const kids: (HTMLElement | null)[] = [
      line(`${POSITION_SPECS[p.position].label} · ${ageOf(p, state.clock.year)} years old · overall ${overall(p)}`, 'mv-sub'),
      signing && c.deal ? el('section', {}, [el('h3', { text: 'His price' }), line(dealWords(c)), line(c.deal.minimum ? MOVES_WORDS.minimum : wordRules({}) ? MOVES_WORDS.marketName : MOVES_WORDS.market, 'mv-dim')]) : null,
      signing && could?.length ? room(state, could) : null,
      c.cut && c.why !== 'dealUp' && !(signing && !c.ok) ? el('section', {}, [signing ? null : el('h3', { text: 'What it costs' }), line(cutWords(state, c)), line(MOVES_WORDS.gone, 'mv-dim'), ...brokenBy(state, h.team, c.cut.player).map((text) => line(text))].filter((x): x is HTMLElement => !!x)) : null,
      c.why ? line(whyNot(c, c.year !== state.clock.year), 'mv-no') : null,
      c.why && !['rosterFull', 'noRoom', 'needHim', 'costsRoom'].includes(c.why) ? null : el('div', { className: 'mv-room' }, [
        el('div', {}, [el('span', { text: `${MOVES_WORDS.now}${season}` }), el('b', { text: roomWords(c.room.before) })]),
        el('div', { className: c.room.after < 0 ? 'bad' : '' }, [el('span', { text: MOVES_WORDS.after }), el('b', { text: roomWords(c.room.after) })]),
      ]),
      c.ok ? yours(state, c) : null,
      el('div', { className: 'mv-go' }, [go(c)]),
    ];
    body.replaceChildren(...kids.filter((x): x is HTMLElement => !!x));
  };
  /** Someone has to go: who. */
  const room = (state: FranchiseState, ids: readonly PlayerId[]): HTMLElement => {
    const pick = el('select', { className: 'mv-pick' }, ids.map((id) => { const x = state.players[id]!, o = el('option', { text: `${x.position} ${fullName(x)} (${overall(x)})` }); o.value = id; return o; }));
    if (move.kind === 'sign' && move.cut) pick.value = move.cut;
    pick.setAttribute('aria-label', 'Cut to make room');
    pick.addEventListener('change', () => { if (move.kind === 'sign') { move = { ...move, cut: pick.value }; draw(); } });
    const full = (state.rosters[h.team]?.active.length ?? 0) >= DEFAULT_ROSTER_CONFIG.activeMax;
    return el('section', {}, [el('h3', { text: 'Someone has to go' }), line(full ? `You have ${DEFAULT_ROSTER_CONFIG.activeMax} players, the most a team can have.` : 'He doesn’t fit under your cap as it is.', 'mv-dim'), el('label', { className: 'mv-label' }, [el('span', { text: 'Cut' }), pick as unknown as HTMLElement])]);
  };
  const yours = (state: FranchiseState, c: MoveCheck): HTMLElement => {
    const kids: HTMLElement[] = [el('h3', { text: MOVES_WORDS.yours })], spot = c.spot;
    if (move.kind === 'sign' && spot) {
      const box = el('input');
      box.type = 'checkbox';
      box.checked = c.starts;
      box.addEventListener('change', () => { if (move.kind === 'sign') { move = { ...move, start: box.checked }; draw(); } });
      if (spot.from !== move.player) kids.push(el('label', { className: 'mv-start' }, [box, el('span', { text: `Start him at ${spotName(spot.slot)}` })]));
    }
    return el('section', {}, [...kids, el('ul', {}, teamWords(state, c, move.kind === 'sign' ? move.player : null).map((text) => el('li', { text })))]);
  };
  const go = (c: MoveCheck): HTMLButtonElement => {
    const b = el('button', { className: 'ds-btn mv-do', text: signing ? (c.cut && c.ok ? `Sign him and cut ${short(h.state(), c.cut.player)}` : MOVES_WORDS.sign) : MOVES_WORDS.cut, onClick: () => {
      // As the franchise is at the tap, not as the sheet was drawn.
      const now = checkMove(h.state(), h.team, move);
      if (!now.next) { draw(); return; }
      if (!h.keep(now.next)) return;
      s.close();
      const spot = now.spot && now.starts ? ` He starts at ${spotName(now.spot.slot)}.` : '';
      toast(`${signing ? 'Signed' : 'Cut'} ${fullName(p)}.${spot} Cap room: ${roomWords(now.room.after)}.`, 'plain', MOVES_UI.toastMs);
      done();
    } });
    b.disabled = !c.ok;
    return b;
  };
  draw();
}

/** Everyone you could sign, and everyone you could cut. `closed`: the sheet went away; `changed`: a move was made. */
export function openMoves(h: MovesHost, closed: (changed: boolean) => void = () => {}): void {
  let changed = false, tab: 'free' | 'mine' = 'free', pos: Position | '' = '', shown = MOVES_UI.page, prices: ReadonlyMap<PlayerId, Asking> | null = null;
  const s = sheet(MOVES_WORDS.title, () => closed(changed)), body = el('div', { className: 'mv' });
  s.body.replaceChildren(body);
  const act = (move: RosterMove): void => openMoveSheet(h, move, () => { changed = true; prices = null; draw(); });
  const tabs = (): HTMLElement => el('div', { className: 'mv-tabs' }, (['free', 'mine'] as const).map((t) => {
    const b = el('button', { className: `x-chip mv-tab${t === tab ? ' on' : ''}`, text: MOVES_WORDS[t], onClick: () => { tab = t; shown = MOVES_UI.page; draw(); } });
    b.setAttribute('aria-pressed', String(t === tab));
    return b;
  }));
  const draw = (): void => {
    const state = contracted(h.state()), year = moveYear(state), space = capSpace(state, h.team, year), r = state.rosters[h.team]!;
    prices ??= askingOf(state, h.team);
    const all = tab === 'free' ? [...prices.keys()] : [...r.active, ...r.reserve, ...r.practice];
    const rows = all.filter((id) => !pos || state.players[id]!.position === pos).sort((a, b) => overall(state.players[b]!) - overall(state.players[a]!) || (a < b ? -1 : 1));
    const pick = el('select', { className: 'mv-pick' }, [['', MOVES_WORDS.every] as const, ...POSITIONS.map((x) => [x, POSITION_SPECS[x].label] as const)].map(([v, text]) => { const o = el('option', { text }); o.value = v; return o; }));
    pick.value = pos;
    pick.setAttribute('aria-label', 'Position');
    pick.addEventListener('change', () => { pos = pick.value as Position | ''; shown = MOVES_UI.page; draw(); });
    const row = (id: PlayerId): HTMLElement => {
      const p = state.players[id]!, q = prices!.get(id), c = p.contract;
      const cost = tab === 'free' ? (q ? moneyWords(q.apy) : '') : c && lastYearOf(c) >= year ? moneyWords(capHit(c, year)) : 'Deal ending';
      const note = tab === 'free' ? (q?.refuses ? (q.refuses === 'left' ? 'Chose to leave you' : q.refuses === 'broke' ? 'You broke a promise' : 'You let him go') : q && !q.fits ? 'Over your room' : `for ${plural(q?.years ?? 1, 'season')}`) : c && lastYearOf(c) >= year ? (r.practice.includes(id) ? 'Practice squad' : `Through ${lastYearOf(c)}`) : '';
      return el('li', {}, [el('button', { className: 'mv-row', onClick: () => act({ kind: tab === 'free' ? 'sign' : 'cut', player: id }) }, [
        el('span', { className: 'mv-pos', text: p.position }),
        el('span', { className: 'mv-who' }, [el('b', { text: fullName(p) }), el('span', { text: `Overall ${overall(p)} · age ${ageOf(p, state.clock.year)}` })]),
        el('span', { className: `mv-cost${tab === 'free' && q && !q.fits ? ' over' : ''}` }, [el('b', { text: cost }), el('span', { text: note })]),
      ])]);
    };
    body.replaceChildren(...[
      el('div', { className: 'mv-room' }, [
        el('div', { className: space < 0 ? 'bad' : '' }, [el('span', { text: `Cap room${year === state.clock.year ? '' : ` for ${year}`}` }), el('b', { text: roomWords(space) })]),
        el('div', {}, [el('span', { text: 'Players' }), el('b', { text: `${r.active.length} of ${DEFAULT_ROSTER_CONFIG.activeMax}` })]),
      ]),
      tabs(), pick as unknown as HTMLElement,
      rows.length ? el('ul', { className: 'mv-list' }, rows.slice(0, shown).map(row)) : line(MOVES_WORDS.nobody, 'mv-dim'),
      rows.length > shown ? el('button', { className: 'ds-btn secondary', text: `${MOVES_WORDS.more} (${rows.length - shown})`, onClick: () => { shown += MOVES_UI.page; draw(); } }) : null,
      line(tab === 'free' ? `Prices are what each man costs a season. The cap is ${moneyWords(DEFAULT_CONTRACT_CONFIG.cap)} for every team.` : `What each man counts against your ${moneyWords(DEFAULT_CONTRACT_CONFIG.cap)} cap in ${year}.`, 'mv-dim'),
    ].filter((x): x is HTMLElement => !!x));
  };
  draw();
}
