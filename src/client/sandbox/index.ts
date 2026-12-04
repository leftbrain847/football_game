/**
 * The Sandbox: everything a person can bend, on one screen (DOM only; the rules are `src/league/sandbox/`).
 * Presets · Players (body and rating distributions per position) · House rules (WHEN … THEN …, a case table of
 * dropdown chips, no code) · Physics · Coaches. In a league, changes apply from next season (draft classes from the
 * next offseason); outside one, they're the exhibition settings for games on the game screen (localStorage).
 * `mountSandbox(root, ctx)` draws it into `root`.
 */
import {
  DISK_ROLES, RULE_CONDITIONS, RULE_MOVES, RULE_OUTCOMES, conditionSpec, customRuleWords, outcomeSpec,
  type CustomRule, type DiskRole, type RuleCondition,
} from '../../../engine/src';
import { POSITIONS, type Position } from '../../franchise';
import type { FranchiseState } from '../../franchise/types';
import { RULEBOOK, ruleWords, type RuleValue } from '../../league/rulebook';
import { franchiseOf, worldOf } from '../../league/saved';
import {
  AI_LATERAL_MAX, COACH_PARAMS, MEASURES, MEASURE_LABELS, PHYSICS, SANDBOX_PRESETS, applySandbox, coachLimits, coachValue,
  houseRuleProblems, limitsOf, measureText, physicsLimits, physicsWords, sandboxOf, standardCoachDist, standardDist,
  tidySandbox, withPreset, type CoachParam, type Measure, type PhysicsId, type SandboxSettings,
} from '../../league/sandbox';
import { addScoutingClass } from '../../league/offseason';
import { tryRule } from '../../league/sandbox/tryit';
import { overallOf } from '../../franchise';
import { button, pageHeader, section, segmented } from '../ds/components';
import { appBar, page, tabs, toast } from '../kit';
import { el } from '../ui';
import { distEditor } from './boxplot';
import { loadExhibition, saveExhibition } from './store';
import './sandbox.css';

export type SandboxTab = 'presets' | 'players' | 'rules' | 'physics' | 'coaches';

export interface SandboxContext {
  /** A league's franchise: changes apply to it from next season. Absent: the exhibition settings. */
  state?: () => FranchiseState;
  save?: (next: FranchiseState) => void | Promise<void>;
  onBack: () => void;
  backLabel?: string;
  tab?: SandboxTab;
}

