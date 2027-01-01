/**
 * The Sandbox: everything a person can bend, on one screen (DOM only; the rules are `src/league/sandbox/`).
 * Presets · Players (body and rating distributions per position) · House rules (no code; drawn by the format picked,
 * `formats/`) · Physics · Coaches. In a league, changes apply from the next game (draft classes from the
 * next offseason); outside one, they're the exhibition settings for games on the game screen (localStorage).
 * `mountSandbox(root, ctx)` draws it into `root`.
 */
import { checkpointIn } from '../../league/store/rewind';
import { speedOf, trimSpeed } from '../../league/adapt/speed';
import { SPEED_WHEN } from '../../league/adapt/speed_words';
import { speedCard } from './speed';
import { fullLearning, trimLearning } from '../../league/learning/config';
import { madeOn } from '../../league/learning/made_on';
import { learningCount } from '../../league/learning/words';
import { learningCard } from './learning';
import { markRoute } from '../shell/shell';
import {
  customRuleWords, type CustomRule,
} from '../../../engine/src';
import { POSITIONS, type Position } from '../../franchise';
import type { FranchiseState } from '../../franchise/types';
import { RULEBOOK, ruleValue, ruleWords, type RuleValue } from '../../league/rulebook';
import { franchiseOf, leagueOf, worldOf } from '../../league/saved';
import {
  AI_LATERAL_MAX, COACH_PARAMS, MEASURES, MEASURE_LABELS, PHYSICS, SANDBOX_PRESETS, applyPicks, coachLimits, coachValue,
  houseRuleNotes, houseRuleProblems, limitsOf, pendingConfig, reshapeBook, reshapeEffect, shapeArrivals, shapeIsEmpty, measureText, physicsLimits, physicsWords, practiceSnapsOf, sandboxOf, standardCoachDist, standardDist,
  tidySandbox, withPreset, type CoachParam, type Measure, type PhysicsId, type SandboxSettings,
} from '../../league/sandbox';
import { sampleClass } from '../../league/sandbox/samples';
import '../league/league.css';
import { overallOf } from '../../franchise';
import { pendingRules, pickRules, rulesTab } from '../league/rules';
import { lookPage, lookRow, lookSection, LOOK_WORDS } from '../league/look_page';
import { onLookChip } from '../league/look_app';
import type { TrialPicks } from '../../league/rule_trial';
import { worldKey } from '../../league/store/chunks';
import { canTry, trialSection, TRIAL_WORDS } from '../league/rule_trial';
import { teamsFoundSection } from '../league/teams_found';
import { button, pageHeader, section, segmented } from '../ds/components';
import { appBar, page, tabs, toast } from '../kit';
import { el } from '../ui';
import { returnTo, stayPut } from '../nav/keep';
import { distEditor } from './boxplot';
import { loadExhibition, loadExhibitionBook, loadFormat, saveExhibition, saveExhibitionBook, saveFormat } from './store';
import { arrivalWords, reshapeWords, stayWords } from './shapes';
import { sandboxTabs, type SandboxTab } from './tabs';
import { followedLines } from '../tips/followed';
import './sandbox.css';
// After the shared styles: a format's own, at the same weight, win by coming later.
import { FORMATS, FORMAT_WORDS } from './formats';
import type { FormatHost, RuleFormat } from './formats/types';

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
  /** Open on the Look ahead, not the tabs. */
  look?: boolean;
  /** The bottom bar's tab to light (default League; Design opens it too). */
  route?: 'league' | 'design';
  /**
   * League setup before the first draft (src/client/lab/setup.ts): applying hands the settings and any rulebook picks
   * here instead (they apply from season 1), and the words say so. The Rulebook tab reads `rulebook.state` (the season it
   * changes is season 1) and confirms through `rulebook.onConfirm`. Every apply starts again from `before`, the league as
   * it was made, so the reshape box stays as it was last applied (`reshaped`) until it is changed.
   */
  setup?: {
    apply: (settings: SandboxSettings, rulebook: Record<string, RuleValue>, reshapeNow: boolean) => Promise<void>;
    before?: FranchiseState;
    reshaped?: () => boolean;
    /** The rulebook picks applied so far: every apply puts them in again. */
    book?: () => Readonly<Record<string, RuleValue>>;
    rulebook: { state: () => FranchiseState; onConfirm: (next: FranchiseState) => Promise<void> };
  };
}

