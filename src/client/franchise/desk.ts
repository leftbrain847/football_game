/**
 * Your summer, a question at a time (docs/decisions/who_decides.md): whose deals to renew, and after the draft who is
 * cut, who is signed and which trades go through. Each page lists what your staff would do, ticked, and everyone else
 * you could choose; nothing happens until you go on. What is asked, the prices and what an answer does are the
 * league's (src/league/myseason/waits.ts, src/league/decide): this file lays them out and hands back the ticks.
 */
import { ageOf, DEFAULT_ROSTER_CONFIG, fullName, overall, POSITION_SPECS, POSITIONS, type FranchiseState, type PlayerId, type Position } from '../../franchise';
import { apyOf, capHit, capSpace, contractYears, cutSavings, deadIfCut } from '../../franchise/contracts';
import { practiceOk, type SummerAsk, type SummerMove, type Who } from '../../league/decide';
import type { DealsRoom } from '../../league';
import { teamName } from '../../teams';
import { moneyWords } from '../../league/mind/stay_words';
import { heldMen } from '../../league/mind/word';
import { button, pageHeader } from '../ds/components';
import { appBar, page } from '../kit';
import { el, render } from '../ui';

/** Names shown at first in a list, and added each time. */
export const DESK_UI = { page: 25 };

const R = DEFAULT_ROSTER_CONFIG;
const n = (k: number, one: string, many = `${one}s`): string => `${k} ${k === 1 ? one : many}`;
const money = (k: number): string => (k < 0 ? `${moneyWords(-k)} over` : moneyWords(k));

export const DESK_WORDS = {
  working: ['One moment', 'Working out what comes next.'],
  theirs: 'Your staff would', rest: { deals: 'It would let these go', cut: 'Everyone else', sign: 'Other free agents' },
  more: 'Show more', every: 'Every position',
  leaves: 'He is leaving, whatever you offer',
  staffRest: 'Let my staff do the rest of this summer',
  promised: 'You gave him your word: cutting him breaks it.', broke: 'Won’t sign: you broke a promise to him',
  turn: 'Teams sign in turn, the worst record first, so another team may get to a man you pick before you do.',
};

export interface DeskHost {
  kicker: string;
  onBack: () => void;
  /** The rest of the summer is the staff's. */
  staffRest: () => void;
  /** Its button's words, when it isn't about a whole summer. */
  restWords?: string;
  /** The back button's words, when it doesn't go to Team. */
  backLabel?: string;
}

/** A man you can tick. */
interface Pick { id: PlayerId; sub: string; cost: string; note?: string; can: boolean }

/** A page of ticks: a head, where you stand, the staff's list, the others, and one button that goes on. */
interface PickPage {
  title: string; sub: string;
  state: FranchiseState;
  groups: { title: string; picks: Pick[]; /** A long list: by position, some at a time. */ long?: boolean }[];
  ticked: Set<PlayerId>;
  /** Where the ticks leave you, whether you can go on, and the button's words. */
  now: () => { facts: [string, string, boolean?][]; ok: boolean; go: string; why?: string };
  /** A row's own extra (who goes to make room). */
  extra?: (id: PlayerId, redraw: () => void) => HTMLElement | null;
  /** Ticked: may change other ticks. */
  onTick?: (id: PlayerId, on: boolean) => void;
  foot?: string;
  done: () => void;
}

/** A page is drawn again at every tick: the keyboard stays where it was. */
const focusKey = (): string | undefined => (document.activeElement as HTMLElement | null)?.dataset?.['key'];
const refocus = (root: HTMLElement, key: string | undefined): void => { if (key) for (const x of root.querySelectorAll<HTMLElement>('[data-key]')) if (x.dataset['key'] === key) x.focus({ preventScroll: true }); };
const status = (text: string): HTMLElement => { const p = el('p', { className: 'dk-why', text }); p.setAttribute('role', 'status'); return p; };

