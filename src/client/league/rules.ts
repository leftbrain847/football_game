/**
 * The commissioner: the league's rulebook (src/league/rulebook.ts), changed from the next season on. Pick choices,
 * review them, confirm; the log lists every change by the season it took effect. DOM only: the rules, their words
 * and the log come from the rulebook.
 */
import { checkpointIn, leagueFor, ruleChanges, ruleGroups, rulesLog, ruleValue, ruleWords, standardOf, withLeague, withRules, type RuleValue } from '../../league';
import type { FranchiseState } from '../../franchise';
import { hero } from '../kit';
import { returnTo, stayPut } from '../nav/keep';
import { el } from '../ui';

export interface RulesOptions {
  state: () => FranchiseState;
  /** A sim is running: rules can't change under it. */
  busy: () => boolean;
  /** Save the franchise with its new rulebook. */
  onConfirm: (next: FranchiseState) => Promise<void>;
  /** Draw the tab again (after a pick: the page stays where it is, `stayPut`). */
  redraw: () => void;
  /** Open the review page (a full page with a way back). */
  review: (body: Node[], back: () => void) => void;
}

/** Picks not yet confirmed (rule id → value), kept while the section is open. */
let draft: Record<string, RuleValue> = {};
let said = '';

export function rulesTab(o: RulesOptions): HTMLElement {
  // A season in progress keeps the rules it began with (its checkpoint's): changes start with the season after it.
  const s = o.state(), league = leagueFor(s), rules = league.rules, cp = checkpointIn(s);
  const playing = cp && cp.year === s.clock.year ? cp.rules ?? null : null, next = playing ? s.clock.year + 1 : s.clock.year;
  const pending = withRules(rules, draft), changes = ruleChanges(rules, pending);
  const lastPlayed = playing ?? league.history[league.history.length - 1]?.rules ?? {};
  const played = playing ? [...league.history, { year: s.clock.year, rules: playing }] : league.history;

  const groups = ruleGroups().map((g) => el('section', { className: 'lg-sec lg-bare' }, [
    el('h2', { text: g.group }),
    el('div', { className: 'lg-rules' }, g.rules.map((r) => {
      const now = ruleValue(rules, r), picked = ruleValue(pending, r), was = ruleValue(lastPlayed, r);
      const status = picked !== now ? `Not confirmed: ${ruleWords(r, now)} → ${ruleWords(r, picked)}`
        : now !== was && played.length ? `New for ${next}: was ${ruleWords(r, was)}` : picked === standardOf(r) ? 'The standard rule' : `Standard: ${ruleWords(r, standardOf(r))}`;
      // A preset rule's choices are long ("7.5 min · ~68 snaps"): a list, one a row; others a segmented bar.
      const seg = el('div', { className: `lg-seg${r.kind === 'preset' ? ' lg-seg-list' : ''}` }, r.choices.map((c) => {
        const b = el('button', { className: `lg-choice${c.value === picked ? ' on' : ''}`, text: c.label, onClick: () => stayPut(() => { draft = { ...draft, [r.id]: c.value }; said = ''; o.redraw(); }) });
        b.setAttribute('aria-pressed', String(c.value === picked));
        return b;
      }));
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', r.label);
      return el('div', { className: `ui-card lg-rule${picked !== now ? ' pending' : ''}` }, [
        el('b', { className: 'lg-rule-name', text: r.label }),
        el('p', { className: 'lg-rule-help', text: r.help }),
        seg,
        el('span', { className: `lg-rule-status${picked !== now ? ' pending' : now !== was && played.length ? ' new' : ''}`, text: status }),
      ]);
    })),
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
  // Back from the review (Not yet, or the bar's Back) lands where the rules were left.
  const review = (): void => { const back = returnTo(o.redraw); o.review([
    hero('New rules', `From the ${next} season on.`, 'Commissioner'),
    el('section', { className: 'lg-sec ui-card' }, [el('h3', { text: 'Changes' }), el('ul', { className: 'lg-notes' }, changes.map((c) => el('li', { text: c.text })))]),
    el('p', { className: 'ui-note', text: 'Every staff notices: last season\'s film counts for less, and they try more new ideas in the offseason. Games already played keep the rules they were played under.' }),
    o.busy() ? el('p', { className: 'ui-error', text: 'Wait for the sim to finish before changing the rules.' }) : el('div', { className: 'ui-actionbar' }, [
      el('button', { className: 'ghost', text: 'Not yet', onClick: back }),
      (() => { const b = el('button', { text: 'Confirm', onClick: () => { b.disabled = true; b.textContent = 'Saving…'; void confirm(); } }); return b; })(),
    ]),
  ], back); };

  const toStandard = Object.fromEntries(ruleGroups().flatMap((g) => g.rules).map((r) => [r.id, standardOf(r)]));
  const log = rulesLog(played, { year: next, rules });
  return el('div', { className: 'lg-rulebook' }, [
    el('div', { className: 'lg-rules-intro' }, [
      el('p', { className: 'ui-note', text: `You are the commissioner. Changes start with the ${next} season.${playing ? ` The ${s.clock.year} season in progress keeps its rules.` : ''}` }),
      el('button', { className: 'ghost lg-small-btn', text: 'Pick the standard rules', onClick: () => stayPut(() => { draft = toStandard; said = ''; o.redraw(); }) }),
    ]),
    ...(said ? [el('p', { className: 'lg-said', text: said })] : []),
    ...groups,
    el('section', { className: 'lg-sec ui-card' }, [
      el('h3', { text: 'Rule changes' }),
      log.length ? el('ol', { className: 'cr-memory' }, log.map((e) => el('li', {}, [
        el('span', { className: 'cr-year', text: String(e.year) }),
        el('span', { text: `${e.year === next && !played.some((h) => h.year === next) ? 'From next season: ' : ''}${e.changes.map((c) => c.text).join('; ')}` }),
      ]))) : el('p', { className: 'ui-note', text: 'None yet: the league plays the standard rules.' }),
    ]),
    // The review bar shows once something is picked, in thumb reach at the bottom.
    ...(changes.length ? [el('div', { className: 'ui-actionbar lg-review' }, [
      el('button', { className: 'ghost', text: 'Clear', onClick: () => stayPut(() => { draft = {}; o.redraw(); }) }),
      el('button', { text: `Review ${changes.length} change${changes.length === 1 ? '' : 's'}`, onClick: review }),
    ])] : []),
  ]);
}
