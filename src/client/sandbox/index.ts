/**
 * The Sandbox: everything a person can bend, on one screen (DOM only; the rules are `src/league/sandbox/`).
 * Presets · Players (body and rating distributions per position) · House rules (each one large
 * sentence, every word tapped to change, `sentence.ts`; no code) · Physics · Coaches. In a league, changes apply from the next game (draft classes from the
 * next offseason); outside one, they're the exhibition settings for games on the game screen (localStorage).
 * `mountSandbox(root, ctx)` draws it into `root`.
 */
import { markRoute } from '../shell/shell';
import {
  customRuleWords, type CustomRule,
} from '../../../engine/src';
import { POSITIONS, type Position } from '../../franchise';
import type { FranchiseState } from '../../franchise/types';
import { RULEBOOK, ruleWords, type RuleValue } from '../../league/rulebook';
import { franchiseOf, leagueOf, worldOf } from '../../league/saved';
import {
  AI_LATERAL_MAX, COACH_PARAMS, MEASURES, MEASURE_LABELS, PHYSICS, PRACTICE, SANDBOX_PRESETS, applySandbox, coachLimits, coachValue,
  houseRuleNotes, houseRuleProblems, limitsOf, pendingConfig, measureText, physicsLimits, physicsWords, practiceSnapsOf, sandboxOf, standardCoachDist, standardDist,
  tidySandbox, withPreset, type CoachParam, type Measure, type PhysicsId, type SandboxSettings,
} from '../../league/sandbox';
import { addScoutingClass } from '../../league/offseason';
import { tryRule, type TryItResult } from '../../league/sandbox/tryit';
import { startTryRun, type TryRunResult } from '../../league/sandbox/tryrun';
import { filmPlayer } from '../league/playview';
import '../league/league.css';
import { ruleSentence } from './sentence';
import { overallOf } from '../../franchise';
import { rulesTab } from '../league/rules';
import { button, pageHeader, section, segmented } from '../ds/components';
import { appBar, page, sheet, tabs, toast } from '../kit';
import { el } from '../ui';
import { stayPut } from '../nav/keep';
import { distEditor } from './boxplot';
import { loadExhibition, loadExhibitionBook, saveExhibition, saveExhibitionBook } from './store';
import { sandboxTabs, type SandboxTab } from './tabs';
import { playTryRun, tryRunView } from './tryrun';
import { PRACTICE_LEAD, practiceWords, whatCounts } from './wording';
import './sandbox.css';

export type { SandboxTab } from './tabs';

export interface SandboxContext {
  /** A league's franchise: changes apply to it from the next game (J, 2026-12-11). Absent: the exhibition settings. */
  state?: () => FranchiseState;
  save?: (next: FranchiseState) => void | Promise<void>;
  onBack: () => void;
  backLabel?: string;
  tab?: SandboxTab;
  /** A league sim is running: the rulebook can't change under it. */
  busy?: () => boolean;
  /** The bottom bar's tab to light (default League; Design opens it too). */
  route?: 'league' | 'design';
  /**
   * League setup before the first draft (src/client/lab/setup.ts): applying hands the settings and any rulebook picks
   * here instead (they apply from season 1, every player reshaped now), and the words say so. The Rulebook tab reads
   * `rulebook.state` (the season it changes is season 1) and confirms through `rulebook.onConfirm`.
   */
  setup?: {
    apply: (settings: SandboxSettings, rulebook: Record<string, RuleValue>) => Promise<void>;
    rulebook: { state: () => FranchiseState; onConfirm: (next: FranchiseState) => Promise<void> };
  };
}