function pickPage(h: DeskHost, p: PickPage): void {
  const shown = p.groups.map(() => DESK_UI.page), at = p.groups.map((): Position | '' => ''), body = el('div', { className: 'dk' }), bar = el('div', { className: 'dk-bar' });
  const drawBar = (): void => {
    const x = p.now(), go = button(x.go, () => { if (!p.now().ok) return; go.disabled = true; p.done(); }, 'primary');
    go.disabled = !x.ok;
    bar.replaceChildren(
      el('div', { className: 'dk-facts' }, x.facts.map(([k, v, bad]) => el('div', { className: bad ? 'bad' : '' }, [el('span', { text: k }), el('b', { text: v })]))),
      ...(x.why ? [status(x.why)] : []), go,
    );
  };
  const draw = (): void => {
    const on = focusKey();
    body.replaceChildren(...p.groups.flatMap((g, i) => {
      if (!g.picks.length) return [];
      const rows = g.picks.filter((x) => !at[i] || p.state.players[x.id]!.position === at[i]), cut = g.long ? rows.slice(0, shown[i]) : rows;
      const pos = el('select', { className: 'dk-pos' }, [['', DESK_WORDS.every] as const, ...POSITIONS.map((x) => [x, POSITION_SPECS[x].label] as const)].map(([v, text]) => { const o = el('option', { text }); o.value = v; return o; }));
      pos.value = at[i]!;
      pos.setAttribute('aria-label', 'Position');
      pos.dataset['key'] = `pos${i}`;
      pos.addEventListener('change', () => { at[i] = pos.value as Position | ''; shown[i] = DESK_UI.page; draw(); });
      return [el('section', { className: 'dk-part' }, [
        el('h2', { text: g.title }), ...(g.long ? [pos as unknown as HTMLElement] : []),
        el('ul', { className: 'dk-list' }, cut.map((x) => row(x))),
        ...(g.long && rows.length > cut.length ? [button(`${DESK_WORDS.more} (${rows.length - cut.length})`, () => { shown[i]! += DESK_UI.page; draw(); }, 'quiet')] : []),
      ])];
    }));
    drawBar();
    refocus(body, on);
  };
  const row = (x: Pick): HTMLElement => {
    const man = p.state.players[x.id]!, box = el('input'), on = p.ticked.has(x.id), extra = on ? p.extra?.(x.id, draw) ?? null : null;
    box.type = 'checkbox';
    box.checked = on;
    box.disabled = !x.can;
    box.addEventListener('change', () => { if (box.checked) p.ticked.add(x.id); else p.ticked.delete(x.id); p.onTick?.(x.id, box.checked); draw(); });
    box.dataset['key'] = x.id;
    return el('li', { className: on ? 'on' : '' }, [
      el('label', { className: 'dk-row' }, [
        box, el('span', { className: 'dk-posn', text: man.position }),
        el('span', { className: 'dk-who' }, [el('b', { text: fullName(man) }), el('span', { text: x.sub }), ...(x.note ? [el('span', { className: 'dk-note', text: x.note })] : [])]),
        el('span', { className: 'dk-cost', text: x.cost }),
      ]),
      ...(extra ? [extra] : []),
    ]);
  };
  render(page(appBar({ kicker: h.kicker, title: h.restWords ? '' : 'Your summer', back: { label: h.backLabel ?? 'Back to Team', onClick: h.onBack } }), [
    pageHeader({ title: p.title, sub: p.sub }), body, ...(p.foot ? [el('p', { className: 'ui-note', text: p.foot })] : []),
    button(h.restWords ?? DESK_WORDS.staffRest, h.staffRest, 'quiet', 'dk-rest'), bar,
  ], 'fr dk-page'));
  window.scrollTo(0, 0);
  draw();
}

const line = (s: FranchiseState, id: PlayerId, year: number): string => `Overall ${overall(s.players[id]!)} · age ${ageOf(s.players[id]!, year)}`;
const price = (c: Parameters<typeof apyOf>[0]): string => `${moneyWords(apyOf(c))} a season, ${n(contractYears(c), 'season')}`;
const byOverall = (s: FranchiseState) => (a: PlayerId, b: PlayerId): number => overall(s.players[b]!) - overall(s.players[a]!) || (a < b ? -1 : 1);

