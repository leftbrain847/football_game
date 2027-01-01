/**
 * The commissioner: the league's rulebook (src/league/rulebook.ts), changed at any time, from the next game on (J,
 * 2026-12-11). Pick choices, review them, confirm; the log lists every change by the season (and week) it took effect. DOM only: the rules, their words
 * and the log come from the rulebook.
 */
import { speedLines, weekFrom } from '../../league/adapt/speed_words';
import { stampLearning } from '../../league/learning/stamp';
import { speedOf, stampSpeed } from '../../league/adapt/speed';
import { adaptNow, erasWith, checkpointIn, leagueFor, ruleChanges, ruleGroups, rulesLog, ruleValue, ruleWords, standardOf, withLeague, withRules, type RuleValue } from '../../league';
import { DEFAULT_ADAPT_CONFIG, sameFootball } from '../../league/adapt/learn';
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
  /** "Try it first" on these picks, with everything else picked on the other tabs (./rule_trial.ts); null: nothing to play it with. */
  trial?: (picks: Readonly<Record<string, RuleValue>>, listed: number) => HTMLElement | null;
}

const A = DEFAULT_ADAPT_CONFIG, pct = (v: number): string => `${Math.round(v * 100)}%`;

/** Picks not yet confirmed (rule id → value), kept while the section is open. */
let draft: Record<string, RuleValue> = {};
let said = '';
/** The rulebook picks not confirmed yet, for a trial opened from another tab. */
export const pendingRules = (): Readonly<Record<string, RuleValue>> => draft;
/** Pick these again, not confirmed (a Look ahead's changes, put back). */
export const pickRules = (picks: Readonly<Record<string, RuleValue>>): void => { draft = { ...picks }; said = ''; };

export function rulesTab(o: RulesOptions): HTMLElement {
  const s = o.state(), league = leagueFor(s), rules = league.rules, year = s.clock.year, last = league.history.at(-1)?.year;
  // The season in progress on the record so far: its rules' stretches (a change since the last saved week: from the next).
  const cp = checkpointIn(s), inYear = cp && cp.year === year ? cp : null;
  const record = [...league.history, { year, rules, ...(inYear?.eras ? { eras: erasWith(inYear.eras, inYear.week + 1, rules) } : {}), ...((x) => (x.length ? { speeds: x } : {}))(stampSpeed(inYear?.season ?? { week: 0 } as Parameters<typeof stampSpeed>[0], s).speeds ?? []), ...((x) => (x.length ? { learning: x } : {}))(stampLearning(inYear?.season ?? { week: 0 } as Parameters<typeof stampLearning>[0], s).learning ?? []) }];
  const pending = withRules(rules, draft), changes = ruleChanges(rules, pending);
  const paced = speedLines(speedOf(s));
  const lastPlayed = league.history[league.history.length - 1]?.rules ?? {};

  const groups = ruleGroups().map((g) => el('section', { className: 'lg-sec lg-bare' }, [
    el('h2', { text: g.group }),
    el('div', { className: 'lg-rules' }, g.rules.map((r) => {
      const now = ruleValue(rules, r), picked = ruleValue(pending, r), was = ruleValue(lastPlayed, r);
      const status = picked !== now ? `Not confirmed: ${ruleWords(r, now)} → ${ruleWords(r, picked)}`
        : now !== was && league.history.length ? `Was ${ruleWords(r, was)} in ${last}` : picked === standardOf(r) ? 'The standard rule' : `Standard: ${ruleWords(r, standardOf(r))}`;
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
        el('span', { className: `lg-rule-status${picked !== now ? ' pending' : now !== was && league.history.length ? ' new' : ''}`, text: status }),
      ]);
    })),
  ]));

  const confirm = async (): Promise<void> => {
    if (o.busy()) return;
    const cur = o.state(), l = leagueFor(cur);
    await o.onConfirm(withLeague(cur, { ...l, rules: withRules(l.rules, draft) }));
    draft = {};
    said = 'Saved. The new rules apply from the next game.';
    o.redraw();
    window.scrollTo(0, 0);
  };
  // Back from the review (Not yet, or the bar's Back) lands where the rules were left.
  const review = (): void => { const back = returnTo(o.redraw); o.review([
    hero('New rules', 'From the next game on.', 'Commissioner'),
    el('section', { className: 'lg-sec ui-card' }, [el('h3', { text: 'Changes' }), el('ul', { className: 'lg-notes' }, changes.map((c) => el('li', { text: c.text })))]),
    ...((t) => (t ? [t] : []))(o.busy() ? null : o.trial?.(draft, changes.length)),
    el('p', { className: 'ui-note', text: `${sameFootball((adaptNow(s) ?? league.adapt)?.rulesKey ?? JSON.stringify(rules), JSON.stringify(pending)) ? 'Only the clock changes, so staffs carry on as in any other offseason.' : `${paced.length ? 'Staffs notice. At Normal speed, in the offseason they' : 'Every staff notices. In the offseason they'} keep ${pct(A.keepOnRuleChange)} of what they knew instead of ${pct(A.keep)}, and try ${A.invent.ruleChangeBoost === 2 ? 'twice' : `${A.invent.ruleChangeBoost} times`} as many new plays.${paced.length ? ` In this league: ${paced.join('; ')}.` : ''}`} Games already played keep the rules they were played under.` }),
    o.busy() ? el('p', { className: 'ui-error', text: 'Wait for the sim to finish before changing the rules.' }) : el('div', { className: 'ui-actionbar' }, [
      el('button', { className: 'ghost', text: 'Not yet', onClick: back }),
      (() => { const b = el('button', { text: 'Confirm', onClick: () => { b.disabled = true; b.textContent = 'Saving…'; void confirm(); } }); return b; })(),
    ]),
  ], back); };

  const toStandard = Object.fromEntries(ruleGroups().flatMap((g) => g.rules).map((r) => [r.id, standardOf(r)]));
  const log = rulesLog(record);
  return el('div', { className: 'lg-rulebook' }, [
    el('div', { className: 'lg-rules-intro' }, [
      el('p', { className: 'ui-note', text: 'You are the commissioner. A change applies from the next game; games already played keep the rules they were played under.' }),
      el('button', { className: 'ghost lg-small-btn', text: 'Pick the standard rules', onClick: () => stayPut(() => { draft = toStandard; said = ''; o.redraw(); }) }),
    ]),
    ...(said ? [el('p', { className: 'lg-said', text: said })] : []),
    ...groups,
    el('section', { className: 'lg-sec ui-card' }, [
      el('h3', { text: 'Rule changes' }),
      log.length ? el('ol', { className: 'cr-memory' }, log.map((e) => el('li', {}, [
        el('span', { className: 'cr-year', text: String(e.year) }),
        el('span', { text: `${e.week ? `${weekFrom(e.week).replace(/^./, (c) => c.toUpperCase())}: ` : ''}${e.changes.map((c) => c.text).join('; ')}` }),
      ]))) : el('p', { className: 'ui-note', text: 'None yet: the league plays the standard rules.' }),
    ]),
    // The review bar shows once something is picked, in thumb reach at the bottom.
    ...(changes.length ? [el('div', { className: 'ui-actionbar lg-review' }, [
      el('button', { className: 'ghost', text: 'Clear', onClick: () => stayPut(() => { draft = {}; o.redraw(); }) }),
      el('button', { text: `Review ${changes.length} change${changes.length === 1 ? '' : 's'}`, onClick: review }),
    ])] : []),
  ]);
}
