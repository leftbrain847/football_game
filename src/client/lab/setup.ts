/**
 * League setup: the last step of a new franchise, whatever its start (J, 2026-12-22: every start opens on the rules).
 * A draft start goes on to the draft room, a preseason start to the hub. Set the rules first (one Rules entry: League rules, the sandbox with the commissioner's
 * rulebook as its first tab), see what's working under them (the rules lab), play them yourself (Red v Blue), then draft. Everything applies from season 1
 * (src/league/lab/setup.ts); "Standard rules" skips it all. Before the draft opens, every staff studies the lab, so
 * their boards follow it. DOM only.
 */
import type { FranchiseState } from '../../franchise';
import { RULEBOOK, ruleValue, type RuleValue } from '../../league/rulebook';
import { DEFAULT_LAB_CONFIG, labOf, rulesKey, withLab, type LabRecord } from '../../league/lab';
import { applySetup, firstSeasonOf, labIsCurrent, setupRules, withStudy } from '../../league/lab/setup';
import { playTestLineups, playTestTeams } from '../../league/lab/playtest';
import { sandboxOf, shapeArrivals, tidySandbox, type SandboxSettings } from '../../league/sandbox';
import { draftOf, withPosPrefs } from '../../franchise';
import { button, card, pageHeader } from '../ds/components';
import { appBar, page, toast } from '../kit';
import { el } from '../ui';
import { mountSandbox } from '../sandbox';
import { arrivalWords } from '../sandbox/shapes';
import { setFaceSource } from '../faces';
import { runGame } from '../game/screen';
import { labPair } from './run';
import { openLabReport } from './report';
import { withLearningOf } from '../../league/learning/made_on';
import { rulesSummary, setupChanges } from './rules_summary';
import { followedLines } from '../tips/followed';
import { tipBox } from '../tips/wait';
import './lab.css';

export interface SetupOptions {
  /** Save the franchise (resolves when stored). */
  save: (state: FranchiseState) => Promise<void>;
  /** On to the draft room with the franchise as set up. */
  onDone: (state: FranchiseState) => void;
  /** Leave (the franchise stays saved as it is; it opens in the draft room next time). */
  onLeave: () => void;
}

/** What the page says before a draft, and before a season that starts with full rosters. */
const SETUP_WORDS = {
  draft: { when: 'before the draft', sub: 'Set the rules before anyone is drafted. Everything here applies from season 1, and every staff studies what works under it before it drafts.', go: 'To the draft', skip: 'Set every rule back to the standard and go to the draft?' },
  preseason: { when: 'before the season', sub: 'Set the rules before the first game. Everything here applies from season 1.', go: 'Start the season', skip: 'Set every rule back to the standard and start the season?' },
} as const;

const app = (): HTMLElement | null => document.getElementById('app');
const show = (node: HTMLElement): void => { app()?.replaceChildren(node); window.scrollTo(0, 0); };