/** Whose deals to renew. `done`: the men he keeps. */
export function askDeals(h: DeskHost, state: FranchiseState, room: DealsRoom, who: Who, done: (keep: ReadonlySet<PlayerId>) => void): void {
  const rows = new Map(room.rows.map((r) => [r.player, r])), wants = room.rows.filter((r) => r.staff === 'wants');
  // What he has said about a man already (Deals ending, during the season) stands.
  const ticked = new Set(room.rows.filter((r) => r.contract && (r.call === 'keep' || (who === 'ask' && r.ends === 'signed'))).map((r) => r.player));
  const pick = (r: DealsRoom['rows'][number]): Pick => ({
    id: r.player, can: !!r.contract, sub: line(state, r.player, room.year), cost: r.contract ? moneyWords(r.hit) : '',
    note: r.contract ? price(r.contract) : DESK_WORDS.leaves,
  });
  const left = (): number => room.room.before - room.room.kept - [...ticked].reduce((a, id) => a + rows.get(id)!.hit, 0);
  pickPage(h, {
    title: 'Whose deals do you renew?', state, ticked,
    sub: `${n(room.rows.length, 'deal ends', 'deals end')} this summer. Tick who stays, at the price he asks. Everyone else becomes a free agent.`,
    groups: who === 'ask' ? [{ title: `${DESK_WORDS.theirs} bring back`, picks: wants.map(pick) }, { title: DESK_WORDS.rest.deals, picks: room.rows.filter((r) => r.staff !== 'wants').map(pick) }] : [{ title: 'Deals that end', picks: room.rows.map(pick) }],
    now: () => { const x = left(); return { facts: [[`Room to spend in ${room.year}`, money(x), x < 0], ['Staying', String(ticked.size)]], ok: x >= 0 || !ticked.size, go: ticked.size ? `Renew ${ticked.size} and go on` : 'Renew nobody and go on', ...(x < 0 ? { why: ticked.size ? 'They cost more than you have room for. Untick someone.' : 'You have no room to renew anyone this summer.' } : {}) }; },
    foot: `Every team keeps ${moneyWords(room.room.kept)} of the cap free here, for its draft class and free agents.${room.retired.length ? ` Retired: ${room.retired.join(', ')}.` : ''}`,
    done: () => done(ticked),
  });
}