const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Draw the Sandbox into `root`. Returns a function that redraws it. */
export function mountSandbox(root: HTMLElement, ctx: SandboxContext): () => void {
  const league = !!ctx.state;
  let tab: SandboxTab = ctx.tab ?? 'presets';
  let draft: SandboxSettings = clone(league ? sandboxOf(ctx.state!()) : loadExhibition(storage()));
  let saved = JSON.stringify(tidySandbox(draft));
  /** Commissioner rules a preset sets (rulebook id → value), applied with the rest. */
  let book: Record<string, RuleValue> = {};
  let reshapeNow = false;
  let pos: Position = 'RB';
  const tries = new Map<number, string[]>();

  const dirty = (): boolean => JSON.stringify(tidySandbox(draft)) !== saved || Object.keys(book).length > 0 || reshapeNow;
  const edit = (f: (d: SandboxSettings) => void, redraw = false): void => { f(draft); paintBar(); if (redraw) draw(); };

  const bar = el('div', { className: 'sb-applybar' });
  function paintBar(): void {
    const n = changeCount();
    const apply = button(league ? 'Apply from next season' : 'Save for exhibition games', () => void applyNow(), 'primary');
    apply.disabled = !dirty();
    bar.replaceChildren(el('span', { className: 'sb-applybar-txt', text: dirty() ? `${n} change${n === 1 ? '' : 's'} not applied yet` : n ? `${n} change${n === 1 ? '' : 's'} in effect` : 'Nothing bent: the standard game' }), apply);
  }
  function changeCount(): number {
    const t = tidySandbox(draft);
    return Object.values(t.players ?? {}).reduce((a, m) => a + Object.keys(m ?? {}).length, 0) + Object.keys(t.coaches ?? {}).length + Object.keys(t.physics ?? {}).length + (t.houseRules?.length ?? 0) + (t.aiLaterals ? 1 : 0) + Object.keys(book).length;
  }

  async function applyNow(): Promise<void> {
    const problems = houseRuleProblems(draft.houseRules ?? []);
    if (league) {
      const st = ctx.state!();
      let w = worldOf(st);
      if (Object.keys(book).length) {
        const { rules } = withPreset({ rules: w.rules, sandbox: {} }, { id: 'x', label: '', blurb: '', rulebook: book, settings: {} });
        w = { ...w, rules };
      }
      w = applySandbox(w, draft, { reshapeNow });
      await ctx.save?.(franchiseOf(w, st.userTeamId));
      toast(reshapeNow ? 'Applied. Every player reshaped now; the rest from next season.' : 'Applied from next season.');
    } else {
      saveExhibition(storage(), draft);
      toast('Saved: your next game plays with these.');
    }
    if (problems.length) toast(`${problems.length} house rule${problems.length === 1 ? '' : 's'} can never fire (see House rules).`, 'bad', 3600);
    saved = JSON.stringify(tidySandbox(draft));
    book = {};
    reshapeNow = false;
    draw();
  }

  const TABS: { id: SandboxTab; label: string }[] = [
    { id: 'presets', label: 'Presets' },
    ...(league ? [{ id: 'players' as const, label: 'Players' }] : []),
    { id: 'rules', label: 'House rules' },
    { id: 'physics', label: 'Physics' },
    ...(league ? [{ id: 'coaches' as const, label: 'Coaches' }] : []),
  ];

  function draw(): void {
    const body = tab === 'presets' ? presets() : tab === 'players' ? players() : tab === 'rules' ? rules() : tab === 'physics' ? physics() : coaches();
    paintBar();
    root.replaceChildren(page(appBar({ kicker: league ? 'League' : 'Exhibition', title: 'Sandbox', back: { label: ctx.backLabel ?? 'Back', onClick: ctx.onBack } }), [
      pageHeader({ kicker: league ? `${ctx.state!().league.name} · from next season` : 'Games you play on the game screen', title: 'Sandbox', sub: 'Bend anything: bodies, rules, physics, coaches. Nothing is refused for balance; untouched, the game is exactly the standard.' }),
      tabs(TABS, tab, (t) => { tab = t; draw(); window.scrollTo(0, 0); }),
      body,
      bar,
    ], 'sb'));
  }

  // ---------- Presets ----------
  function presets(): HTMLElement {
    return el('div', { className: 'sb-presets' }, SANDBOX_PRESETS.map((p) => {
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
        if (league && p.rulebook) book = { ...book, ...p.rulebook };
        toast(`${p.label}: in the sandbox. ${league ? 'Apply' : 'Save'} to keep it.`);
        draw();
      }, 'secondary');
      return el('article', { className: 'sb-preset ds-card' }, [
        el('h3', { className: 'sb-preset-title', text: p.label }),
        el('p', { className: 'sb-preset-blurb', text: p.blurb }),
        el('ul', { className: 'sb-preset-sets' }, sets.map((s) => el('li', { text: s }))),
        ...(!league && (p.settings.players || p.rulebook) ? [el('p', { className: 'sb-note', text: 'Bodies and the commissioner’s rules apply in a league only.' })] : []),
        use,
      ]);
    }));
  }

  // ---------- Players ----------
  function players(): HTMLElement {
    const shape = (draft.players ??= {});
    const posPick = segmented(POSITIONS.map((p) => ({ id: p, label: p })), pos, (p) => { pos = p; draw(); }, 'Position');
    const editors = MEASURES.map((m: Measure) => {
      const std = standardDist(pos, m), lim = limitsOf(pos, m), L = MEASURE_LABELS[m];
      const step = m === 'heightIn' ? 0.5 : 1;
      return distEditor({
        title: L.label, help: L.help, value: shape[pos]?.[m] ?? std, standard: std, limits: lim, step,
        fmt: (v) => measureText(m, v),
        note: (d) => (m !== 'heightIn' && m !== 'weightLb' && d.max > 99 ? 'Past 99: the engine counts it (up to 3.5× a 100’s edge).' : m === 'heightIn' ? 'Height changes no physics in the engine today: weight and ratings do.' : null),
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
      const { state, ids } = addScoutingClass(withShape, st.clock.year + 1);
      const at = ids.map((id) => state.players[id]!).filter((p) => p.position === pos).slice(0, 8);
      preview.replaceChildren(el('table', { className: 'ds-table sb-preview-table' }, [
        el('thead', {}, [el('tr', {}, ['Player', 'Ht', 'Wt', 'Spd', 'Str', 'Ovr'].map((h) => el('th', { text: h })))]),
        el('tbody', {}, at.map((p) => el('tr', {}, [
          el('td', { text: `${p.firstName} ${p.lastName}` }), el('td', { className: 'num', text: measureText('heightIn', p.heightIn) }), el('td', { className: 'num', text: String(p.weightLb) }),
          el('td', { className: 'num', text: String(p.ratings.speed) }), el('td', { className: 'num', text: String(p.ratings.strength) }), el('td', { className: 'num', text: String(overallOf(p.position, p.ratings)) }),
        ]))),
      ]));
    }, 'secondary');
    return el('div', { className: 'sb-players' }, [
      section({ title: 'Position', sub: 'Each position has its own shapes. Draft classes from the next offseason come out this way.' }, [posPick]),
      el('div', { className: 'sb-editors' }, editors),
      section({ title: 'Sample players', sub: `What ${pos}s in next year’s class would look like (seeded: the same class every time).` }, [previewBtn, preview]),
      el('label', { className: 'sb-check' }, [now, el('span', { text: 'Also reshape every player in the league now (a brand-new league under these shapes).' })]),
    ]);
  }

  // ---------- House rules ----------
  function rules(): HTMLElement {
    const list = (draft.houseRules ??= []);
    const lat = el('input', { className: 'sb-range' });
    lat.type = 'range'; lat.min = '0'; lat.max = String(AI_LATERAL_MAX); lat.step = '0.01'; lat.value = String(draft.aiLaterals ?? 0);
    lat.setAttribute('aria-label', 'AI laterals');
    const latWords = el('span', { className: 'sb-dial-val num', text: latText(draft.aiLaterals ?? 0) });
    lat.addEventListener('input', () => { const v = Number(lat.value); latWords.textContent = latText(v); edit((s) => { s.aiLaterals = v; }); });
    const cards = list.map((r, i) => ruleCard(r, i));
    const add = button('Add a house rule', () => { list.push({ when: [{ id: 'lateral' }, { id: 'groundBall' }], then: { id: 'incomplete' } }); edit(() => {}, true); }, 'secondary');
    return el('div', { className: 'sb-rules' }, [
      el('p', { className: 'sb-lede', text: 'A house rule: when every condition happens on a snap, the outcome replaces what the play did. The first rule that matches wins. Built from the lists below, never code.' }),
      el('div', { className: 'sb-dial ds-card' }, [el('div', { className: 'sb-dial-head' }, [el('h3', { className: 'sb-ed-title', text: 'AI laterals' }), latWords]), el('p', { className: 'sb-ed-help', text: 'How often a ball carrier the computer runs pitches it to a teammate. Today: never, so lateral rules only fire when someone laterals.' }), lat]),
      ...cards,
      add,
    ]);
  }
  function latText(v: number): string { return v <= 0 ? 'Never' : `${Math.round(v * 100)}% a tick`; }

  function ruleCard(r: CustomRule, i: number): HTMLElement {
    const list = draft.houseRules!;
    const problems = el('ul', { className: 'sb-problems' });
    const sentence = el('p', { className: 'sb-sentence', text: customRuleWords(r) });
    const paintProblems = (): void => {
      const ps = houseRuleProblems([r])[0]?.problems ?? [];
      problems.replaceChildren(...ps.map((p) => el('li', { text: p })));
      sentence.textContent = customRuleWords(r);
    };
    const changed = (redraw = false): void => { tries.delete(i); paintProblems(); edit(() => {}, redraw); };
    const chips = el('div', { className: 'sb-chips' });
    const paintChips = (): void => {
      const kids: Node[] = [el('span', { className: 'sb-word', text: 'When' })];
      r.when.forEach((c, k) => {
        if (k) kids.push(el('span', { className: 'sb-word', text: 'and' }));
        kids.push(condChip(c, () => changed()));
        if (r.when.length > 1) kids.push(el('button', { className: 'sb-x', text: '×', onClick: () => { r.when.splice(k, 1); paintChips(); changed(); } }));
      });
      kids.push(el('button', { className: 'sb-and', text: '+ and', onClick: () => { r.when.push({ id: 'touchdown' }); paintChips(); changed(); } }));
      kids.push(el('span', { className: 'sb-word then', text: 'then' }));
      kids.push(outChip(r, () => changed()));
      chips.replaceChildren(...kids);
    };
    paintChips();
    paintProblems();
    const name = el('input', { className: 'sb-name' });
    name.type = 'text'; name.maxLength = 60; name.placeholder = 'Name it (optional)'; name.value = r.name ?? '';
    name.addEventListener('change', () => { if (name.value.trim()) r.name = name.value.trim(); else delete r.name; changed(); });
    const on = el('input');
    on.type = 'checkbox'; on.checked = !r.off;
    on.addEventListener('change', () => { if (on.checked) delete r.off; else r.off = true; changed(); });
    const result = el('div', { className: 'sb-try' }, (tries.get(i) ?? []).map((t, k) => el(k ? 'p' : 'b', { text: t })));
    const tryBtn = button('Try it', () => {
      const seed = league ? ctx.state!().seed : 1;
      const res = tryRule(r, draft, seed);
      const needsLaterals = r.when.some((c) => c.id === 'lateral' || c.id === 'lateralCaught' || c.id === 'droppedLateral') && !(draft.aiLaterals ?? 0);
      const lines = [`Fired on ${res.fired} of ${res.snaps} snaps (${Math.round((100 * res.fired) / res.snaps)}%)`, ...res.examples, ...(needsLaterals ? ['Nobody laterals yet: turn up AI laterals above to see this rule in simmed games.'] : [])];
      tries.set(i, lines);
      result.replaceChildren(...lines.map((t, k) => el(k ? 'p' : 'b', { text: t })));
    }, 'secondary');
    const del = button('Delete', () => { list.splice(i, 1); tries.clear(); edit(() => {}, true); }, 'quiet');
    return el('article', { className: `sb-rule ds-card${r.off ? ' off' : ''}` }, [
      el('div', { className: 'sb-rule-head' }, [name, el('label', { className: 'sb-toggle' }, [on, el('span', { text: 'On' })])]),
      chips,
      sentence,
      problems,
      el('div', { className: 'sb-rule-actions' }, [tryBtn, del]),
      result,
    ]);
  }

  function condChip(c: RuleCondition, changed: () => void): HTMLElement {
    const sel = el('select', { className: 'sb-chip' });
    sel.setAttribute('aria-label', 'Condition');
    for (const g of ['Happens', 'Ball', 'Result', 'Situation', 'Who'] as const) {
      const og = el('optgroup');
      og.label = g;
      for (const s of RULE_CONDITIONS.filter((x) => x.group === g)) { const o = el('option', { text: s.label.replace('{n}', 'N').replace('{role}', '…').replace('{move}', 'move') }); o.value = s.id; og.appendChild(o); }
      sel.appendChild(og);
    }
    sel.value = c.id;
    const box = el('span', { className: 'sb-chipbox' }, [sel]);
    const paintParam = (): void => {
      while (box.childNodes.length > 1) box.removeChild(box.lastChild!);
      const p = conditionSpec(c.id)?.param;
      if (p?.kind === 'number' && c.id === 'move') {
        const m = el('select', { className: 'sb-chip sub' });
        RULE_MOVES.forEach((mv, k) => { const o = el('option', { text: mv }); o.value = String(k); m.appendChild(o); });
        m.value = String(c.n ?? p.default);
        m.addEventListener('change', () => { c.n = Number(m.value); changed(); });
        box.appendChild(m);
      } else if (p?.kind === 'number') box.appendChild(numChip(c.n ?? p.default, p.min, p.max, p.label, (v) => { c.n = v; changed(); }));
      else if (p?.kind === 'role') {
        const m = el('select', { className: 'sb-chip sub' });
        for (const r of DISK_ROLES) { const o = el('option', { text: r }); o.value = r; m.appendChild(o); }
        m.value = c.role ?? p.default;
        m.addEventListener('change', () => { c.role = m.value as DiskRole; changed(); });
        box.appendChild(m);
      }
    };
    sel.addEventListener('change', () => { c.id = sel.value; delete c.n; delete c.role; paintParam(); changed(); });
    paintParam();
    return box;
  }

  function outChip(r: CustomRule, changed: () => void): HTMLElement {
    const sel = el('select', { className: 'sb-chip out' });
    sel.setAttribute('aria-label', 'Outcome');
    for (const s of RULE_OUTCOMES) { const o = el('option', { text: s.label.replace('{n}', 'N') }); o.value = s.id; sel.appendChild(o); }
    sel.value = r.then.id;
    const box = el('span', { className: 'sb-chipbox' }, [sel]);
    const paintParam = (): void => {
      while (box.childNodes.length > 1) box.removeChild(box.lastChild!);
      const p = outcomeSpec(r.then.id)?.param;
      if (p?.kind === 'number') box.appendChild(numChip(r.then.n ?? p.default, p.min, p.max, p.label, (v) => { r.then.n = v; changed(); }));
    };
    sel.addEventListener('change', () => { r.then = { id: sel.value }; paintParam(); changed(); });
    paintParam();
    return box;
  }

  function numChip(v: number, min: number, max: number, label: string, set: (v: number) => void): HTMLInputElement {
    const f = el('input', { className: 'sb-chip num' });
    f.type = 'number'; f.min = String(min); f.max = String(max); f.step = '1'; f.value = String(v); f.inputMode = 'numeric';
    f.setAttribute('aria-label', label);
    f.addEventListener('change', () => { const x = Number(f.value); if (Number.isFinite(x)) set(Math.round(x)); });
    return f;
  }

  // ---------- Physics ----------
  function physics(): HTMLElement {
    const groups = [...new Set(PHYSICS.map((p) => p.group))];
    return el('div', { className: 'sb-physics' }, [
      el('p', { className: 'sb-lede', text: 'The physical constants the engine actually uses. It is a top-down game with straight-line ball flight, so there is no gravity, spin or drag to set; wind is a push on every pass in the air.' }),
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
  const app = document.getElementById('app');
  if (app) mountSandbox(app, ctx);
  window.scrollTo(0, 0);
}
