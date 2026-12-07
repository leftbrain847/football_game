/**
 * League setup: the step between picking your team and the draft room, for a franchise that starts with a draft
 * (`pre_draft`, `full_draft`). Set the rules first (the sandbox, the commissioner's rulebook), see what's working under
 * them (the rules lab), play them yourself (Red v Blue), then draft. Everything applies from season 1
 * (src/league/lab/setup.ts); "Standard rules" skips it all. Before the draft opens, every staff studies the lab, so
 * their boards follow it. DOM only.
 */
import type { FranchiseState } from '../../franchise';
import { RULEBOOK, ruleChanges, ruleValue, type RuleValue } from '../../league/rulebook';
import { DEFAULT_LAB_CONFIG, labOf, rulesKey, withLab, type LabRecord } from '../../league/lab';
import { applySetup, labIsCurrent, setupRules, withStudy } from '../../league/lab/setup';
import { playTestLineups, playTestTeams } from '../../league/lab/playtest';
import { sandboxOf, tidySandbox, type SandboxSettings } from '../../league/sandbox';
import { withPosPrefs } from '../../franchise';
import { button, card, pageHeader, section } from '../ds/components';
import { appBar, page, toast } from '../kit';
import { el } from '../ui';
import { mountSandbox } from '../sandbox';
import { rulesTab } from '../league/rules';
import { setFaceSource } from '../faces';
import { runGame } from '../game/screen';
import { labPair } from './run';
import { openLabReport } from './report';
import './lab.css';

export interface SetupOptions {
  /** Save the franchise (resolves when stored). */
  save: (state: FranchiseState) => Promise<void>;
  /** On to the draft room with the franchise as set up. */
  onDone: (state: FranchiseState) => void;
  /** Leave (the franchise stays saved as it is; it opens in the draft room next time). */
  onLeave: () => void;
}

const app = (): HTMLElement | null => document.getElementById('app');
const show = (node: HTMLElement): void => { app()?.replaceChildren(node); window.scrollTo(0, 0); };