/** Who goes: down to the roster limit after the draft, or under the cap. */
export function askCuts(h: DeskHost, ask: SummerAsk, who: Who, done: (moves: SummerMove[]) => void): void {
  const { state, team, year } = ask, r = state.rosters[team]!, cap = ask.step === 'cap', ideas = ask.ideas.flatMap((m) => (m.kind === 'cut' ? [m] : []));
  const down = new Map(ideas.map((m) => [m.player, m.to])), ticked = new Set(ideas.map((m) => m.player)), squadFull = r.practice.length > R.practiceMax;
  const men = [...r.active, ...(cap || squadFull ? r.practice : [])], vowed = heldMen(state);
  /** What a tick means for each man, in order: the practice squad while it has room for one who may go there, else he is cut. */
  const moves = (): SummerMove[] => {
    const out: SummerMove[] = [];
    let squad = r.practice.filter((id) => !ticked.has(id)).length;
    // The staff's own first, as it had them, then his.
    const order = [...ideas.map((m) => m.player).filter((id) => ticked.has(id)), ...[...ticked].filter((id) => !down.has(id))];
    for (const player of order) {
      const to = !cap && r.active.includes(player) && practiceOk(state, player) && squad < R.practiceMax && (!down.has(player) || down.get(player) === 'practice');
      if (to) squad++;
      out.push(to ? { kind: 'cut', player, to: 'practice' } : { kind: 'cut', player });
    }
    return out;
  };
  const pick = (id: PlayerId): Pick => {
    const p = state.players[id]!, hit = capHit(p.contract, year), dead = deadIfCut(p.contract, year), rookie = p.draft?.year === year - 1 && p.experience === 0;
    const says = cap ? `Cutting him frees ${money(Math.max(0, cutSavings(p.contract, year)))}${dead ? `. ${moneyWords(dead)} stays on your cap` : ''}`
      : ticked.has(id) && moves().some((m) => m.kind === 'cut' && m.player === id && m.to) ? 'Goes to the practice squad'
        : rookie ? 'Drafted this summer' : dead && !ask.first ? `Cut, ${moneyWords(dead)} stays on your cap` : 'Cut, nothing stays on your cap';
    return { id, can: true, sub: line(state, id, year), cost: hit ? moneyWords(hit) : '', note: vowed.has(id) ? `${says}. ${DESK_WORDS.promised}` : says };
  };
  const over = (): number => r.active.filter((id) => !ticked.has(id)).length - R.activeMax;
  const squadOver = (): number => { const m = moves(); return r.practice.filter((id) => !ticked.has(id)).length + m.filter((x) => x.kind === 'cut' && x.to).length - R.practiceMax; };
  const room = (): number => capSpace(state, team, year) + [...ticked].reduce((a, id) => a + cutSavings(state.players[id]!.contract, year), 0);
  const first = new Set(ideas.map((m) => m.player)), rest = men.filter((id) => !first.has(id)).sort((a, b) => (cap ? cutSavings(state.players[b]!.contract, year) - cutSavings(state.players[a]!.contract, year) : -byOverall(state)(a, b)) || (a < b ? -1 : 1));
  const groups = [...(ideas.length ? [{ title: `${DESK_WORDS.theirs} cut`, picks: ideas.map((m) => pick(m.player)) }] : []), { title: ideas.length ? DESK_WORDS.rest.cut : 'Your players', picks: rest.map(pick), long: true }];
  pickPage(h, {
    title: cap ? 'You are over the cap' : 'Who doesn’t make the team?', state, ticked, groups,
    sub: cap ? `Every team has to be under the cap before the ${year} season. Tick who goes.` : `You have ${r.active.length} players with your draft class. ${R.activeMax} can stay. Tick who goes.`,
    // The words on a row follow the ticks.
    onTick: () => { for (const g of groups) g.picks = g.picks.map((x) => pick(x.id)); },
    now: () => {
      const x = over(), sq = squadOver(), left = room();
      if (cap) return { facts: [['Cap room after', money(left), left < 0], ['Going', String(ticked.size)]], ok: left >= 0, go: `Cut ${ticked.size} and go on`, ...(left < 0 ? { why: `Free ${moneyWords(-left)} more.` } : {}) };
      return { facts: [['Players', `${r.active.length - r.active.filter((id) => ticked.has(id)).length} of ${R.activeMax}`, x > 0], ['Going', String(ticked.size)]], ok: x <= 0 && sq <= 0, go: `Cut ${ticked.size} and go on`, ...(x > 0 ? { why: `Pick ${x} more.` } : sq > 0 ? { why: `The practice squad holds ${R.practiceMax}. Cut ${sq} more from it.` } : {}) };
    },
    ...(cap && who === 'ask' && !ideas.length ? { foot: 'Your staff has nobody to suggest.' } : {}),
    done: () => done(moves()),
  });
}

