/**
 * The Monthly Challenge screen (a tile of New franchise): this month's bends and question, your call, Start. Start
 * builds the month's league as a new franchise before its draft (`startChallenge`: the bends applied from season 1 by
 * the League setup's `applySetup`), runs the rules lab under them so every staff drafts for them (as League setup
 * does), saves it in a free slot and opens the draft room. The answer shows on that file's hub (./card.ts). DOM only.
 */
import { challengeLeague, challengeStats, monthlyChallenge, monthName, startChallenge } from '../../league/challenge';
import { setupRules, withStudy } from '../../league/lab/setup';
import { teamName } from '../../teams';
import { button, card, pageHeader, section, segmented, skeleton, statRow, statTile } from '../ds/components';
import { appBar, page, toast } from '../kit';
import { el, render } from '../ui';
import { labPair } from '../lab/run';
import { openBuiltFranchise } from '../franchise/screen';
import { markRoute } from '../shell/shell';
import { CHALLENGE_UI, loadChallengeHistory, thisMonth } from './history';
import { tipBox } from '../tips/wait';
import './challenge.css';

/** Paint first, then work (building a league takes a few seconds on a phone). */
const painted = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)));

/** `onBack` leaves this page; `onExit` is where the started league's own way out goes (its franchise list; default the same). */
export function showChallenge(onBack: () => void, onExit: () => void = onBack): void {
  markRoute('league');
  const W = CHALLENGE_UI.words, month = thisMonth(), ch = monthlyChallenge(month), league = challengeLeague(ch);
  const team = league.teams[ch.teamIndex % league.teams.length]!;
  const h = loadChallengeHistory(), st = challengeStats(h), done = h.months[month];
  let guess = '';
  const start = button(W.start, () => void go(), 'primary');
  start.disabled = true;
  const hint = el('p', { className: 'chl-note', text: W.pick });
  async function go(): Promise<void> {
    if (!guess) return;
    render(page(null, [pageHeader({ kicker: `${W.kicker} · ${monthName(month)}`, title: W.building, sub: W.buildingSub }), skeleton(5, W.building), tipBox()], 'chl'));
    await painted();
    let state = startChallenge(ch, guess, league);
    const status = el('p', { className: 'chl-note', text: W.studying }), bar = el('progress', { className: 'setup-progress' });
    bar.max = 1; bar.value = 0;
    render(page(null, [pageHeader({ kicker: `${W.kicker} · ${monthName(month)}`, title: W.building, sub: W.buildingSub }), bar, status, tipBox()], 'chl'));
    try {
      const { here, standard } = await labPair(setupRules(state), null, (d, of) => { bar.max = of; bar.value = d; });
      state = withStudy(state, here, standard);
    } catch { toast(W.labFailed, 'bad', 5000); }
    await openBuiltFranchise(state, `${W.kicker} · ${monthName(month)}`, onExit);
  }
  render(page(appBar({ title: '', back: { label: 'Back', onClick: onBack } }), [
    pageHeader({ kicker: `${W.kicker} · ${monthName(month)}`, title: ch.text, sub: W.sub, big: true }),
    section({ title: W.bends }, [
      el('div', { className: 'chl-bend-list' }, ch.bends.map((b) => card([el('h3', { text: b.title }), el('p', { text: b.blurb })], { className: 'chl-bend' }))),
      el('p', { className: 'chl-note', text: W.team(teamName(team)) }),
    ]),
    section({ title: W.call }, [
      segmented<string>(ch.choices, '', (id) => { guess = id; start.disabled = false; hint.textContent = ''; }, W.call),
    ]),
    statRow([statTile({ label: W.played, value: st.played }), statTile({ label: W.right, value: st.right })]),
    done ? card([el('p', { className: 'chl-line', text: W.done(done.line, done.right) })], { className: 'chl-done' }) : null,
    hint,
    el('div', { className: 'ui-actionbar' }, [start]),
  ], 'chl'));
  window.scrollTo(0, 0);
}
