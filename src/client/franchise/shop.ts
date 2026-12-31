/**
 * "Shop him": call every team about one of your men. Each answers with what it would give, or why it passes; tap an
 * offer to open it on the trade sheet, where you can ask for something else. Also the card for the week's call, when
 * a team rings you. The offers come from src/franchise/trade/shop.ts; every one is a deal they'd really take.
 */
import { fullName, offerFrom, overall, playerAsset, termsFor, theirRead, type FranchiseState, type Reason, type ShopAnswer, type TradeCall, type Want } from '../../franchise';
import { dealContext } from '../../league';
import { tradeDeadline } from '../../league/trade_rules';
import { teamName } from '../../teams';
import { button, card } from '../ds/components';
import { add, chip, openSheet } from '../explore/dom';
import { el } from '../ui';
import { assetLabel, listed, openTradeSheet, readWords, short, type TradeSheetOptions } from './trade';

/** Teams asked at a time before the page gets a turn (3); offers shown before "Show more" (8). */
export const SHOP_SHEET = { batch: 3, shown: 8 };

export const SHOP_WORDS = {
  wants: { any: 'Anything', picks: 'Picks', player: '1 player', two: '2 players' } as Record<Want, string>,
  asking: (n: number, of: number) => `Calling around: ${n} of ${of} teams.`,
  found: (n: number) => (n === 0 ? 'Nobody has an offer for him.' : `${n === 1 ? 'One team has' : `${n} teams have`} an offer.`),
  pass: (n: number) => `${n === 1 ? 'One team passes' : `${n} teams pass`}`,
  worth: 'He isn’t worth a roster spot to them.',
};

/** What sets this buyer apart, most telling first; every team that offers sees a use for him, so that comes last. */
const TELLING = ['need', 'scheme_fit', 'win_now', 'ceiling', 'age'];
/** What every team knows about him alike (trade/terms.ts): said once, above them all. */
const SHARED = ['paid', 'signed', 'drafted', 'hurt', 'deal_ends'];
const whyHim = (reasons: readonly Reason[]): Reason | undefined => TELLING.flatMap((c) => reasons.find((r) => r.code === c) ?? [])[0] ?? reasons.find((r) => !SHARED.includes(r.code));

/** Why a team passes: its own reason first; what they all know is already said on top. */
const passWords = (why: readonly Reason[]): string => why.find((r) => r.effect === 'down' && !SHARED.includes(r.code))?.text ?? SHOP_WORDS.worth;

export interface ShopSheetOptions { state: FranchiseState; playerId: string; host: HTMLElement; onAccept: TradeSheetOptions['onAccept'] }