/** Who to sign. */
export function askSigns(h: DeskHost, ask: SummerAsk, who: Who, done: (moves: SummerMove[]) => void): void {
  const { state, team, year, market } = ask, r = state.rosters[team]!, ideas = ask.ideas.flatMap((m) => (m.kind === 'sign' ? [m] : []));
  const idea = new Map(ideas.map((m) => [m.player, m])), ticked = new Set(ideas.map((m) => m.player)), cuts = new Map<PlayerId, PlayerId>();
  const on = new Set(Object.values(state.rosters).flatMap((x) => [...x.active, ...x.practice, ...x.reserve]));
  /** Signed for the minimum: his staff's idea was, or his own pick costs more than the room while the team is short there (the rule every team has). */
  const minimum = (id: PlayerId): boolean => {
    const m = idea.get(id);
    if (m) return m.minimum === true;
    const pos = state.players[id]!.position, have = r.active.filter((x) => state.players[x]!.position === pos).length;
    return have < (R.positionMins[pos] ?? 0) && capHit(market?.deal(id) ?? null, year) > capSpace(state, team, year);
  };
  const cost = (id: PlayerId): number => (idea.get(id)?.list === 'practice' ? 0 : capHit(market?.deal(id, minimum(id)) ?? null, year));
  const pick = (id: PlayerId): Pick => {
    const m = idea.get(id), c = market?.deal(id, minimum(id)) ?? null, left = market?.left.has(id) ?? false, broke = market?.refuses?.has(id) ?? false;
    return { id, can: !left && !broke, sub: line(state, id, year), cost: m?.list === 'practice' ? '' : moneyWords(cost(id)), note: left ? 'Chose to leave you this summer' : broke ? DESK_WORDS.broke : m?.list === 'practice' ? 'For the practice squad' : `${c ? price(c) : ''}${m?.cut ? `. ${fullName(state.players[m.cut]!)} is cut to make room` : ''}` };
  };
  const signs = ideas.filter((m) => m.list === 'active').map((m) => m.player), squad = ideas.filter((m) => m.list === 'practice').map((m) => m.player);
  const free = who === 'staff' ? [] : Object.keys(state.players).filter((id) => !on.has(id) && !idea.has(id)).sort(byOverall(state));
  const mine = [...r.active].sort((a, b) => -byOverall(state)(a, b));
  const moves = (): SummerMove[] => [...ideas.filter((m) => ticked.has(m.player)), ...[...ticked].filter((id) => !idea.has(id)).map((player): SummerMove => ({ kind: 'sign', player, list: 'active', ...(cuts.has(player) ? { cut: cuts.get(player)! } : {}) }))];
  const going = (): PlayerId[] => moves().flatMap((m) => (m.kind === 'sign' && m.cut ? [m.cut] : []));
  const count = (): number => r.active.length + [...ticked].filter((id) => idea.get(id)?.list !== 'practice').length - going().length;
  const room = (): number => capSpace(state, team, year) - [...ticked].reduce((a, id) => a + cost(id), 0) + going().reduce((a, id) => a + cutSavings(state.players[id]!.contract, year), 0);
  /** Positions left under the fewest a team should have. */
  const short = (): Position[] => { const gone = new Set(going()), have = [...r.active.filter((id) => !gone.has(id)), ...[...ticked].filter((id) => idea.get(id)?.list !== 'practice')]; return POSITIONS.filter((p) => have.filter((id) => state.players[id]!.position === p).length < (R.positionMins[p] ?? 0)); };
  pickPage(h, {
    title: who === 'staff' ? 'Cut one to sign another?' : 'Who do you sign?', state, ticked,
    sub: who === 'staff' ? 'Your staff signs free agents for you, but these mean cutting someone, and cuts wait for you.' : `Free agents, at the price the market sets. ${r.active.length < R.activeMax ? `You have room for ${n(R.activeMax - r.active.length, 'more player')}.` : 'Your roster is full, so someone goes for each man you add.'}`,
    groups: [
      { title: `${DESK_WORDS.theirs} sign`, picks: signs.map(pick) }, { title: 'And for the practice squad', picks: squad.map(pick) },
      { title: ideas.length ? DESK_WORDS.rest.sign : 'Free agents', picks: free.map(pick), long: true },
    ],
    onTick: (id, yes) => {
      // A man his staff would sign and then cut for another: the second falls with the first, and brings him back with it.
      for (let again = true; again;) { again = false; for (const m of ideas) if (m.cut && idea.has(m.cut) && ticked.has(m.player) && !ticked.has(m.cut)) { if (yes) ticked.add(m.cut); else ticked.delete(m.player); again = true; } }
      if (!yes) cuts.delete(id); else if (!idea.has(id) && count() > R.activeMax) { const taken = new Set(going()), last = mine.find((x) => !taken.has(x)); if (last) cuts.set(id, last); }
    },
    extra: (id, redraw) => {
      if (idea.has(id) || (!cuts.has(id) && count() <= R.activeMax)) return null;
      const sel = el('select', { className: 'dk-pos' }, [['', 'Nobody goes'] as const, ...mine.map((x) => [x, `Cut ${state.players[x]!.position} ${fullName(state.players[x]!)} (${overall(state.players[x]!)})`] as const)].map(([v, text]) => { const o = el('option', { text }); o.value = v; return o; }));
      sel.value = cuts.get(id) ?? '';
      sel.setAttribute('aria-label', `Who goes to make room for ${fullName(state.players[id]!)}`);
      sel.dataset['key'] = `cut${id}`;
      sel.addEventListener('change', () => { if (sel.value) cuts.set(id, sel.value); else cuts.delete(id); redraw(); });
      return el('div', { className: 'dk-extra' }, [sel as unknown as HTMLElement]);
    },
    now: () => {
      const left = room(), c = count(), s = short(), twice = new Set(going()).size < going().length;
      const why = c > R.activeMax ? `That is ${n(c - R.activeMax, 'player')} too many. Say who goes, or untick someone.` : twice ? 'The same man is cut twice.' : left < 0 && ![...ticked].some(minimum) ? (ticked.size ? 'They cost more than you have room for.' : 'You are over the cap. Getting under it comes later this summer.') : s.length ? `You would be short at ${s.map((p) => POSITION_SPECS[p].label.toLowerCase()).join(', ')}.` : '';
      return { facts: [['Cap room after', money(left), left < 0], ['Players', `${c} of ${R.activeMax}`, c > R.activeMax]], ok: c <= R.activeMax && !twice && (left >= 0 || [...ticked].every((id) => idea.has(id) || minimum(id))), go: ticked.size ? `Sign ${ticked.size} and go on` : 'Sign nobody and go on', ...(why ? { why } : {}) };
    },
    ...(who === 'staff' ? {} : { foot: DESK_WORDS.turn }),
    done: () => done(moves()),
  });
}