const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Draw the Sandbox into `root`. Returns a function that redraws it. */
export function mountSandbox(root: HTMLElement, ctx: SandboxContext): () => void {
  const league = !!ctx.state;
  let tab: SandboxTab = ctx.tab ?? 'presets';
  let draft: SandboxSettings = clone(league ? sandboxOf(ctx.state!()) : loadExhibition(storage()));
  let saved = JSON.stringify(tidySandbox(draft));
  /**
   * Commissioner rules a preset sets (rulebook id → value). In a league they're picks applied with the rest, then the
   * league's rulebook holds them; outside one, they're the exhibition games' own and stay saved here.
   */
  let book: Record<string, RuleValue> = league ? {} : loadExhibitionBook(storage());
  let savedBook = JSON.stringify(book);
  let reshapeNow = false;
  let pos: Position = 'RB';
  const tries = new Map<number, TryItResult | TryRunResult>();
  /** Outside a league no team practices, so the size is only for Try it and isn't a setting to save. */
  let quickSnaps: number = PRACTICE.standard;

  /** The rules house rules will play under once applied: the league's rulebook, pending picks, then this draft. */
  const pending = () => pendingConfig((league ? leagueOf(ctx.state!())?.rules : undefined) ?? {}, book, draft);
  const dirty = (): boolean => JSON.stringify(tidySandbox(draft)) !== saved || JSON.stringify(book) !== savedBook || reshapeNow;
  const edit = (f: (d: SandboxSettings) => void, redraw = false): void => { f(draft); paintBar(); if (redraw) stay(); };
  /** A change that redraws the tab: the page stays where it is (nav/keep.ts). A tab switch goes to the top instead. */
  const stay = (): void => stayPut(draw);

  const bar = el('div', { className: 'sb-applybar' });
  function paintBar(): void {
    const n = changeCount();
    const apply = button(ctx.setup ? 'Apply from season 1' : league ? 'Apply from the next game' : 'Save for quick games', () => void applyNow(), 'primary');
    apply.disabled = !dirty();
    bar.replaceChildren(el('span', { className: 'sb-applybar-txt', text: dirty() ? `${n} change${n === 1 ? '' : 's'} not applied yet` : n ? `${n} change${n === 1 ? '' : 's'} in effect` : 'Nothing bent: the standard game' }), apply);
  }
  function changeCount(): number {
    const t = tidySandbox(draft);
    return Object.values(t.players ?? {}).reduce((a, m) => a + Object.keys(m ?? {}).length, 0) + Object.keys(t.coaches ?? {}).length + Object.keys(t.physics ?? {}).length + (t.houseRules?.length ?? 0) + (t.aiLaterals ? 1 : 0) + (t.practiceSnaps ? 1 : 0) + Object.keys(book).length;
  }

  async function applyNow(): Promise<void> {
    const problems = houseRuleProblems(draft.houseRules ?? [], pending());
    if (ctx.setup) {
      await ctx.setup.apply(tidySandbox(draft), book);
      toast('Applied: the league plays season 1 this way.');
    } else if (league) {
      const st = ctx.state!();
      let w = worldOf(st);
      if (Object.keys(book).length) {
        const { rules } = withPreset({ rules: w.rules, sandbox: {} }, { id: 'x', label: '', blurb: '', rulebook: book, settings: {} });
        w = { ...w, rules };
      }
      w = applySandbox(w, draft, { reshapeNow });
      await ctx.save?.(franchiseOf(w, st.userTeamId));
      toast(reshapeNow ? 'Applied from the next game. Every player reshaped now.' : 'Applied from the next game.');
    } else {
      saveExhibition(storage(), draft);
      saveExhibitionBook(storage(), book);
      toast('Saved: your next game plays with these.');
    }
    if (problems.length) toast(`${problems.length} house rule${problems.length === 1 ? '' : 's'} can never fire (see House rules).`, 'bad', 3600);
    saved = JSON.stringify(tidySandbox(draft));
    if (league) book = {};
    savedBook = JSON.stringify(book);
    reshapeNow = false;
    // Left while it saved (Back, another tab of the app): nothing to redraw.
    if (shown?.isConnected) stay();
  }

  // In a league, League setup included, the commissioner's rulebook is a tab here, so every rule the league plays
  // under is on one screen: League rules (J, 2026-12-07 and 2026-12-11).
  const rulebookHere = league;
  const TABS = sandboxTabs(league);

  /** The page last drawn: gone from the document once the person has left the sandbox. */
  let shown: HTMLElement | null = null;
  function draw(): void {
    if (tab === 'rulebook' && !rulebookHere) tab = 'presets';
    const body = tab === 'rulebook' ? rulebook() : tab === 'presets' ? presets() : tab === 'players' ? players() : tab === 'rules' ? rules() : tab === 'physics' ? physics() : coaches();
    paintBar();
    const title = rulebookHere ? 'League rules' : 'Rules';
    root.replaceChildren(shown = page(appBar({ kicker: ctx.setup ? 'League setup' : league ? 'League' : 'Quick games', title, back: { label: ctx.backLabel ?? 'Back', onClick: ctx.onBack } }), [
      pageHeader({ kicker: ctx.setup ? `${ctx.state!().league.name} · from season 1` : league ? `${ctx.state!().league.name} · from the next game` : 'Quick games and mini games on this device', title, sub: tab === 'rules' ? undefined : ctx.setup ? 'Every rule season 1 plays under: the rulebook, house rules, physics, bodies and coaches. Nothing is refused for balance; untouched, the game is exactly the standard.' : rulebookHere ? 'Every rule your league plays under: the rulebook, house rules, physics, bodies and coaches. Nothing is refused for balance; untouched, the game is exactly the standard.' : 'Bend anything: bodies, rules, physics, coaches. Nothing is refused for balance; untouched, the game is exactly the standard.' }),
      tabs(TABS, tab, (t) => { tab = t; draw(); window.scrollTo(0, 0); }),
      body,
      ...(tab === 'rulebook' ? [] : [bar]),
    ], 'sb'));
  }

  // ---------- Rulebook (the commissioner's, with its own review and confirm) ----------
  function rulebook(): HTMLElement {
    return rulesTab({
      state: ctx.setup?.rulebook.state ?? ctx.state!, busy: ctx.busy ?? (() => false),
      onConfirm: async (next) => { await (ctx.setup ? ctx.setup.rulebook.onConfirm(next) : ctx.save?.(next)); },
      redraw: () => { tab = 'rulebook'; draw(); },
      review: (kids, back) => {
        root.replaceChildren(shown = page(appBar({ kicker: 'Commissioner', title: 'Review', back: { label: 'Back to the rules', onClick: back } }), kids, 'sb'));
        window.scrollTo(0, 0);
      },
    });
  }

  // ---------- Presets ----------
  function presets(): HTMLElement {
    const picks = Object.entries(book).flatMap(([id, v]) => { const r = RULEBOOK.find((x) => x.id === id); return r ? [`${r.label}: ${ruleWords(r, v)}`] : []; });
    const own = !league && picks.length ? [el('div', { className: 'sb-book ds-card' }, [
      el('p', { className: 'sb-lede', text: `Rules for your quick games: ${picks.join(' · ')}.` }),
      button('Standard rules', () => { book = {}; stay(); }, 'secondary'),
    ])] : [];
    return el('div', { className: 'sb-presets' }, [...own, ...SANDBOX_PRESETS.map((p) => {
      const sets: string[] = [];
      for (const [id, v] of Object.entries(p.rulebook ?? {})) { const r = RULEBOOK.find((x) => x.id === id); if (r) sets.push(`${r.label}: ${ruleWords(r, v)}`); }
      for (const [id, v] of Object.entries(p.settings.physics ?? {})) { const s = PHYSICS.find((x) => x.id === id)!; sets.push(`${s.label}: ${physicsWords(s, v!)}`); }
      for (const r of p.settings.houseRules ?? []) sets.push(customRuleWords(r));
      if (p.settings.players) sets.push(`Bodies: ${Object.keys(p.settings.players).join(', ')}`);
      if (p.settings.coaches) sets.push(`Coaches: ${Object.keys(p.settings.coaches).map((k) => COACH_PARAMS.find((c) => c.id === k)!.label).join(', ')}`);
      if (p.settings.aiLaterals) sets.push('AI carriers lateral');
      const use = button('Use this', () => {
        const next = withPreset({ rules: {}, sandbox: draft }, p);
        draft = league ? next.sandbox : { ...next.sandbox, players: draft.players, coaches: draft.coaches };
        if (p.rulebook) book = { ...book, ...p.rulebook };
        toast(`${p.label}: in the sandbox. ${league ? 'Apply' : 'Save'} to keep it.`);
        stay();
      }, 'secondary');
      return el('article', { className: 'sb-preset ds-card' }, [
        el('h3', { className: 'sb-preset-title', text: p.label }),
        el('p', { className: 'sb-preset-blurb', text: p.blurb }),
        el('ul', { className: 'sb-preset-sets' }, sets.map((s) => el('li', { text: s }))),
        ...(!league && p.settings.players ? [el('p', { className: 'sb-note', text: 'Bodies apply in a league only.' })] : []),
        use,
      ]);
    })]);
  }

  // ---------- Players ----------
  function players(): HTMLElement {
    const shape = (draft.players ??= {});
    const posPick = segmented(POSITIONS.map((p) => ({ id: p, label: p })), pos, (p) => { pos = p; stay(); }, 'Position');
    const editors = MEASURES.map((m: Measure) => {
      const std = standardDist(pos, m), lim = limitsOf(pos, m), L = MEASURE_LABELS[m];
      const step = m === 'heightIn' ? 0.5 : 1;
      return distEditor({
        title: L.label, help: L.help, value: shape[pos]?.[m] ?? std, standard: std, limits: lim, step,
        fmt: (v) => measureText(m, v),
        note: (d) => (m !== 'heightIn' && m !== 'weightLb' && d.max > 99 ? 'Past 99: the engine counts it (up to 3.5× a 100’s edge).' : m === 'heightIn' ? heightNote() : null),
        onChange: (d) => edit((s) => { (s.players ??= {})[pos] = { ...(s.players![pos] ?? {}), [m]: d }; }),
      });
    });
    const now = el('input');
    now.type = 'checkbox';
    now.checked = reshapeNow;
    now.addEventListener('change', () => { reshapeNow = now.checked; paintBar(); });
    const preview = el('div', { className: 'sb-preview' });
    const previewBtn = button('Preview next draft class', () => {
      const st = ctx.state!();
      const withShape = { ...st, extra: { ...st.extra, sandbox: tidySandbox(draft) } };
      const { state, ids, testing } = addScoutingClass(withShape, st.clock.year + 1);
      const at = ids.map((id) => state.players[id]!).filter((p) => p.position === pos).slice(0, 8);
      preview.replaceChildren(el('table', { className: 'ds-table sb-preview-table' }, [
        el('thead', {}, [el('tr', {}, ['Player', 'Ht', 'Wt', '40', 'Spd', 'Str', 'Ovr'].map((h) => el('th', { text: h })))]),
        el('tbody', {}, at.map((p) => el('tr', {}, [
          el('td', { text: `${p.firstName} ${p.lastName}` }), el('td', { className: 'num', text: measureText('heightIn', p.heightIn) }), el('td', { className: 'num', text: String(p.weightLb) }), el('td', { className: 'num', text: testing[p.id]?.forty.toFixed(2) ?? '–' }),
          el('td', { className: 'num', text: String(p.ratings.speed) }), el('td', { className: 'num', text: String(p.ratings.strength) }), el('td', { className: 'num', text: String(overallOf(p.position, p.ratings)) }),
        ]))),
      ]));
    }, 'secondary');
    return el('div', { className: 'sb-players' }, [
      section({ title: 'Position', sub: ctx.setup ? 'Each position has its own shapes. Every player in the league, this draft’s pool included, is reshaped when you apply.' : 'Each position has its own shapes. Draft classes from the next offseason come out this way.' }, [posPick]),
      el('div', { className: 'sb-editors' }, editors),
      section({ title: 'Sample players', sub: `What ${pos}s in next year’s class would look like (seeded: the same class every time).` }, [previewBtn, preview]),
      ...(ctx.setup ? [] : [el('label', { className: 'sb-check' }, [now, el('span', { text: 'Also reshape every player in the league now (a brand-new league under these shapes).' })])]),
    ]);
  }

  /** Whether height does anything in play yet (the Physics › Height dials), in words. */
  function heightNote(): string {
    const on = PHYSICS.filter((p) => p.group === 'Height' && (draft.physics?.[p.id] ?? 0) > 0).map((p) => p.label.replace('Height: ', ''));
    return on.length ? `Height counts in play: ${on.join(', ')} (Physics › Height).` : 'Height counts in play only when you turn it on under Physics › Height (catch reach, jump balls, batted passes, tackle leverage, stride).';
  }

  // ---------- House rules ----------
  /** Each rule card's problem painter, so the laterals dial can repaint its notes. */
  let repaints: (() => void)[] = [];
  function rules(): HTMLElement {
    const list = (draft.houseRules ??= []);
    repaints = [];
    const lat = el('input', { className: 'sb-range' });
    lat.type = 'range'; lat.min = '0'; lat.max = String(AI_LATERAL_MAX); lat.step = '0.002'; lat.value = String(draft.aiLaterals ?? 0);
    lat.setAttribute('aria-label', 'AI laterals');
    const latWords = el('span', { className: 'sb-dial-val num', text: latText(draft.aiLaterals ?? 0) });
    lat.addEventListener('input', () => { const v = Number(lat.value); latWords.textContent = latText(v); edit((s) => { s.aiLaterals = v; }); repaints.forEach((f) => f()); });
    const cards = list.map((r, i) => ruleCard(r, i));
    const add = button('Add a house rule', () => { list.push({ when: [{ id: 'move', n: 0 }, { id: 'brokenTackle' }], then: { id: 'offensePoints', n: 1 } }); edit(() => {}, true); }, list.length ? 'secondary' : 'primary', 'sb-add');
    return el('div', { className: 'sb-rules' }, [
      el('p', { className: 'sb-lede', text: list.length ? 'Tap any word to change it.' : 'A house rule is one sentence: when something happens on a snap, this is what it’s worth. You write it by tapping its words.' }),
      ...cards,
      ...(list.length > 1 ? [el('p', { className: 'sb-note', text: 'If two rules fit the same snap, the one higher up counts.' })] : []),
      add,
      ...(list.length && league ? [practice()] : []),
      el('div', { className: 'sb-dial ds-card' }, [el('div', { className: 'sb-dial-head' }, [el('h3', { className: 'sb-ed-title', text: 'AI laterals to start' }), latWords]), el('p', { className: 'sb-ed-help', text: league ? 'Where the computer’s ball carriers start: how often they pitch it to a teammate. Coaches then learn how often to lateral from what laterals earn on film, like every other call, so a rule that pays for laterals gets them in time.' : 'How often the computer’s ball carriers pitch it to a teammate in your quick games.' }), lat]),
    ]);
  }
  const snapsNow = (): number => (league ? practiceSnapsOf(draft) : quickSnaps);
  const snapsText = (n: number): string => `${n.toLocaleString('en-US')} snaps`;
  /** The words that say how many snaps, tapped to choose: every rule's Try it and, in a league, the teams' practice. */
  function snapsWord(): HTMLElement {
    const n = el('button', { className: 'sb-tap part', onClick: () => {
      const sh = sheet('How many practice snaps', () => n.focus({ preventScroll: true }));
      sh.root.classList.add('sb-pick');
      sh.body.replaceChildren(el('p', { className: 'sb-pick-why', text: PRACTICE_LEAD }), el('div', { className: 'sb-pick-list' }, PRACTICE.sizes.map((size) => {
        const b = el('button', { className: `sb-pick-item${size === snapsNow() ? ' on' : ''}`, onClick: () => {
          if (league) edit((d) => { d.practiceSnaps = size; }); else quickSnaps = size;
          repaints.forEach((f) => f());
          sh.close();
        } }, [el('span', { className: 'sb-pick-label', text: snapsText(size) }), el('span', { className: 'sb-pick-help', text: practiceWords(size, league) })]);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(size === snapsNow()));
        return b;
      })));
    } });
    n.type = 'button';
    const paint = (): void => { n.textContent = snapsText(snapsNow()); n.setAttribute('aria-label', `${snapsText(snapsNow())}. Change how many`); };
    paint();
    repaints.push(paint);
    return n;
  }
  /** A league's own practice under the house rules, said once for all of them. */
  function practice(): HTMLElement {
    return el('section', { className: 'sb-practice' }, [
      el('p', { className: 'sb-say small' }, [el('span', { text: 'Teams practice your house rules for ' }), snapsWord(), el('span', { text: '.' })]),
      el('p', { className: 'sb-note', text: 'Twice over before the first season under a rule, half as long before each season after, and what they learn adds up. A rule that seldom pays gets up to double. It’s the same number Try it uses.' }),
    ]);
  }
  function latText(v: number): string { return v <= 0 ? 'Never' : `${+(v * 100).toFixed(1)}% a tick`; }

  function ruleCard(r: CustomRule, i: number): HTMLElement {
    const list = draft.houseRules!;
    const problems = el('ul', { className: 'sb-problems' });
    const counts = el('div', { className: 'sb-counts' });
    counts.setAttribute('aria-live', 'polite');
    const paintProblems = (): void => {
      const ps = houseRuleProblems([r], pending())[0]?.problems ?? [];
      const notes = ps.length ? [] : houseRuleNotes(r, draft, league);
      problems.replaceChildren(...ps.map((p) => el('li', { text: p })), ...notes.map((p) => el('li', { className: 'sb-note', text: p })));
      counts.replaceChildren(...(ps.length ? [] : whatCounts(r)).map((t) => el('p', { text: t })));
      on.checked = !r.off;
    };
    /** Bumped when a running tryout of this rule should stop (the rule changed). A redraw drops the card, and its run with it. */
    let tryTurn = 0;
    const changed = (): void => { tries.delete(i); tryTurn++; paintTry(undefined); paintProblems(); edit(() => {}); };
    const sentence = ruleSentence(r, { config: pending, changed });
    const name = el('input', { className: 'sb-name' });
    name.type = 'text'; name.maxLength = 60; name.placeholder = 'Name it (optional)'; name.value = r.name ?? '';
    name.addEventListener('change', () => { if (name.value.trim()) r.name = name.value.trim(); else delete r.name; edit(() => {}); });
    const on = el('input');
    on.type = 'checkbox'; on.checked = !r.off;
    on.addEventListener('change', () => { if (on.checked) delete r.off; else r.off = true; sentence.paint(); changed(); });
    paintProblems();
    const result = el('div', { className: 'sb-try' });
    const paintTry = (res: TryItResult | TryRunResult | undefined): void => {
      if (!res) { result.replaceChildren(); return; }
      if ('windows' in res) { result.replaceChildren(...tryRunView(res)); return; }
      const pct = Math.round((100 * res.fired) / Math.max(1, res.snaps));
      const kids: Node[] = [el('b', { className: 'sb-try-head', text: res.fired ? `Fired on ${res.fired} of ${res.snaps} snaps (${pct}%)` : `Didn’t fire in ${res.snaps} snaps` })];
      for (const w of res.raised) kids.push(el('p', { className: 'sb-try-raised', text: w }));
      if (!res.fired) kids.push(el('p', { text: 'Its conditions may be too rare together, or need a situation the tryout doesn’t reach. It stays in the rules either way.' }));
      if (res.examples.length) kids.push(el('ul', { className: 'sb-try-list' }, res.examples.map((t) => el('li', { text: t }))));
      if (res.film) {
        const film = filmPlayer(res.film);
        const cap = film.querySelector('.lg-film-cap');
        if (cap) cap.textContent = `The first snap it fired on: ${res.filmWords ?? ''}`;
        kids.push(el('div', { className: 'sb-try-film' }, [film]));
      }
      result.replaceChildren(...kids);
    };
    paintTry(tries.get(i));
    const busyTry = (on: boolean): void => { oneBtn.disabled = on; tryBtn.textContent = on ? 'Stop' : 'Try it'; };
    const note = el('p', { className: 'sb-note' });
    note.setAttribute('role', 'status');
    const seed = (): number => (league ? ctx.state!().seed : 1);
    let running = 0;
    // A sized run: played a slice at a time, the page free in between; dropped if stopped, the rule changes or the card goes.
    const tryBtn = button('', () => {
      if (running && running === tryTurn) { tryTurn++; return; }
      const size = snapsNow(), turn = running = ++tryTurn;
      const alive = (): boolean => turn === tryTurn && result.isConnected;
      note.textContent = 'Playing snaps…';
      result.replaceChildren(note);
      busyTry(true);
      const over = (): void => { if (running === turn) { running = 0; busyTry(false); } };
      void playTryRun(startTryRun(r, draft, seed(), { size }), (n) => { note.textContent = `Playing snaps… ${n.toLocaleString('en-US')} of ${size.toLocaleString('en-US')}`; }, alive).then((res) => {
        if (res && alive()) tries.set(i, res);
        if (running === turn && result.isConnected) paintTry(tries.get(i));
        over();
      }, (e: unknown) => {
        if (result.isConnected) result.replaceChildren(el('p', { className: 'sb-note', text: `The tryout stopped: ${e instanceof Error ? e.message : String(e)}` }));
        over();
      });
    }, 'secondary');
    const oneBtn = button('Show me one', () => {
      const turn = ++tryTurn;
      oneBtn.disabled = true;
      note.textContent = 'Looking for a snap it fires on…';
      result.replaceChildren(note);
      requestAnimationFrame(() => setTimeout(() => {
        if (turn === tryTurn) { const res = tryRule(r, draft, seed()); tries.set(i, res); paintTry(res); }
        oneBtn.disabled = false;
      }, 0));
    }, 'quiet');
    busyTry(false);
    repaints.push(paintProblems);
    // Focus goes to Add, not the next rule's Delete (Enter twice would delete two rules).
    const del = button('Delete', () => {
      list.splice(i, 1); tries.clear(); edit(() => {}, true);
      if (root.contains(document.activeElement)) root.querySelector<HTMLElement>('.sb-add')?.focus({ preventScroll: true });
    }, 'quiet');
    return el('article', { className: 'sb-rule' }, [
      name,
      sentence.node,
      counts,
      problems,
      el('div', { className: 'sb-rule-actions' }, [tryBtn, el('span', { className: 'sb-try-on' }, [el('span', { text: 'on ' }), snapsWord()]), oneBtn]),
      result,
      el('div', { className: 'sb-rule-foot' }, [el('label', { className: 'sb-toggle' }, [on, el('span', { text: 'On' })]), del]),
    ]);
  }

  // ---------- Physics ----------
  function physics(): HTMLElement {
    const groups = [...new Set(PHYSICS.map((p) => p.group))];
    return el('div', { className: 'sb-physics' }, [
      el('p', { className: 'sb-lede', text: 'The physical constants the engine uses. Gravity, air and spiral shape every pass and kick; wind pushes passes in the air and carries kicks; height counts only when you turn it on. Every dial at its standard is the standard game, exactly.' }),
      ...groups.map((g) => section({ title: g }, PHYSICS.filter((p) => p.group === g).map((p) => dial(p.id)))),
    ]);
  }

  function dial(id: PhysicsId): HTMLElement {
    const p = PHYSICS.find((x) => x.id === id)!, [lo, hi] = physicsLimits(id);
    const cur = (): number => draft.physics?.[id] ?? p.standard;
    const range = el('input', { className: 'sb-range' });
    range.type = 'range'; range.min = String(lo); range.max = String(hi); range.step = String(p.step); range.value = String(cur());
    range.setAttribute('aria-label', p.label);
    const num = el('input', { className: 'sb-num' });
    num.type = 'number'; num.min = String(lo); num.max = String(hi); num.step = String(p.step); num.value = String(cur()); num.inputMode = 'decimal';
    num.setAttribute('aria-label', `${p.label} value`);
    const words = el('span', { className: 'sb-dial-val num', text: physicsWords(p, cur()) });
    const set = (v: number): void => {
      const x = Math.min(hi, Math.max(lo, v));
      range.value = String(x); num.value = String(x); words.textContent = physicsWords(p, x);
      card.classList.toggle('bent', x !== p.standard);
      edit((s) => { s.physics = { ...(s.physics ?? {}), [id]: x }; });
    };
    range.addEventListener('input', () => set(Number(range.value)));
    num.addEventListener('change', () => { const v = Number(num.value); if (Number.isFinite(v)) set(v); });
    const reset = el('button', { className: 'ds-btn quiet sb-reset', text: 'Standard', onClick: () => set(p.standard) });
    reset.type = 'button';
    const card = el('div', { className: `sb-dial ds-card${cur() !== p.standard ? ' bent' : ''}` }, [
      el('div', { className: 'sb-dial-head' }, [el('h3', { className: 'sb-ed-title', text: p.label }), words]),
      el('p', { className: 'sb-ed-help', text: p.help }),
      range,
      el('div', { className: 'sb-dial-foot' }, [el('span', { className: 'sb-limits', text: `${physicsWords(p, lo)} – ${physicsWords(p, hi)} · standard ${physicsWords(p, p.standard)}` }), num, reset]),
    ]);
    return card;
  }

  // ---------- Coaches ----------
  function coaches(): HTMLElement {
    const st = ctx.state!();
    const table = el('div', { className: 'sb-staffs' });
    const paintTable = (): void => {
      const shape = tidySandbox(draft).coaches ?? {};
      const ids = Object.keys(shape) as CoachParam[];
      if (!ids.length) { table.replaceChildren(el('p', { className: 'sb-note', text: 'Nothing changed yet: every staff keeps the style the league gave it.' })); return; }
      table.replaceChildren(el('table', { className: 'ds-table' }, [
        el('thead', {}, [el('tr', {}, [el('th', { text: 'Team' }), ...ids.map((k) => el('th', { text: COACH_PARAMS.find((c) => c.id === k)!.label }))])]),
        el('tbody', {}, st.league.teams.map((t) => el('tr', {}, [el('td', { text: t.abbreviation }), ...ids.map((k) => el('td', { className: 'num', text: String(coachValue(st.seed, t.id, k, shape[k]!)) }))]))),
      ]));
    };
    const editors = COACH_PARAMS.map((p) => distEditor({
      title: p.label, help: p.note ? `${p.help} ${p.note}` : p.help, value: draft.coaches?.[p.id] ?? standardCoachDist(p.id), standard: standardCoachDist(p.id), limits: coachLimits(p.id), step: 0.05,
      fmt: (v) => String(Math.round(v * 100) / 100),
      onChange: (d) => { edit((s) => { s.coaches = { ...(s.coaches ?? {}), [p.id]: d }; }); paintTable(); },
    }));
    paintTable();
    return el('div', { className: 'sb-coaches' }, [
      el('p', { className: 'sb-lede', text: 'How the league’s staffs innovate and learn. Each staff draws its own value from these, and keeps its place: a bold staff stays bolder than the rest when you reshape them.' }),
      el('div', { className: 'sb-editors' }, editors),
      section({ title: 'Each staff’s draw', sub: 'What every staff would get (applied to the staffs when you apply).' }, [table]),
    ]);
  }

  draw();
  return draw;
}

/** The Sandbox as a full page (`#app`). */
export function openSandbox(ctx: SandboxContext): void {
  markRoute(ctx.route ?? 'league'); // the shell's bottom bar: League from the hub or the title, Design from Design
  const app = document.getElementById('app');
  if (app) mountSandbox(app, ctx);
  window.scrollTo(0, 0);
}