const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** The bar at the foot of the page: what waits to be applied, or what the league plays under now. `rulebook`: its bent rulebook rules. */
export function applyBarWords(dirty: boolean, n: number, rulebook: number): string {
  // Something put back to the standard game is a change too, and leaves nothing to count.
  if (dirty) return !n ? 'Changes not applied yet' : `${n} change${n === 1 ? '' : 's'} not applied yet`;
  if (n) return `${n} change${n === 1 ? '' : 's'} in effect${rulebook ? `, and ${rulebook} in the rulebook` : ''}`;
  return rulebook ? `${rulebook} rulebook change${rulebook === 1 ? '' : 's'} in effect` : 'Nothing bent: the standard game';
}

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
  /** Everyone already in the league too: never unless ticked (J, 2026-12-30), a new franchise included. */
  let reshapeNow = ctx.setup?.reshaped?.() ?? false;
  /** Draws again when the shapes show and what the box would do (the Players and Presets tabs). */
  let paintEffect = (): void => {};
  let pos: Position = 'RB';
  /** The house-rule format on show (`formats/`), and the rules open in it: the rules themselves are the draft's, whatever the format. */
  let format = FORMATS.find((f) => f.id === loadFormat(storage(), FORMATS.map((x) => x.id)))!;
  let ruleFormat: RuleFormat | null = null;
  const opened = new Set<CustomRule>();
  /** Outside a league no team practices, so the snaps are only for Try it: not a setting to save. */
  let quickSnaps = practiceSnapsOf({});

  /** The rules house rules will play under once applied: the league's rulebook, pending picks, then this draft. */
  const pending = () => pendingConfig((league ? leagueOf(ctx.state!())?.rules : undefined) ?? {}, book, draft);
  const dirty = (): boolean => JSON.stringify(tidySandbox(draft)) !== saved || JSON.stringify(book) !== savedBook || reshapeNow !== (ctx.setup?.reshaped?.() ?? false);
  const edit = (f: (d: SandboxSettings) => void, redraw = false): void => { f(draft); paintBar(); if (redraw) stay(); };
  /** A change that redraws the tab: the page stays where it is (nav/keep.ts). A tab switch goes to the top instead. */
  const stay = (): void => stayPut(draw);

  const bar = el('div', { className: 'sb-applybar' });
  function paintBar(): void {
    const n = changeCount();
    const apply = button(ctx.setup ? 'Apply from season 1' : league ? 'Apply from the next game' : 'Save for quick games', () => void applyNow(), 'primary');
    apply.disabled = !dirty();
    bar.classList.toggle('idle', tab === 'rules' && !!format.quietBar && !dirty() && !n);
    // Tried on a throwaway copy before it is applied: rules, physics and bodies together (league/rule_trial.ts).
    const tryFirst = league && dirty() && !ctx.busy?.() && canTry(ctx.state!()) ? [button(TRIAL_WORDS.go, tryPage, 'secondary')] : [];
    bar.classList.toggle('two', tryFirst.length > 0);
    bar.replaceChildren(el('span', { className: 'sb-applybar-txt', text: applyBarWords(dirty(), n, bentRulebook()) }), ...tryFirst, apply);
  }
  /** Everything picked on every tab, tried: `picks` are the rulebook's own, not confirmed yet (one back at what the league plays is no pick). */
  const trial = (picks: Readonly<Record<string, RuleValue>>, listed = 0): HTMLElement | null => {
    const st = ctx.state!(), rules = leagueOf(st)?.rules ?? {}, rulebook = Object.fromEntries(Object.entries(picks).filter(([id, v]) => { const r = RULEBOOK.find((x) => x.id === id); return !!r && ruleValue(rules, r) !== v; }));
    const bodies = reshapeNow ? 'everyone' : ctx.setup?.reshaped?.() ? 'undo' : 'changed';
    const all: TrialPicks = { sandbox: tidySandbox(draft), book: { ...ctx.setup?.book?.(), ...book }, rulebook, bodies, setup: !!ctx.setup };
    // The short half, then the long one: a few games now, or whole seasons on two copies (league/look_page.ts).
    const kids = [trialSection({ state: st, picks: all, listed }), lookSection({ state: st, picks: all, ...(ctx.setup?.before ? { before: ctx.setup.before } : {}), open: () => { if (ctx.setup) onLookChip(lookNow); lookNow(); } })].filter((k): k is HTMLElement => !!k);
    return kids.length ? el('div', { className: 'lg-tries' }, kids) : null;
  };
  /** The trial as its own page; Back lands where the changes were left. */
  function tryPage(): void {
    const back = returnTo(draw), body = trial(pendingRules());
    root.replaceChildren(shown = page(appBar({ kicker: ctx.setup ? 'League setup' : 'League rules', title: TRIAL_WORDS.title, back: { label: 'Back to the rules', onClick: back } }), [body ?? el('p', { className: 'ui-note', text: 'Nothing has changed, so there is nothing to try.' })], 'sb'));
    window.scrollTo(0, 0);
  }
  /** The Look ahead of this league: how far it is, or its two histories. */
  function lookNow(): void {
    // Opened from the chip while the league sims: the rules wait for it, so Back is out to the team.
    const busy = !!ctx.busy?.(), back = (): void => { if (busy) ctx.onBack(); else { draw(); window.scrollTo(0, 0); } };
    const use = (p: TrialPicks): void => { draft = clone(p.sandbox); book = { ...p.book }; reshapeNow = p.bodies === 'everyone'; pickRules(p.rulebook ?? {}); back(); };
    root.replaceChildren(shown = page(appBar({ kicker: ctx.setup ? 'League setup' : 'League rules', title: LOOK_WORDS.title, back: { label: busy ? ctx.backLabel ?? 'Back' : 'Back to the rules', onClick: back } }), [lookPage({ back, world: worldKey(ctx.state!()), ...(ctx.setup || busy ? {} : { use }) })], 'sb'));
    window.scrollTo(0, 0);
  }
  /** Rulebook rules the league already plays that aren't the standard ones: the Rulebook tab changes those, not this draft. */
  function bentRulebook(): number {
    const rules = league ? leagueOf(ctx.state!())?.rules : undefined;
    return rules ? RULEBOOK.filter((r) => ruleValue(rules, r) !== ruleValue({}, r)).length : 0;
  }
  function changeCount(): number {
    const t = tidySandbox(draft);
    return Object.values(t.players ?? {}).reduce((a, m) => a + Object.keys(m ?? {}).length, 0) + Object.keys(t.coaches ?? {}).length + Object.keys(t.speed ?? {}).length + (league ? learningCount(t.learning, madeOn(ctx.state!())) : 0) + Object.keys(t.physics ?? {}).length + (t.houseRules?.length ?? 0) + (t.aiLaterals ? 1 : 0) + (t.practiceSnaps ? 1 : 0) + Object.keys(book).length;
  }

  async function applyNow(): Promise<void> {
    const problems = houseRuleProblems(draft.houseRules ?? [], pending());
    // Said once it is applied: the draft that brings the new shapes, unless everyone gets them now.
    const shapes = tidySandbox(draft).players ?? {}, arrives = league && !reshapeNow && JSON.stringify(shapes) !== JSON.stringify((JSON.parse(saved) as SandboxSettings).players ?? {}) ? arrivalWords(arrivals(), shapes, pos, true) : null;
    if (ctx.setup) {
      await ctx.setup.apply(tidySandbox(draft), book, reshapeNow);
      toast(arrives ? `Applied. ${arrives}` : 'Applied: the league plays season 1 this way.');
    } else if (league) {
      const st = ctx.state!();
      const w = applyPicks(worldOf(st), draft, book, { reshapeNow });
      await ctx.save?.(franchiseOf(w, st.userTeamId));
      toast(arrives ? `Applied. ${arrives}` : !reshapeNow ? 'Applied from the next game.' : shapeIsEmpty(draft.players) ? 'Applied from the next game. Everyone is back in his own body.' : 'Applied from the next game. Every player has the new shapes now.');
    } else {
      saveExhibition(storage(), draft);
      saveExhibitionBook(storage(), book);
      toast('Saved: your next game plays with these.');
    }
    if (problems.length) toast(`${problems.length} house rule${problems.length === 1 ? '' : 's'} can never fire (see House rules).`, 'bad', 3600);
    saved = JSON.stringify(tidySandbox(draft));
    if (league) book = {};
    savedBook = JSON.stringify(book);
    reshapeNow = ctx.setup?.reshaped?.() ?? false;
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
    const own = tab === 'rules' ? houseRules().ownPage?.() : null;
    if (own) { root.replaceChildren(shown = own); return; }
    const body = tab === 'rulebook' ? rulebook() : tab === 'presets' ? presets() : tab === 'players' ? players() : tab === 'rules' ? rules() : tab === 'physics' ? physics() : coaches();
    paintBar();
    const title = rulebookHere ? 'League rules' : 'Rules';
    root.replaceChildren(shown = page(appBar({ kicker: ctx.setup ? 'League setup' : league ? 'League' : 'Quick games', title, back: { label: ctx.backLabel ?? 'Back', onClick: ctx.onBack } }), [
      pageHeader({ kicker: ctx.setup ? `${ctx.state!().league.name} · from season 1` : league ? `${ctx.state!().league.name} · from the next game` : 'Quick games and mini games on this device', title, sub: tab === 'rules' ? undefined : ctx.setup ? 'Every rule season 1 plays under: the rulebook, house rules, physics, bodies and coaches. Nothing is refused for balance; untouched, the game is exactly the standard.' : rulebookHere ? 'Every rule your league plays under: the rulebook, house rules, physics, bodies and coaches. Nothing is refused for balance; untouched, the game is exactly the standard.' : 'Bend anything: bodies, rules, physics, coaches. Nothing is refused for balance; untouched, the game is exactly the standard.' }),
      ...((r) => (r ? [r] : []))(league ? lookRow(worldKey(ctx.state!()), lookNow) : null),
      tabs(TABS, tab, (t) => { tab = t; draw(); window.scrollTo(0, 0); }),
      body,
      ...(tab === 'rulebook' ? [] : [bar]),
    ], 'sb'));
    // The strip starts at its left end each time: bring the open tab into it (Coaches sits past the edge of a phone).
    const on = shown.querySelector<HTMLElement>('.ui-tab.on'), strip = on?.parentElement;
    if (on && strip) strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
  }

  // ---------- Rulebook (the commissioner's, with its own review and confirm) ----------
  function rulebook(): HTMLElement {
    return rulesTab({
      state: ctx.setup?.rulebook.state ?? ctx.state!, busy: ctx.busy ?? (() => false),
      onConfirm: async (next) => { await (ctx.setup ? ctx.setup.rulebook.onConfirm(next) : ctx.save?.(next)); },
      redraw: () => { tab = 'rulebook'; draw(); },
      trial,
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
    const bodies = league && !shapeIsEmpty(draft.players) ? [whenShown()] : [];
    return el('div', { className: 'sb-presets' }, [...own, ...bodies, ...SANDBOX_PRESETS.map((p) => {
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
        onChange: (d) => edit((s) => { (s.players ??= {})[pos] = { ...(s.players![pos] ?? {}), [m]: d }; paintEffect(); }),
      });
    });
    const preview = el('div', { className: 'sb-preview' });
    const previewBtn = button('Show sample players', () => {
      const { state, ids, testing } = sampleClass(ctx.state!(), tidySandbox(draft));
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
      section({ title: 'Position', sub: 'Each position has its own shapes. Draft classes come out this way, and coaches learn what the new bodies are worth from the games they play.' }, [posPick]),
      whenShown(),
      el('div', { className: 'sb-editors' }, editors),
      section({ title: 'Sample players', sub: `What ${pos}s look like in these shapes. They’re made up: none of them will be in your drafts.` }, [previewBtn, preview]),
    ]);
  }

  /** The league the shapes go into: in League setup as it was made, before anything here was applied. */
  const shapesInto = (): FranchiseState => ctx.setup?.before ?? ctx.state!();
  const arrivals = () => shapeArrivals(shapesInto(), tidySandbox(draft).players ?? {}, !!ctx.setup);

  /** When the shapes show up, and the box that puts everyone in them now (back in his own body, with the shapes at standard). */
  function whenShown(): HTMLElement {
    const now = el('input');
    now.type = 'checkbox';
    now.checked = reshapeNow;
    const label = el('span'), box = el('label', { className: 'sb-check' }, [now, label]), when = el('p', { className: 'sb-when' }), effect = el('div', { className: 'sb-reshape' });
    effect.setAttribute('aria-live', 'polite');
    paintEffect = () => {
      const shapes = tidySandbox(draft).players ?? {}, a = arrivals(), first = arrivalWords(a, shapes, pos);
      // Nothing shaped and nobody reshaped: nothing for the box to do.
      box.hidden = !first && !Object.keys(reshapeBook(shapesInto()).men).length;
      if (box.hidden) reshapeNow = now.checked = false;
      when.textContent = !first ? 'Every shape is at the standard, so new draft classes are too.' : reshapeNow ? `Everyone in the league gets these shapes when you apply, and so does every draft class from ${a.draft} on.` : `${first} ${stayWords(a)}`;
      label.textContent = first ? 'Also reshape every player in the league now' : 'Bring every reshaped player back to his own body now';
      effect.replaceChildren(...(reshapeNow ? reshapeWords(reshapeEffect(shapesInto(), shapes), !!first, { setup: !!ctx.setup, guessed: a.guessed }).map((text) => el('p', { className: 'sb-note', text })) : []));
    };
    now.addEventListener('change', () => { reshapeNow = now.checked; paintBar(); paintEffect(); if (reshapeNow) effect.firstElementChild?.scrollIntoView({ block: 'nearest' }); });
    paintEffect();
    return section({ title: 'When new shapes show up' }, [when, box, effect]);
  }

  /** Whether height does anything in play yet (the Physics › Height dials), in words. */
  function heightNote(): string {
    const on = PHYSICS.filter((p) => p.group === 'Height' && (draft.physics?.[p.id] ?? 0) > 0).map((p) => p.label.replace('Height: ', ''));
    return on.length ? `Turned up in play: ${on.join(', ')} (Physics › Height).` : 'A taller man already reaches further for a contested catch. Physics › Height makes height count for more: catch reach, jump balls, batted passes, tackle leverage, stride.';
  }

  // ---------- House rules ----------
  /** What the format wants repainted when the laterals dial changes a rule's notes. */
  let repaints: (() => void)[] = [];
  const host: FormatHost = {
    league, opened,
    seed: () => (league ? ctx.state!().seed : 1),
    follow: league ? () => followedLines(ctx.state!()) : undefined,
    settings: () => draft,
    rules: () => (draft.houseRules ??= []),
    config: pending,
    checks: (r) => { const problems = houseRuleProblems([r], pending())[0]?.problems ?? []; return { problems, notes: problems.length ? [] : houseRuleNotes(r, draft, league) }; },
    snaps: () => (league ? practiceSnapsOf(draft) : quickSnaps),
    setSnaps: (n) => { if (league) draft.practiceSnaps = n; else quickSnaps = n; paintBar(); },
    edited: () => paintBar(),
    redraw: (top) => { if (top) { draw(); window.scrollTo(0, 0); } else stay(); },
    // Focus goes to Add, not the next rule's Delete (Enter twice would delete two rules).
    remove: (r) => {
      const list = host.rules(), i = list.indexOf(r);
      if (i < 0) return;
      list.splice(i, 1); opened.delete(r); paintBar(); stay();
      if (root.contains(document.activeElement)) root.querySelector<HTMLElement>('.sb-add')?.focus({ preventScroll: true });
    },
    onRepaint: (f) => { repaints.push(f); },
    find: (sel) => root.querySelector<HTMLElement>(sel),
  };
  const houseRules = (): RuleFormat => (ruleFormat ??= format.make(host));

  function rules(): HTMLElement {
    repaints = [];
    const lat = el('input', { className: 'sb-range' });
    lat.type = 'range'; lat.min = '0'; lat.max = String(AI_LATERAL_MAX); lat.step = '0.002'; lat.value = String(draft.aiLaterals ?? 0);
    lat.setAttribute('aria-label', 'AI laterals');
    const latWords = el('span', { className: 'sb-dial-val num', text: latText(draft.aiLaterals ?? 0) });
    lat.addEventListener('input', () => { const v = Number(lat.value); latWords.textContent = latText(v); edit((s) => { s.aiLaterals = v; }); repaints.forEach((f) => f()); });
    const pickFormat = (id: string): void => {
      // The rule on the page stays the one on the page: a lone rule is open in the next format too.
      if (!opened.size && host.rules().length === 1) opened.add(host.rules()[0]!);
      format = FORMATS.find((f) => f.id === id)!; ruleFormat = null; saveFormat(storage(), id);
      stay();
    };
    const found = league ? teamsFoundSection(ctx.state!(), 'rules') : null;
    return el('div', {}, [
      ...(found ? [found] : []),
      ...(FORMATS.length > 1 ? [el('section', { className: 'sb-formats' }, [
        el('p', { className: 'sb-note', text: FORMAT_WORDS }),
        segmented(FORMATS.map((f) => ({ id: f.id, label: f.label })), format.id, pickFormat, 'House rules format'),
      ])] : []),
      el('div', { className: format.scope }, [houseRules().body()]),
      el('div', { className: 'sb-dial ds-card' }, [el('div', { className: 'sb-dial-head' }, [el('h3', { className: 'sb-ed-title', text: 'AI laterals to start' }), latWords]), el('p', { className: 'sb-ed-help', text: league ? 'Where the computer’s ball carriers start: how often they pitch it to a teammate. Coaches then learn how often to lateral from what laterals earn on film, like every other call, so a rule that pays for laterals gets them in time.' : 'How often the computer’s ball carriers pitch it to a teammate in your quick games.' }), lat]),
    ]);
  }
  function latText(v: number): string { return v <= 0 ? 'Never' : `${+(v * 100).toFixed(1)}% a tick`; }

  // ---------- Physics ----------
  function physics(): HTMLElement {
    const groups = [...new Set(PHYSICS.map((p) => p.group))];
    const found = league ? teamsFoundSection(ctx.state!(), 'physics') : null;
    return el('div', { className: 'sb-physics' }, [
      ...(found ? [found] : []),
      el('p', { className: 'sb-lede', text: 'The physical constants the engine uses. Gravity, air and spiral shape every pass and kick; wind pushes passes in the air and carries kicks; height already counts a little on contested catches, and more when you turn it up. Every dial at its standard is the standard game, exactly.' }),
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
    const cp = ctx.setup ? null : checkpointIn(st), underWay = !!cp && cp.year === st.clock.year && cp.week > 0;
    return el('div', { className: 'sb-coaches' }, [
      section({ title: 'How fast the league adapts' }, [speedCard(() => draft.speed, (side, v) => edit((s) => { s.speed = trimSpeed({ ...s.speed, [side]: v }); }), { setup: !!ctx.setup, was: speedOf(st), underWay })]),
      section({ title: 'What they learn from' }, [learningCard(() => fullLearning(draft.learning), (change) => edit((s) => { s.learning = trimLearning({ ...s.learning, ...change }); }), st.league.teams.length)]),
      el('h2', { className: 'sb-coaches-h', text: 'The coaches' }),
      el('p', { className: 'sb-lede', text: SPEED_WHEN.dials }),
      el('p', { className: 'sb-lede', text: 'How the league’s staffs innovate and learn. Each staff draws its own value from these, and keeps its place: a bold staff stays bolder than the rest when you reshape them.' }),
      el('div', { className: 'sb-editors' }, editors),
      section({ title: 'Each staff’s draw', sub: 'What every staff would get (applied to the staffs when you apply).' }, [table]),
    ]);
  }

  if (ctx.look && league) lookNow(); else draw();
  return draw;
}

/** The Sandbox as a full page (`#app`). */
export function openSandbox(ctx: SandboxContext): void {
  markRoute(ctx.route ?? 'league'); // the shell's bottom bar: League from the hub or the title, Design from Design
  const app = document.getElementById('app');
  if (app) mountSandbox(app, ctx);
  window.scrollTo(0, 0);
}