/** Trades: each a yes or a no. */
export function askTrades(h: DeskHost, ask: SummerAsk, done: (moves: SummerMove[]) => void): void {
  const { state, team, year } = ask, ideas = ask.ideas.flatMap((m) => (m.kind === 'trade' ? [m] : [])), yes = ideas.map(() => true);
  const name = (t: string): string => { const x = state.league.teams.find((y) => y.id === t); return x ? teamName(x) : t; };
  const body = el('div', { className: 'dk' }), bar = el('div', { className: 'dk-bar' });
  const draw = (): void => {
    const on = focusKey();
    body.replaceChildren(...ideas.map((m, i) => {
      const mine = m.sides.teamId === team, other = mine ? m.sides.otherTeamId : m.sides.teamId, gives = mine ? m.sides.gives : m.sides.gets, gets = mine ? m.sides.gets : m.sides.gives;
      const men = (title: string, side: typeof gives): HTMLElement => el('div', { className: 'dk-side' }, [el('h3', { text: title }), ...side.flatMap((a) => {
        if (a.kind !== 'player') return [];
        const p = state.players[a.playerId]!;
        return [el('p', {}, [el('b', { text: `${p.position} ${fullName(p)}` }), el('span', { text: `${line(state, p.id, year)} · ${moneyWords(capHit(p.contract, year))} in ${year}` })])];
      })]);
      const pick = (label: string, v: boolean): HTMLButtonElement => { const b = button(label, () => { yes[i] = v; draw(); }, yes[i] === v ? 'primary' : 'secondary'); b.setAttribute('aria-pressed', String(yes[i] === v)); b.setAttribute('aria-label', `${label} to the trade with the ${name(other)}`); b.dataset['key'] = `${i}${label}`; return b; };
      return el('section', { className: 'dk-trade' }, [el('h2', { text: mine ? `Your staff wants to trade with the ${name(other)}` : `The ${name(other)} want to trade` }), men('You get', gets), men('You send', gives), el('div', { className: 'dk-yn' }, [pick('No', false), pick('Yes', true)])]);
    }));
    refocus(body, on);
    const k = yes.filter(Boolean).length;
    const go = button(k ? `Make ${n(k, 'trade')} and go on` : 'Make no trade and go on', () => { go.disabled = true; done(ideas.filter((_, i) => yes[i])); }, 'primary');
    bar.replaceChildren(go);
  };
  render(page(appBar({ kicker: h.kicker, title: 'Your summer', back: { label: 'Back to Team', onClick: h.onBack } }), [
    pageHeader({ title: ideas.length === 1 ? 'A trade' : `${ideas.length} trades`, sub: 'The other team has said yes. It goes through only if you do.' }), body, button(DESK_WORDS.staffRest, h.staffRest, 'quiet', 'dk-rest'), bar,
  ], 'fr dk-page'));
  window.scrollTo(0, 0);
  draw();
}

/** The page for a step after the draft. */
export function askStep(h: DeskHost, ask: SummerAsk, who: Record<'sign' | 'cut', Who>, done: (moves: SummerMove[]) => void): void {
  if (ask.step === 'trade') askTrades(h, ask, done);
  else if (ask.step === 'sign') askSigns(h, ask, who.sign, done);
  else askCuts(h, ask, who.cut, done);
}
