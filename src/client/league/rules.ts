/**
 * The commissioner: the league's rulebook (src/league/rulebook.ts), changed from the next season on. Pick choices,
 * review them, confirm; the log lists every change by the season it took effect. DOM only: the rules, their words
 * and the log come from the rulebook.
 */
import { leagueFor, ruleChanges, ruleGroups, rulesLog, ruleValue, ruleWords, standardOf, withLeague, withRules, type RuleValue } from '../../league';
import type { FranchiseState } from '../../franchise';
import { el } from '../ui';

export interface RulesOptions {
  state: () => FranchiseState;
  /** A sim is running: rules can't change under it. */
  busy: () => boolean;
  /** Save the franchise with its new rulebook. */
  onConfirm: (next: FranchiseState) => Promise<void>;
  /** Draw the tab again (after a pick). */
  redraw: () => void;
  /** Open the review page (a full page with a way back). */
  review: (body: Node[], back: () => void) => void;
}

/** Picks not yet confirmed (rule id → value), kept while the section is open. */
let draft: Record<string, RuleValue> = {};
let said = '';

export function rulesTab(o: RulesOptions): HTMLElement {
  const s = o.state(), league = leagueFor(s), rules = league.rules, next = s.clock.year;
  const pending = withRules(rules, draft), changes = ruleChanges(rules, pending);
  const lastPlayed = league.history[league.history.length - 1]?.rules ?? {};

  const groups = ruleGroups().map((g) => el('section', { className: 'lg-sec' }, [
    el('h3', { text: g.group }),
    ...g.rules.map((r) => {
      const now = ruleValue(rules, r), picked = ruleValue(pending, r), was = ruleValue(lastPlayed, r);
      const status = picked !== now ? `Not confirmed: ${ruleWords(r, now)} → ${ruleWords(r, picked)}`
        : now !== was && league.history.length ? `New for ${next}: was ${ruleWords(r, was)}` : picked === standardOf(r) ? 'The standard rule' : `Standard: ${ruleWords(r, standardOf(r))}`;
      return el('div', { className: 'lg-card lg-rule' }, [
        el('b', { text: r.label }),
        el('span', { className: 'muted', text: r.help }),
        el('div', { className: 'lg-choices' }, r.choices.map((c) => {
          const b = el('button', { className: `lg-choice${c.value === picked ? ' on' : ''}`, text: c.label, onClick: () => { draft = { ...draft, [r.id]: c.value }; said = ''; o.redraw(); } });
          b.setAttribute('aria-pressed', String(c.value === picked));
          return b;
        })),
        el('span', { className: `lg-rule-status${picked !== now ? ' pending' : ''}`, text: status }),
      ]);
    }),
  ]));

  const confirm = async (): Promise<void> => {
    if (o.busy()) return;
    const cur = o.state(), l = leagueFor(cur);
    await o.onConfirm(withLeague(cur, { ...l, rules: withRules(l.rules, draft) }));
    draft = {};
    said = `Saved. The new rules start with the ${next} season.`;
    o.redraw();
    window.scrollTo(0, 0);
  };
  const review = (): void => o.review([
    el('h1', { text: 'New rules' }),
    el('p', { text: `From the ${next} season:` }),
    el('ul', { className: 'lg-notes' }, changes.map((c) => el('li', { text: c.text }))),
    el('p', { className: 'muted', text: 'Every staff notices: last season\'s film counts for less, and they try more new ideas in the offseason. Games already played keep the rules they were played under.' }),
    o.busy() ? el('p', { className: 'fr-error', text: 'Wait for the sim to finish before changing the rules.' }) : el('div', { className: 'row' }, [
      (() => { const b = el('button', { text: 'Confirm', onClick: () => { b.disabled = true; b.textContent = 'Saving…'; void confirm(); } }); return b; })(),
      el('button', { className: 'ghost', text: 'Not yet', onClick: o.redraw }),
    ]),
  ], o.redraw);

  const toStandard = Object.fromEntries(ruleGroups().flatMap((g) => g.rules).map((r) => [r.id, standardOf(r)]));
  const log = rulesLog(league.history, { year: next, rules });
  return el('div', {}, [
    el('p', { className: 'muted lg-small', text: `You are the commissioner. Changes start with the ${next} season.` }),
    ...(said ? [el('p', { className: 'fr-note', text: said })] : []),
    ...groups,
    el('div', { className: 'lg-review row' }, [
      el('button', { text: changes.length ? `Review ${changes.length} change${changes.length === 1 ? '' : 's'}` : 'No changes picked', onClick: review }),
      ...(changes.length ? [el('button', { className: 'ghost', text: 'Clear', onClick: () => { draft = {}; o.redraw(); } })] : []),
    ]),
    el('div', { className: 'row' }, [el('button', { className: 'ghost', text: 'Pick the standard rules', onClick: () => { draft = toStandard; said = ''; o.redraw(); } })]),
    el('section', { className: 'lg-sec' }, [
      el('h3', { text: 'Rule changes' }),
      log.length ? el('ol', { className: 'cr-memory' }, log.map((e) => el('li', {}, [
        el('span', { className: 'cr-year', text: String(e.year) }),
        el('span', { text: `${e.year === next && !league.history.some((h) => h.year === next) ? 'From next season: ' : ''}${e.changes.map((c) => c.text).join('; ')}` }),
      ]))) : el('p', { className: 'muted', text: 'None yet: the league plays the standard rules.' }),
    ]),
  ]);
}
