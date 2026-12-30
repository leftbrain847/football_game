/**
 * "Who decides" (J, 2026-12-30; docs/decisions/who_decides.md): a row for each kind of decision about your team, each
 * set to Me, Ask me or Staff, and what a run of several seasons does with the questions that would wait for you. A page
 * from the Team page; saved at once. What the settings do is the league's (src/league/decide): this file only lays them out.
 */
import type { FranchiseState } from '../../franchise';
import { AREAS, decidesOf, summerWaits, withDecides, type Area, type Decides, type Simming, type Who } from '../../league/decide';
import { reopened } from '../../league/myseason';
import { button, segmented, setting } from '../ds/components';
import { appBar, hero, page } from '../kit';
import { el, render } from '../ui';

const CHOICES: readonly { id: Who; label: string }[] = [{ id: 'me', label: 'Me' }, { id: 'ask', label: 'Ask me' }, { id: 'staff', label: 'Staff' }];

export const DECIDES_WORDS = {
  tile: ['Who decides', 'You, or your staff'],
  title: 'Who decides',
  sub: 'Pick who makes each kind of decision about your team. Every other team is run by its own staff, whatever you choose.',
  me: 'Me: it only happens if you do it. Ask me: your staff suggests, and nothing happens until you answer. Staff: they do it.',
  rows: {
    resign: { title: 'Players whose deals end', me: 'Nobody gets a new deal unless you give him one.', ask: 'Your staff says who it would bring back. You choose.', staff: 'Your staff brings back who it wants.' },
    sign: { title: 'Free agents', me: 'Nobody is signed unless you sign him.', ask: 'Your staff says who it would sign. You choose, or pick others.', staff: 'Your staff signs who it wants.' },
    cut: { title: 'Cuts', me: 'You choose every player who goes when the roster or the cap is over the limit.', ask: 'Your staff says who it would cut. You choose, or pick others.', staff: 'Your staff cuts who it wants.' },
    trade: { title: 'Trades', me: 'Only the trades you make yourself.', ask: 'You hear every trade your staff or another team wants to make with you. You say yes or no.', staff: 'Your staff trades as it sees fit. A pinned player is never traded.' },
    draft: { title: 'The draft', me: 'You make every pick. Nothing is suggested.', ask: 'Your staff names a player each time you are up. You make the pick.', staff: 'Your staff picks, unless you open the draft room yourself.' },
    depth: { title: 'Depth chart', me: 'Only you change it. When a starter leaves the team, the next man up takes his place.', ask: 'During the season your staff’s ideas wait on the Team page. When a starter leaves the team, the next man up takes his place.', staff: 'Your staff changes it during the season and sets it again each summer.' },
  } satisfies Record<Area, Record<'title' | Who, string>>,
  many: 'When you sim several seasons',
  sims: { stop: { label: 'Stop each summer', note: 'The sim stops after every season until you have answered, then carries on.' }, staff: { label: 'Staff answers', note: 'Your staff answers every question about the summer for you, draft included, and the sim goes straight through.' } } satisfies Record<Simming, { label: string; note: string }>,
  chart: 'Your depth chart stays yours either way.',
  busy: 'The league is simming. Stop it to change this.',
};

/** "Stop each summer" or "Staff answers": here and by the buttons that sim several seasons. */
export function simmingChoice(d: Decides, pick: (s: Simming) => void): HTMLElement {
  const chart = d.who.depth === 'staff' ? '' : ` ${DECIDES_WORDS.chart}`;
  return segmented((['stop', 'staff'] as const).map((id) => ({ id, label: DECIDES_WORDS.sims[id].label, note: DECIDES_WORDS.sims[id].note + chart })), d.simming, pick, DECIDES_WORDS.many);
}

/** One row: what it is, who decides, and what that means. */
const areaRow = (d: Decides, a: Area, pick: (w: Who) => void): HTMLElement => {
  const w = DECIDES_WORDS.rows[a];
  return setting(w.title, null, segmented(CHOICES.map((c) => ({ ...c, note: w[c.id] })), d.who[a], pick, w.title));
};

export interface DecidesOptions {
  state: () => FranchiseState;
  /** Keep the settings; false: they can't be changed now (the league is simming). */
  save: (next: FranchiseState) => boolean;
  onBack: () => void;
  kicker: string;
}

export function openDecides(o: DecidesOptions): void {
  const root = el('div', { className: 'wd' });
  const draw = (): void => {
    const d = decidesOf(o.state());
    const put = (next: Decides): void => { if (!o.save(reopened(withDecides(o.state(), next)))) draw(); };
    const many = el('div', {});
    const drawMany = (): void => { const now = decidesOf(o.state()); many.replaceChildren(...(summerWaits(now) ? [setting(DECIDES_WORDS.many, null, simmingChoice(now, (simming) => put({ ...decidesOf(o.state()), simming })))] : [])); };
    root.replaceChildren(
      el('p', { className: 'ui-note', text: DECIDES_WORDS.me }),
      el('div', { className: 'wd-rows' }, AREAS.map((a) => areaRow(d, a, (w) => { const now = decidesOf(o.state()); put({ ...now, who: { ...now.who, [a]: w } }); drawMany(); }))),
      many,
      el('div', { className: 'se-actions' }, [button('Done', o.onBack, 'primary')]),
    );
    drawMany();
  };
  render(page(appBar({ kicker: o.kicker, title: DECIDES_WORDS.title, back: { label: 'Back to Team', onClick: o.onBack } }), [hero(DECIDES_WORDS.title, DECIDES_WORDS.sub), root], 'fr'));
  window.scrollTo(0, 0);
  draw();
}
