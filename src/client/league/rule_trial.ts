/**
 * "Try it first" on the review of a rule change: the games (src/league/rule_trial.ts) dealt to workers where there
 * are any, else played here one at a time with the page alive between them; then what clearly changed. Nothing is
 * saved. DOM only.
 */
import type { DeepPartial, GameConfig } from '../../../engine/src';
import { draftOf, type FranchiseState } from '../../franchise';
import { DEFAULT_RULE_TRIAL, trialContext, trialJobs, trialLine, trialRows, trialWords, type RuleTrialConfig, type TrialLine, type TrialRow } from '../../league/rule_trial';
import { playJob } from '../../league/season';
import { followedLines } from '../tips/followed';
import { tipBox } from '../tips/wait';
import { el } from '../ui';
import { learnPool } from './learn';
import type { SimPool } from './pool';

export const TRIAL_WORDS = {
  title: 'What it would do',
  why: (n: number): string => `Plays ${n} games under today’s rules and the same ${n} under yours, by coaches who haven’t adjusted yet. It can take a few minutes on a phone; leaving this page stops it. Nothing is saved.`,
  go: 'Try it first',
  at: (done: number, of: number): string => `${done} of ${of} games played`,
  same: 'No clear change',
  none: (n: number): string => `Nothing changed clearly in ${n} games. A small effect, or one that needs coaches to learn it, would not show here.`,
  later: 'Coaches learn a rule over the seasons, so these numbers can move. After you sim a season, your Team page lists what changed.',
  failed: 'The games couldn’t be played here.',
};

const nextTask = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));

/** Play the trial. `stopped`: the page was left (null comes back). A worker that fails: the rest is played here. */
export async function runTrial(state: FranchiseState, now: DeepPartial<GameConfig>, picked: DeepPartial<GameConfig>, onStep: (done: number, of: number) => void = () => {}, stopped: () => boolean = () => false, o: { cfg?: RuleTrialConfig; open?: () => SimPool | null } = {}): Promise<TrialRow[] | null> {
  const cfg = o.cfg ?? DEFAULT_RULE_TRIAL, jobs = trialJobs(state, cfg), of = 2 * jobs.length, sides: TrialLine[][] = [];
  let pool = (o.open ?? learnPool)();
  try {
    for (const [side, rules] of [now, picked].entries()) {
      const ctx = trialContext(state, rules), base = side * jobs.length;
      let lines: TrialLine[] | null = null;
      if (pool) {
        try {
          pool.setContext(side, ctx);
          lines = (await pool.play(side, jobs, (done) => { if (stopped()) pool?.close(); else onStep(base + done, of); })).map(trialLine);
        } catch (e) {
          if (stopped()) return null;
          console.warn('The trial’s workers failed; playing it here.', e);
          pool.close();
          pool = null;
        }
      }
      if (!lines) {
        lines = [];
        for (const job of jobs) {
          await nextTask();
          if (stopped()) return null;
          lines.push(trialLine(playJob(ctx, job)));
          onStep(base + lines.length, of);
        }
      }
      sides.push(lines);
    }
  } finally { pool?.close(); }
  return stopped() ? null : trialRows(sides[0]!, sides[1]!, cfg);
}

/** The rows as they read: what clearly changed, then the rest in one line. */
export function trialResult(rows: readonly TrialRow[], games: number): HTMLElement[] {
  const clear = rows.filter((r) => r.clear), rest = rows.filter((r) => !r.clear);
  if (!clear.length) return [el('p', { className: 'ui-note', text: TRIAL_WORDS.none(games) })];
  return [
    el('ul', { className: 'lg-notes' }, clear.map((r) => el('li', { text: trialWords(r) }))),
    ...(rest.length ? [el('p', { className: 'ui-note', text: `${TRIAL_WORDS.same}: ${rest.map((r) => r.label.split(',')[0]!.toLowerCase()).join(', ')}.` })] : []),
    el('p', { className: 'ui-note', text: TRIAL_WORDS.later }),
  ];
}

/** The review's part, or null when there are no teams to play it (a full draft still to come). */
export function trialSection(state: FranchiseState, now: DeepPartial<GameConfig>, picked: DeepPartial<GameConfig>, cfg: RuleTrialConfig = DEFAULT_RULE_TRIAL): HTMLElement | null {
  if (draftOf(state)?.kind === 'full') return null;
  const box = el('div', {}), root = el('section', { className: 'lg-sec ui-card lg-trial' }, [el('h3', { text: TRIAL_WORDS.title }), box]);
  box.setAttribute('aria-live', 'polite');
  const start = (): void => {
    const bar = el('progress', { className: 'lg-trial-bar' }), said = el('p', { className: 'ui-note' });
    const step = (done: number, of: number): void => { bar.max = of; bar.value = done; said.textContent = TRIAL_WORDS.at(done, of); };
    step(0, 2 * cfg.games);
    box.replaceChildren(bar, said, tipBox(() => followedLines(state)));
    void runTrial(state, now, picked, step, () => !root.isConnected, { cfg }).then(
      (rows) => { if (rows) box.replaceChildren(...trialResult(rows, cfg.games)); },
      (e: unknown) => { console.error(e); box.replaceChildren(el('p', { className: 'ui-error', text: TRIAL_WORDS.failed })); },
    );
  };
  box.replaceChildren(el('p', { className: 'ui-note', text: TRIAL_WORDS.why(cfg.games) }), el('button', { className: 'ghost', text: TRIAL_WORDS.go, onClick: start }));
  return root;
}