export function openShopSheet(o: ShopSheetOptions): void {
  const { state, host } = o, me = state.userTeamId, p = state.players[o.playerId];
  if (!me || !p) return;
  const ctx = dealContext(state, me), teams = state.league.teams.filter((t) => t.id !== me), him = playerAsset(p.id);
  let gone = false, asking = 0, want: Want = 'any', all = false;
  const s = openSheet(host, `Shop ${fullName(p)}`, () => { gone = true; });
  const status = el('p', { className: 'muted sh-status' }), offers = el('div', { className: 'sh-list' }), passed = el('div', {});
  status.setAttribute('aria-live', 'polite');
  const deadline = tradeDeadline(state, ctx.cfg);
  // Asked with a price nothing holds back, a team names everything it knows about him.
  const known = termsFor(ctx, teams[0]!.id, him, Number.MAX_SAFE_INTEGER).reasons;
  const intro = [
    el('p', { className: 'muted', text: `${p.position} · OVR ${overall(p)}. Tap an offer to look at it or ask for something else.` }),
    el('p', { className: 'muted tr-deadline', text: deadline.text }),
    ...(known.length ? [el('div', { className: 'sh-note' }, known.map((r) => el('p', { text: r.text })))] : []),
  ];
  if (!deadline.open) { add(s.body, el('p', { text: deadline.text })); return; }

  const nameOf = (id: string): string => teamName(state.league.teams.find((t) => t.id === id)!);
  const offerCard = (a: ShopAnswer): HTMLElement => {
    const { gives, verdict } = a.offer!, why = whyHim(verdict.incoming[0]?.valuation.reasons ?? []);
    return el('button', { className: 'sh-offer', onClick: () => { s.close(); openTradeSheet({ state, host, deal: { teamId: a.teamId, gets: gives, sends: [him] }, onAccept: o.onAccept }); } }, [
      el('span', { className: 'sh-team', text: nameOf(a.teamId) }),
      el('b', { text: listed(gives.map((g) => assetLabel(state, g, a.teamId))) }),
      el('span', { className: 'sh-why', text: `${why ? `${why.text} ` : ''}${readWords(theirRead(ctx, a.teamId, p.id))}` }),
    ]);
  };
  const draw = (answers: readonly ShopAnswer[], done: boolean): void => {
    const got = answers.filter((a) => a.offer).sort((a, b) => b.offer!.price - a.offer!.price || (a.teamId < b.teamId ? -1 : 1)), no = answers.filter((a) => !a.offer);
    status.textContent = done ? SHOP_WORDS.found(got.length) : SHOP_WORDS.asking(answers.length, teams.length);
    if (!done) return;
    const shown = all ? got : got.slice(0, SHOP_SHEET.shown);
    offers.replaceChildren(...shown.map(offerCard), ...(got.length > shown.length ? [button(`Show ${got.length - shown.length} more`, () => { all = true; draw(answers, true); }, 'quiet')] : []));
    passed.replaceChildren(...(no.length ? [el('details', { className: 'sh-pass' }, [
      el('summary', { text: SHOP_WORDS.pass(no.length) }),
      el('ul', {}, no.map((a) => el('li', { text: `${nameOf(a.teamId)}: ${passWords(a.why)}` }))),
    ])] : []));
  };
  /** Ask everyone, a few at a time so the page stays awake; a new question drops the one before it. */
  const ask = (): void => {
    const mine = ++asking, answers: ShopAnswer[] = [];
    all = false;
    offers.replaceChildren();
    passed.replaceChildren();
    const step = (): void => {
      if (gone || mine !== asking) return;
      for (const t of teams.slice(answers.length, answers.length + SHOP_SHEET.batch)) answers.push(offerFrom(ctx, me, t.id, [him], want));
      draw(answers, answers.length >= teams.length);
      if (answers.length < teams.length) setTimeout(step, 0);
    };
    draw([], false);
    setTimeout(step, 0);
  };
  const wants = (Object.keys(SHOP_WORDS.wants) as Want[]).map((w) => {
    const b: HTMLButtonElement = chip(SHOP_WORDS.wants[w], w === want, () => {
      want = w;
      for (const x of wants) { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }
      ask();
    });
    return b;
  });
  add(s.body, ...intro, el('h3', { text: 'What you’d take' }), el('div', { className: 'x-chips tr-chips' }, wants), status, offers, passed);
  ask();
}

/** The week's call, on the Team page. `answer`: you've dealt with it, one way or the other. */
export function callCard(state: FranchiseState, call: TradeCall, o: { look: () => void; answer: () => void }): HTMLElement {
  const them = state.league.teams.find((t) => t.id === call.offer.teamId)!, p = state.players[call.playerId]!;
  const need = whyHim(call.offer.verdict.incoming[0]?.valuation.reasons ?? []);
  return card([
    el('span', { className: 'ds-kicker', text: 'On the phone' }),
    el('h2', { className: 'se-what', text: `${teamName(them)} want ${short(state, p.id)}` }),
    el('p', { className: 'ui-note', text: `They’d give you ${listed(call.offer.gives.map((g) => assetLabel(state, g, them.id)))} for your ${p.position} (${overall(p)}).${need ? ` ${need.text}` : ''}` }),
    el('div', { className: 'se-actions' }, [button('Look at it ▸', o.look), button('No thanks', o.answer)]),
  ], { className: 'se-week sh-call' });
}