/** The league setup for `initial`, a franchise fresh from `startFranchise` with its draft not yet begun. */
export function openLeagueSetup(initial: FranchiseState, o: SetupOptions): void {
  // Every edit is applied to the franchise as it was made. Its players stay as they are unless he ticks the box (J, 2026-12-30).
  let sandbox: SandboxSettings = sandboxOf(initial), book: Record<string, RuleValue> = {};
  let state = initial, busy = false, reshaped = false;
  const drafts = !!draftOf(initial), W = drafts ? SETUP_WORDS.draft : SETUP_WORDS.preseason;
  // Classic or New learning is no rule to study or set back: the lab plays no league, and his pick stays through "Standard rules".
  const bent = (): boolean => rulesKey(setupRules(state)) !== rulesKey({}) || Object.keys(tidySandbox({ ...sandbox, learning: undefined })).length > 0;
  const plain = (): FranchiseState => withLearningOf(initial, sandbox.learning);
  /** When the bodies set here show up, for the Rules card ('' with every shape at the standard). */
  const bodiesWhen = (): string => {
    const shapes = tidySandbox(sandbox).players ?? {}, first = arrivalWords(shapeArrivals(initial, shapes, true), shapes);
    return !first ? '' : reshaped ? ' Every player in the league gets the new shapes.' : ` ${first}`;
  };
  const apply = async (): Promise<void> => {
    const lab = labOf(state);
    state = applySetup(initial, sandbox, book, { reshapeNow: reshaped });
    // A lab run under these very rules still holds (the sandbox reopened and applied unchanged).
    if (lab && labIsCurrent(withLab(state, lab))) state = withStudy(state, lab.here, lab.standard);
    await o.save(state);
  };

  function step(title: string, text: string, label: string, go: () => void, kind: 'primary' | 'secondary' = 'secondary', className = ''): HTMLElement {
    return card([el('h3', { text: title }), el('p', { text }), button(label, go, kind)], { className: `setup-step${className ? ` ${className}` : ''}` });
  }

  function home(): void {
    const lab = labOf(state), current = !!lab && labIsCurrent(state);
    const status = el('p', { className: 'setup-status', text: '' });
    const bar = el('progress', { className: 'setup-progress' });
    bar.max = 1; bar.value = 0; bar.hidden = true;
    // A tip while the lab runs, above the buttons that stay at the bottom.
    const waiting = el('div', { className: 'setup-tips' });
    const toDraft = button(W.go, () => void go(), 'primary');
    const standard = button('Standard rules', () => {
      if (bent() && !confirm(W.skip)) return;
      void (async () => { const s = plain(); await o.save(s); o.onDone(s); })();
    }, 'quiet');
    async function go(): Promise<void> {
      if (busy) return;
      busy = true;
      toDraft.disabled = true;
      try {
        let next = state;
        if (!bent()) next = withPosPrefs(withLab(plain(), null), undefined);
        // The lab informs the staffs' draft boards: with no draft on there is nobody to tell.
        else if (drafts && !labIsCurrent(state)) next = await study(status, bar, waiting);
        await o.save(next);
        o.onDone(next);
      } catch (e) { toast((e as Error).message, 'bad', 5000); busy = false; toDraft.disabled = false; }
    }
    show(page(appBar({ kicker: 'New league', title: 'League setup', back: { label: 'Back to your franchises', onClick: o.onLeave } }), [
      pageHeader({ kicker: `${state.league.name} · ${W.when}`, title: 'League setup', sub: W.sub }),
      el('div', { className: 'setup-steps' }, [
        // One Rules entry (J, 2026-12-11): the rulebook, presets, house rules, physics, bodies and coaches on one screen.
        step('Rules for season 1', rulesSummary(setupChanges(state, sandbox)) + bodiesWhen(), 'Open the rules', rulesPage, 'secondary', 'setup-rules-card'),
        step('What’s working', current ? 'The lab has run under these rules: see what it found.' : `A designed set of ${DEFAULT_LAB_CONFIG.snaps} snaps under these rules, against the same under standard rules: which plays and which position groups pay.`, current ? 'See the report' : 'Run the lab', () => void report(status, bar, waiting)),
        step('Play test', 'Red against Blue, two teams of average players, under these rules. You play; nothing counts.', 'Play test', playTest),
      ]),
      bar,
      status,
      waiting,
      el('div', { className: 'ui-actionbar' }, [standard, toDraft]),
    ], 'lab setup'));
  }

  /** Run the lab for the rules as they stand (progress on the page), keep it in the franchise and save. */
  async function study(status: HTMLElement, bar: HTMLProgressElement, waiting: HTMLElement): Promise<FranchiseState> {
    bar.hidden = false;
    status.textContent = 'Every staff is studying the rules: playing the lab’s snaps…';
    const tips = tipBox(() => followedLines(state));
    waiting.appendChild(tips);
    // Its progress and the tip are under the buttons on a phone until the page is scrolled.
    waiting.scrollIntoView?.({ block: 'center' });
    const known = labOf(state)?.standard ?? null;
    const { here, standard } = await labPair(setupRules(state), known, (d, of) => { bar.max = of; bar.value = d; }).finally(() => tips.remove());
    state = withStudy(state, here, standard);
    await o.save(state);
    status.textContent = '';
    bar.hidden = true;
    return state;
  }

  async function report(status: HTMLElement, bar: HTMLProgressElement, waiting: HTMLElement): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      if (!labIsCurrent(state)) await study(status, bar, waiting);
      const rec = labOf(state)!;
      openLabReport(rec, bent(), { back: home, backLabel: 'Back to league setup' });
    } catch (e) { toast((e as Error).message, 'bad', 5000); } finally { busy = false; }
  }

  /** League rules for season 1: the sandbox's tabs with the commissioner's rulebook first (src/client/sandbox). */
  function rulesPage(): void {
    const root = app();
    if (!root) return;
    mountSandbox(root, {
      state: () => state, busy: () => busy, onBack: home, backLabel: 'Back to league setup',
      setup: {
        before: initial, reshaped: () => reshaped, book: () => book,
        apply: async (s, b, everyone) => { sandbox = s; reshaped = everyone; book = { ...book, ...b }; await apply(); },
        rulebook: {
          // The rulebook reads the season it changes from the clock: the season this league plays first.
          state: () => ({ ...state, clock: { ...state.clock, year: firstSeasonOf(state) } }),
          onConfirm: async (next) => {
            const rules = (next.extra?.['league'] as { rules?: Parameters<typeof ruleValue>[0] } | undefined)?.rules ?? {};
            book = Object.fromEntries(RULEBOOK.map((r) => [r.id, ruleValue(rules, r)]));
            await apply();
          },
        },
      },
    });
    window.scrollTo(0, 0);
  }

  function playTest(): void {
    const [red, blue] = playTestTeams(), rules = setupRules(state);
    // Made-up players: no portraits. The league's pending rules, tries included, never the device's.
    setFaceSource(null);
    runGame(red, blue, () => { setFaceSource(state); home(); }, { lineups: playTestLineups(), layer: rules, leagueRules: true });
  }

  home();
}

