/**
 * The Monthly Challenge on a challenge file's hub: the question, your call, the seasons left, and once they're played
 * the counted answer with Share. The first answered file of a month is written to the history. DOM only.
 */
import type { FranchiseState } from '../../franchise';
import { challengeStatus, choicesOf, DEFAULT_CHALLENGE, monthName, recordChallenge, shareText } from '../../league/challenge';
import { button, card, section } from '../ds/components';
import { el } from '../ui';
import { CHALLENGE_UI, loadChallengeHistory, saveChallengeHistory, shareOut } from './history';
import './challenge.css';

/** The hub's challenge section, or null for a file that isn't a challenge. */
export function challengeSection(state: FranchiseState): HTMLElement | null {
  const st = challengeStatus(state);
  if (!st) return null;
  const W = CHALLENGE_UI.words, q = st.question, rec = st.record;
  const text = q.text.replace('{n}', String(q.seasons));
  const guess = choicesOf(q.measure).find((c) => c.id === rec.guess)?.label ?? rec.guess;
  const bends = rec.bends.map((id) => DEFAULT_CHALLENGE.bends.find((b) => b.id === id)).filter((b): b is NonNullable<typeof b> => !!b);
  const body: (HTMLElement | null)[] = [
    el('p', { className: 'chl-bends', text: bends.map((b) => b.title).join(' + ') }),
    el('h3', { className: 'chl-q', text }),
    el('p', { className: 'chl-line', text: W.yourCall(guess) }),
  ];
  if (!st.answer) {
    body.push(el('p', { className: 'chl-note', text: W.progress(st.played, st.of) }));
  } else {
    const rec2 = st.onScript ? recordChallenge(loadChallengeHistory(), st) : null;
    if (rec2?.counted) saveChallengeHistory(rec2.history);
    const mark = !st.onScript ? DEFAULT_CHALLENGE.marks.offScript : st.right ? DEFAULT_CHALLENGE.marks.right : DEFAULT_CHALLENGE.marks.wrong;
    const note = el('p', { className: 'chl-note', text: st.onScript ? (rec2?.counted ? W.counted : '') : W.offScript });
    body.push(
      el('p', { className: `chl-answer${st.right && st.onScript ? ' right' : ''}`, text: `${W.answer(st.answer.label)} ${mark}` }),
      el('p', { className: 'chl-line', text: st.answer.line }),
      note,
      button(W.share, () => shareOut(shareText(rec.month, bends, text, guess, st), (w) => { note.textContent = w; }), 'secondary'),
    );
  }
  return section({ title: `${W.kicker} · ${monthName(rec.month)}` }, [card(body, { className: 'chl-card' })]);
}
