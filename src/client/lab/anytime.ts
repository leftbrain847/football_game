/**
 * The rules lab on Design, Rules, at any time (with a league or for quick games): what the rules in force make more
 * valuable. It reads the lab the league already has when its rules still stand, else runs one and keeps it for as long
 * as the app is open. Never saved to a league: its staffs weigh positions by the lab on file (usage/model.ts), so
 * looking must not change what they do. DOM only.
 */
import type { DeepPartial, GameConfig } from '../../../engine/src';
import type { FranchiseState } from '../../franchise';
import { DEFAULT_LAB_CONFIG, labHeadlines, labOf, rulesKey, type LabRecord } from '../../league/lab';
import { labIsCurrent, setupRules } from '../../league/lab/setup';
import { button } from '../ds/components';
import { returnTo } from '../nav/keep';
import { toast } from '../kit';
import { el } from '../ui';
import { LAB_DOWNS, openLabReport } from './report';
import { labPair } from './run';
import './lab.css';

export const LAB_ANYTIME = {
  /** Findings on the card; the report has them all. */
  heads: 3,
  /** Rule sets kept while the app is open, the newest. */
  kept: 4,
  words: {
    title: 'What’s working',
    /** `league`: these are a league's rules. */
    intro: (league: boolean): string => `Which plays and positions ${league ? 'this league’s rules' : 'your quick games’ rules'} make more valuable: ${DEFAULT_LAB_CONFIG.snaps} designed snaps between average teams, against the same snaps under the standard rules.`,
    run: 'Run the lab', open: 'See the report', running: 'Playing the lab’s snaps. This can take a minute.',
    standard: 'The rulebook, house rules and physics are the standard ones, so nothing is worth more or less than usual. The report shows how the standard game plays.',
    /** A league also bends bodies and coaches, which the lab's average men don't have. */
    average: 'The lab plays average men, so changed bodies and coaches don’t show in it.',
    calm: 'Nothing moved far from the standard game.',
    back: 'Back to Design',
  },
};

/** Progress of a run, and its result. A page that comes back while it runs picks it up again. */
interface Running { done: Promise<Pair>; at: [number, number]; tell: Set<(d: number, of: number) => void> }
const running = new Map<string, Running>();

type Pair = Pick<LabRecord, 'here' | 'standard'>;
/** The labs run this visit, by their rules, newest last. */
const kept = new Map<string, Pair>();
export function keepLab(key: string, pair: Pair): void {
  kept.delete(key);
  kept.set(key, pair);
  while (kept.size > LAB_ANYTIME.kept) kept.delete(kept.keys().next().value!);
}

/** The lab for these rules: the run already going, or a new one (`play`: how, for tests). */
export function labRun(key: string, rules: DeepPartial<GameConfig>, play: typeof labPair = labPair): Running {
  const going = running.get(key);
  if (going) return going;
  const r: Running = { at: [0, 1], tell: new Set(), done: Promise.resolve(null as never) };
  r.done = play(rules, null, (d, of) => { r.at = [d, of]; for (const f of r.tell) f(d, of); })
    .then((p) => { keepLab(key, p); return p; }).finally(() => running.delete(key));
  running.set(key, r);
  return r;
}

/** The rules in force and the lab for them, if there is one: a league's own (its lab on file while its rules stand), or `layer`. */
export function labAt(from: { state: FranchiseState } | { layer: DeepPartial<GameConfig> }): { rules: DeepPartial<GameConfig>; key: string; lab: Pair | null } {
  const rules = 'state' in from ? setupRules(from.state) : from.layer, key = rulesKey(rules);
  const filed = 'state' in from && labIsCurrent(from.state) ? labOf(from.state) : null;
  return { rules, key, lab: filed ?? kept.get(key) ?? null };
}

/** The card: run it, or what it found with the way to the whole report. `redraw`: the page it is on, for the way back. */
export function labCard(o: { from: () => Parameters<typeof labAt>[0]; league: boolean; redraw: () => void; play?: typeof labPair }): HTMLElement {
  const W = LAB_ANYTIME.words, root = el('section', { className: 'ds-card lab-any' });
  const report = (lab: Pair, bent: boolean): void => openLabReport(lab, bent, { back: returnTo(o.redraw), backLabel: W.back, staffs: false });
  const draw = (): void => {
    const { rules, key, lab } = labAt(o.from()), bent = key !== rulesKey({});
    const heads = lab && bent ? labHeadlines(lab.here, lab.standard, undefined, false).slice(0, LAB_ANYTIME.heads) : [];
    const status = el('p', { className: 'setup-status', text: '' }), bar = el('progress', { className: 'setup-progress' });
    status.setAttribute('role', 'status');
    bar.max = 1; bar.value = 0; bar.hidden = true;
    /** Run it, or watch the run this page left. `open`: go on to the report when it ends (the person asked just now). */
    const run = async (open: boolean): Promise<void> => {
      const r = labRun(key, rules, o.play), show = (d: number, of: number): void => { bar.max = of; bar.value = d; };
      go.disabled = true;
      bar.hidden = false;
      status.textContent = W.running;
      show(...r.at);
      r.tell.add(show);
      try {
        const pair = await r.done;
        // Left while it ran: what it found is kept for the next visit.
        if (!root.isConnected) return;
        if (open) report(pair, bent); else draw();
      } catch (e) { if (root.isConnected) { toast((e as Error).message, 'bad', 5000); draw(); } }
    };
    const go = button(lab ? W.open : W.run, () => { if (lab) report(lab, bent); else void run(true); }, 'secondary');
    root.replaceChildren(
      el('h3', { text: W.title }),
      el('p', { text: W.intro(o.league) }),
      ...(heads.length ? [el('ul', { className: 'lab-heads' }, heads.map((t) => el('li', { text: t }))), el('p', { className: 'lab-note', text: LAB_DOWNS })] : lab || !bent ? [el('p', { className: 'lab-note', text: bent ? W.calm : W.standard })] : []),
      ...(o.league ? [el('p', { className: 'lab-note', text: W.average })] : []),
      go, bar, status,
    );
    if (!lab && running.has(key)) void run(false);
  };
  draw();
  return root;
}