/**
 * The report from the draft room: the lab on file, or run now if it never ran or the rules changed since (kept in
 * the franchise and saved). `back` gets the franchise as it is then. Leaving while it runs drops the run.
 */
export async function draftRoomReport(state: FranchiseState, back: (s: FranchiseState) => void, save: (s: FranchiseState) => Promise<void>): Promise<void> {
  let s = state, rec: LabRecord | null = labOf(s);
  if (!rec || !labIsCurrent(s)) {
    let left = false;
    const bar = el('progress', { className: 'setup-progress' });
    bar.max = 1; bar.value = 0;
    show(page(appBar({ kicker: 'Rules lab', title: 'What’s working', back: { label: 'Back to the draft', onClick: () => { left = true; back(state); } } }), [
      pageHeader({ kicker: 'Rules lab', title: 'What’s working', sub: 'Playing the lab’s snaps under this league’s rules…' }),
      bar,
      tipBox(() => followedLines(s)),
    ], 'lab'));
    try {
      const { here, standard } = await labPair(setupRules(s), rec?.standard ?? null, (d, of) => { bar.max = of; bar.value = d; });
      if (left) return;
      s = withStudy(s, here, standard);
      await save(s);
      rec = labOf(s)!;
    } catch (e) {
      if (!left) { toast((e as Error).message, 'bad', 5000); back(state); }
      return;
    }
  }
  const bent = rulesKey(setupRules(s)) !== rulesKey({});
  openLabReport(rec, bent, { back: () => back(s), backLabel: 'Back to the draft' });
}