/** The league setup for `initial`, a franchise fresh from `startFranchise` with its draft not yet begun. */
export function openLeagueSetup(initial: FranchiseState, o: SetupOptions): void {
  // Every edit is applied to the franchise as it was made (reshaping players is not repeatable on top of itself).
  let sandbox: SandboxSettings = sandboxOf(initial), book: Record<string, RuleValue> = {};
  let state = initial, busy = false;
  const bent = (): boolean => rulesKey(setupRules(state)) !== rulesKey({}) || Object.keys(tidySandbox(sandbox)).length > 0;
  const apply = async (): Promise<void> => {
    const lab = labOf(state);
    state = applySetup(initial, sandbox, book);
    // A lab run under these very rules still holds (the sandbox reopened and applied unchanged).
    if (lab && labIsCurrent(withLab(state, lab))) state = withStudy(state, lab.here, lab.standard);
    await o.save(state);
  };

  function rulesList(): HTMLElement {
    const changes = ruleChanges({}, setupRules(state)).map((c) => c.text);
    const bodies = Object.keys(tidySandbox(sandbox).players ?? {}), coaches = Object.keys(tidySandbox(sandbox).coaches ?? {});
    if (bodies.length) changes.push(`Bodies reshaped: ${bodies.join(', ')}`);
    if (coaches.length) changes.push(`Coaches reshaped: ${coaches.length} setting${coaches.length === 1 ? '' : 's'}`);
    if (sandbox.aiLaterals) changes.push(`AI ball carriers lateral (${Math.round(sandbox.aiLaterals * 100)}% a tick)`);
    return changes.length ? el('ul', { className: 'setup-rules' }, changes.map((t) => el('li', { text: t })))
      : el('p', { className: 'lab-note', text: 'The standard rules. Nothing bent.' });
  }

  function step(title: string, text: string, label: string, go: () => void, kind: 'primary' | 'secondary' = 'secondary'): HTMLElement {
    return card([el('h3', { text: title }), el('p', { text }), button(label, go, kind)], { className: 'setup-step' });
  }

  function home(): void {
    const lab = labOf(state), current = !!lab && labIsCurrent(state);
    const status = el('p', { className: 'setup-status', text: '' });
    const bar = el('progress', { className: 'setup-progress' });
    bar.max = 1; bar.value = 0; bar.hidden = true;
    const toDraft = button('To the draft', () => void go(), 'primary');
    const standard = button('Standard rules', () => {
      if (bent() && !confirm('Set every rule back to the standard and go to the draft?')) return;
      void (async () => { await o.save(initial); o.onDone(initial); })();
    }, 'quiet');
    async function go(): Promise<void> {
      if (busy) return;
      busy = true;
      toDraft.disabled = true;
      try {
        let next = state;
        if (!bent()) next = withPosPrefs(withLab(initial, null), undefined);
        else if (!labIsCurrent(state)) next = await study(status, bar);
        await o.save(next);
        o.onDone(next);
      } catch (e) { toast((e as Error).message, 'bad', 5000); busy = false; toDraft.disabled = false; }
    }
    show(page(appBar({ kicker: 'New league', title: 'League setup', back: { label: 'Back to your franchises', onClick: o.onLeave } }), [
      pageHeader({ kicker: `${state.league.name} · before the draft`, title: 'League setup', sub: 'Set the rules before anyone is drafted. Everything here applies from season 1, and every staff studies what works under it before it drafts.' }),
      section({ title: 'Rules for season 1' }, [rulesList()]),
      el('div', { className: 'setup-steps' }, [
        step('Sandbox', 'Presets, house rules, physics, bodies and coaches: bend anything.', 'Open the sandbox', sandboxPage),
        step('Commissioner', 'Downs, yards to go, kickoffs, field goals, falling forward and more.', 'Open the rulebook', commissioner),
        step('What’s working', current ? 'The lab has run under these rules: see what it found.' : `A designed set of ${DEFAULT_LAB_CONFIG.snaps} snaps under these rules, against the same under standard rules: which plays and which position groups pay.`, current ? 'See the report' : 'Run the lab', () => void report(status, bar)),
        step('Play test', 'Red against Blue, two teams of average players, under these rules. You play; nothing counts.', 'Play test', playTest),
      ]),
      bar,
      status,
      el('div', { className: 'ui-actionbar' }, [standard, toDraft]),
    ], 'lab setup'));
  }

  /** Run the lab for the rules as they stand (progress on the page), keep it in the franchise and save. */
  async function study(status: HTMLElement, bar: HTMLProgressElement): Promise<FranchiseState> {
    bar.hidden = false;
    status.textContent = 'Every staff is studying the rules: playing the lab’s snaps…';
    const known = labOf(state)?.standard ?? null;
    const { here, standard } = await labPair(setupRules(state), known, (d, of) => { bar.max = of; bar.value = d; });
    state = withStudy(state, here, standard);
    await o.save(state);
    status.textContent = '';
    bar.hidden = true;
    return state;
  }

  async function report(status: HTMLElement, bar: HTMLProgressElement): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      if (!labIsCurrent(state)) await study(status, bar);
      const rec = labOf(state)!;
      openLabReport(rec, bent(), { back: home, backLabel: 'Back to league setup' });
    } catch (e) { toast((e as Error).message, 'bad', 5000); } finally { busy = false; }
  }

  function sandboxPage(): void {
    const root = app();
    if (!root) return;
    mountSandbox(root, {
      state: () => state, onBack: home, backLabel: 'Back to league setup',
      setup: { apply: async (s, b) => { sandbox = s; book = { ...book, ...b }; await apply(); } },
    });
    window.scrollTo(0, 0);
  }

  function commissioner(): void {
    // The rulebook reads the season it changes from the clock: the season this league plays first.
    const season = (): FranchiseState => ({ ...state, clock: { ...state.clock, year: state.clock.year + 1 } });
    const draw = (): void => show(page(appBar({ kicker: 'League setup', title: 'Commissioner', back: { label: 'Back to league setup', onClick: home } }), [
      rulesTab({
        state: season, busy: () => busy, redraw: draw,
        onConfirm: async (next) => {
          const rules = (next.extra?.['league'] as { rules?: Parameters<typeof ruleValue>[0] } | undefined)?.rules ?? {};
          book = Object.fromEntries(RULEBOOK.map((r) => [r.id, ruleValue(rules, r)]));
          await apply();
        },
        review: (body, back) => show(page(appBar({ kicker: 'League setup', title: 'Commissioner', back: { label: 'Back', onClick: back } }), body, 'lab')),
      }),
    ], 'lab'));
    draw();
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
