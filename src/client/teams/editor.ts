/**
 * The team editor: create a team or change one, every setting in the team schema, with a live 2D preview. Phone
 * first: the preview on top, tabs of settings below, undo and redo, presets, randomise, save on this device and
 * import or export JSON. The form is generated from TEAM_SCHEMA, so a new field there shows up here by itself.
 *
 * Player text goes into the page as text only (textContent, input values); drawings are SVG built from data
 * (svg.ts). No inline style attributes anywhere (the host's CSP forbids them).
 */
import {
  checkField, clampTeam, CITIES, getPath, NICKNAMES, PALETTE_LABELS, randomTeam, seeded, setPath, slug, TEAM_GEN, TEAM_OPTIONS,
  TEAM_SCHEMA, teamName, validateTeam, abbreviate, isRealNickname, generateLeague, type Field, type Rand, type TeamSpec, type UniformSet,
} from '../../teams';
import { controlFor, setOf, TABS, viewFor, viewForTab, type View } from './controls';
import { drawField, drawHelmet, drawKit, drawLogo } from './draw';
import { newHistory, record, redo, undo } from './history';
import { applyPreset, PRESETS } from './presets';
import { mount } from './svg';
import { exportTeam, fileName, importTeam, loadTeams, saveTeam, deleteTeam, type KeyValue } from './store';
import './editor.css';

/** Editor settings. */
export const EDITOR = {
  undoLimit: 200,
  leagueSeed: 2027,           // the league the "start from a league team" list shows
  hexSwatches: [...TEAM_GEN.primaries.slice(0, 12), '#ffffff', '#16181d', '#a5acaf', '#c5b358'],
  toastMs: 1800,
  views: [['team', 'Team'], ['logo', 'Logo'], ['helmet', 'Helmet'], ['front', 'Front'], ['back', 'Back'], ['field', 'Field']] as [View, string][],
};

export interface EditorOptions {
  team?: TeamSpec;
  /** The team is one already saved on this device (so it opens as saved). */
  saved?: boolean;
  storage: KeyValue | null;
  onClose: () => void;
}

// --- DOM helpers (text only) ----------------------------------------------------------------------------------------
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function btn(text: string, cls: string, label?: string): HTMLButtonElement {
  const b = el('button', cls, text);
  b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  return b;
}
/** appendChild for each child (the Worker types shadow Element.append, so it isn't used here). */
const add = (parent: Node, ...children: Node[]): void => { for (const c of children) parent.appendChild(c); };
const swatchSvg = (hex: string): SVGElement => mount({ tag: 'svg', attrs: { viewBox: '0 0 20 20', 'aria-hidden': 'true' }, children: [{ tag: 'circle', attrs: { cx: 10, cy: 10, r: 9, fill: hex, stroke: '#8888', 'stroke-width': 1 }, children: [] }] });
const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
const fmtNum = (f: Field, v: number): string => {
  const n = f.type === 'int' ? String(v) : (Math.round(v * 100) / 100).toFixed(f.step !== undefined && f.step >= 1 ? 0 : 2);
  return f.unit ? (f.unit === '°' || f.unit === '×' ? `${n}${f.unit}` : `${n} ${f.unit}`) : n;
};

/** A random fictional name that isn't taken (cities and nicknames from the league lists). */
function randomIdentity(rand: Rand): { city: string; nickname: string } {
  const nicks = NICKNAMES.filter(([n]) => !isRealNickname(n));
  return { city: CITIES[Math.floor(rand() * CITIES.length)]!.name, nickname: nicks[Math.floor(rand() * nicks.length)]![0] };
}

/** A fresh random team for "Create a team". */
export function newRandomTeam(seed: number = randomSeed()): TeamSpec {
  const rand = seeded(seed), who = randomIdentity(rand);
  return randomTeam(rand, { ...who, stadiumName: `${who.city} Stadium` });
}

export function openEditor(o: EditorOptions): { close: () => void } {
  let spec: TeamSpec = clampTeam(o.team ?? newRandomTeam());
  let tab = TABS[0]!.id, view: View = 'team', set: UniformSet = 'home', gesture = false, raf = 0, alive = true;
  const hist = newHistory(EDITOR.undoLimit);
  let rand = seeded(randomSeed());
  let savedJson = o.team && o.saved ? JSON.stringify(spec) : '';

  // ---------- the page
  const root = el('div', 'te');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Team editor');
  const top = el('div', 'te-top');
  const bBack = btn('‹', 'te-ib', 'Back to the menu'), title = el('div', 'te-title'), tName = el('b'), tSub = el('span');
  add(title, tName, tSub);
  const bUndo = btn('↶', 'te-ib', 'Undo'), bRedo = btn('↷', 'te-ib', 'Redo'), bMenu = btn('☰', 'te-ib', 'Styles, saved teams, import and export');
  add(top, bBack, title, bUndo, bRedo, bMenu);
  const stage = el('div', 'te-stage'), art = el('div', 'te-art'), views = el('div', 'te-chips te-views'), sets = el('div', 'te-sets');
  for (const [id, label] of EDITOR.views) { const c = btn(label, 'te-chip'); c.dataset['view'] = id; add(views, c); }
  for (const s of TEAM_OPTIONS.uniformSets) { const c = btn(s === 'alternate' ? 'Alt' : TEAM_OPTIONS.uniformLabels[s] ?? s, 'te-chip te-chip-s'); c.dataset['set'] = s; c.setAttribute('aria-label', `Show the ${s} uniform`); add(sets, c); }
  add(stage, sets, art, views);
  const tabs = el('div', 'te-tabs'), list = el('div', 'te-list'), foot = el('div', 'te-foot');
  tabs.setAttribute('role', 'tablist');
  for (const tb of TABS) { const b = btn(tb.label, 'te-tab'); b.dataset['tab'] = tb.id; b.setAttribute('role', 'tab'); add(tabs, b); }
  const bRandTab = btn('⚄ This tab', 'te-btn', 'Randomise this tab'), bRandAll = btn('⚄ Whole look', 'te-btn', 'Randomise the whole look, keeping the name'), bSave = btn('Save', 'te-btn pri');
  add(foot, bRandTab, bRandAll, bSave);
  const toast = el('div', 'te-toast');
  toast.setAttribute('role', 'status');
  add(root, top, stage, tabs, list, foot, toast);
  add(document.getElementById('app') ?? document.body, root);

  // ---------- preview
  function drawArt(): void {
    art.replaceChildren();
    art.dataset['view'] = view;
    if (view === 'team') {
      const card = el('div', 'te-card');
      const logo = el('div', 'te-card-logo');
      add(logo, mount(drawLogo(spec, 'card-logo')));
      const words = el('div', 'te-card-words');
      add(words, el('span', 'te-city', spec.city || 'City'), el('b', 'te-nick', spec.nickname || 'Nickname'), el('span', 'te-meta', `${spec.abbreviation} · since ${spec.founded}`));
      add(card, logo, words);
      const helmets = el('div', 'te-helmets');
      for (const s of TEAM_OPTIONS.uniformSets) add(helmets, mount(drawHelmet(spec, s, `card-${s}`)));
      add(art, card, helmets);
    } else if (view === 'logo') add(art, mount(drawLogo(spec, 'big-logo')));
    else if (view === 'helmet') add(art, mount(drawHelmet(spec, set, 'big-helmet')));
    else if (view === 'front' || view === 'back') {
      add(art, mount(drawKit(spec, set, view)), mount(drawHelmet(spec, set, 'kit-helmet')));
    } else add(art, mount(drawField(spec, 'big-field')));
    for (const c of views.children) (c as HTMLElement).classList.toggle('on', (c as HTMLElement).dataset['view'] === view);
    for (const c of sets.children) (c as HTMLElement).classList.toggle('on', (c as HTMLElement).dataset['set'] === set);
    sets.hidden = !(view === 'helmet' || view === 'front' || view === 'back');
    tName.textContent = teamName(spec) || 'New team';
    tSub.textContent = dirty() ? 'Not saved yet' : 'Saved';
  }
  const redraw = (): void => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (alive) drawArt(); }); };
  const dirty = (): boolean => JSON.stringify(spec) !== savedJson;
  function look(path: string): void {
    const v = viewFor(path), s = setOf(path);
    if (s) set = s;
    if (v !== view && !(v === 'front' && view === 'back')) view = v;
  }

  // ---------- the form
  interface Row { f: Field; r: HTMLElement; val: HTMLElement; rst: HTMLButtonElement; msg: HTMLElement; sync: () => void }
  const rows = new Map<string, Row>();
  function remember(): void { record(hist, spec); syncUndo(); }
  function setValue(f: Field, v: unknown, rec = true): void {
    if (JSON.stringify(getPath(spec, f.path)) === JSON.stringify(v)) return;
    if (rec && !gesture) remember();
    spec = setPath(spec, f.path, v);
    look(f.path);
    rows.get(f.path)?.sync();
    if (f.path === 'abbreviation' || f.path.startsWith('palette.')) for (const r of rows.values()) r.sync();
    redraw();
  }
  const startGesture = (): void => { if (!gesture) { remember(); gesture = true; } };
  const endGesture = (): void => { gesture = false; };
  function syncUndo(): void { bUndo.disabled = !hist.past.length; bRedo.disabled = !hist.future.length; }

  function paletteChips(f: Field, current: () => unknown, onPick: (v: string) => void): HTMLElement {
    const wrap = el('div', 'te-chips te-swatches');
    for (const k of TEAM_OPTIONS.palette) {
      const b = btn('', 'te-sw', PALETTE_LABELS[k]);
      b.dataset['v'] = k;
      add(b, swatchSvg(spec.palette[k]), el('span', 'te-sw-l', (PALETTE_LABELS[k] ?? k).slice(0, 3)));
      b.addEventListener('click', () => onPick(k));
      add(wrap, b);
    }
    const custom = el('input', 'te-color');
    custom.type = 'color';
    custom.setAttribute('aria-label', `${f.label}: any colour`);
    custom.addEventListener('input', () => { startGesture(); onPick(custom.value); });
    custom.addEventListener('change', endGesture);
    add(wrap, custom);
    (wrap as HTMLElement & { sync?: () => void }).sync = () => {
      const v = current();
      for (const b of wrap.querySelectorAll<HTMLElement>('.te-sw')) {
        const k = b.dataset['v'] as keyof TeamSpec['palette'];
        b.classList.toggle('on', v === k);
        b.replaceChild(swatchSvg(spec.palette[k]), b.firstChild!);
      }
      const hex = typeof v === 'string' && v.startsWith('#') ? v : spec.palette[v as keyof TeamSpec['palette']] ?? '#000000';
      if (custom.value !== hex) custom.value = hex;
      custom.classList.toggle('on', typeof v === 'string' && v.startsWith('#'));
    };
    return wrap;
  }
  const syncOf = (e: HTMLElement): void => (e as HTMLElement & { sync?: () => void }).sync?.();
  const colorName = (v: unknown): string => (typeof v === 'string' && PALETTE_LABELS[v]) || String(v);

  function rowFor(f: Field): HTMLElement {
    const r = el('div', 'te-row'), head = el('div', 'te-row-h'), lbl = el('span', 'lbl', f.label), val = el('span', 'val'), rst = btn('↺', 'rst', `Reset ${f.label}`), msg = el('p', 'te-msg');
    add(head, lbl, val, rst);
    add(r, head);
    if (f.help) add(r, el('p', 'te-help', f.help));
    const kind = controlFor(f), get = (): unknown => getPath(spec, f.path);
    let sync: () => void = () => undefined;
    if (kind === 'text') {
      const input = el('input', 'te-text');
      input.type = 'text';
      input.maxLength = f.max_length ?? 64;
      input.setAttribute('aria-label', f.label);
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.addEventListener('focus', () => { remember(); gesture = true; });
      input.addEventListener('blur', endGesture);
      input.addEventListener('input', () => { const v = f.path === 'abbreviation' ? input.value.toUpperCase() : input.value; setValue(f, v, false); });
      add(r, input);
      sync = () => { const v = String(get() ?? ''); if (input.value !== v) input.value = v; val.textContent = `${v.length}/${f.max_length}`; };
    } else if (kind === 'toggle') {
      const box = el('div', 'te-chips');
      const on = btn('On', 'te-chip'), off = btn('Off', 'te-chip');
      on.addEventListener('click', () => setValue(f, true));
      off.addEventListener('click', () => setValue(f, false));
      add(box, on, off);
      add(r, box);
      sync = () => { const v = get() === true; on.classList.toggle('on', v); off.classList.toggle('on', !v); val.textContent = v ? 'On' : 'Off'; };
    } else if (kind === 'chips') {
      const box = el('div', 'te-chips');
      box.setAttribute('role', 'radiogroup');
      box.setAttribute('aria-label', f.label);
      for (const opt of f.options ?? []) {
        const c = btn(f.option_labels?.[opt] ?? opt, 'te-chip');
        c.dataset['v'] = opt;
        c.addEventListener('click', () => setValue(f, opt));
        add(box, c);
      }
      add(r, box);
      sync = () => { const v = get(); for (const c of box.children) (c as HTMLElement).classList.toggle('on', (c as HTMLElement).dataset['v'] === v); val.textContent = f.option_labels?.[String(v)] ?? String(v); };
    } else if (kind === 'slider' || kind === 'number') {
      const input = el('input', kind === 'slider' ? 'te-range' : 'te-text te-num');
      input.type = kind === 'slider' ? 'range' : 'number';
      input.min = String(f.min); input.max = String(f.max); input.step = String(f.step ?? 1);
      input.setAttribute('aria-label', f.label);
      if (kind === 'number') input.inputMode = 'numeric';
      input.addEventListener('pointerdown', startGesture);
      input.addEventListener('focus', startGesture);
      input.addEventListener('input', () => {
        const n = Number(input.value);
        if (input.value === '' || !Number.isFinite(n)) return;
        if (!gesture) remember();
        setValue(f, kind === 'number' ? n : f.type === 'int' ? Math.round(n) : n, false);
      });
      input.addEventListener('change', () => {
        endGesture();
        const n = Math.min(f.max!, Math.max(f.min!, f.type === 'int' ? Math.round(Number(input.value) || (f.default as number)) : Number(input.value)));
        if (n !== get()) setValue(f, n, false); else sync();
      });
      add(r, input);
      sync = () => { const v = get() as number; if (document.activeElement !== input || kind === 'slider') { if (Number(input.value) !== v) input.value = String(v); } val.textContent = fmtNum(f, v); };
    } else if (kind === 'color') {
      const chips = paletteChips(f, get, (v) => setValue(f, v, !gesture));
      add(r, chips);
      sync = () => { syncOf(chips); val.textContent = colorName(get()); };
    } else if (kind === 'hex') {
      const box = el('div', 'te-chips te-swatches');
      const custom = el('input', 'te-color');
      custom.type = 'color';
      custom.setAttribute('aria-label', `${f.label}: any colour`);
      custom.addEventListener('input', () => { startGesture(); setValue(f, custom.value, false); });
      custom.addEventListener('change', endGesture);
      add(box, custom);
      for (const hx of EDITOR.hexSwatches) { const b = btn('', 'te-sw', hx); b.dataset['v'] = hx; add(b, swatchSvg(hx)); b.addEventListener('click', () => setValue(f, hx)); add(box, b); }
      add(r, box);
      sync = () => { const v = String(get()); if (custom.value !== v) custom.value = v; for (const b of box.querySelectorAll<HTMLElement>('.te-sw')) b.classList.toggle('on', b.dataset['v'] === v); val.textContent = v; };
    } else {
      // colors: a short list, each a palette pick or any colour, with add and remove
      const box = el('div', 'te-multi');
      add(r, box);
      let built = -1, lines: HTMLElement[] = [];
      sync = () => {
        const v = (get() as string[]) ?? [];
        val.textContent = v.map(colorName).join(', ');
        if (built === v.length) { for (const c of lines) syncOf(c); return; }
        built = v.length;
        lines = [];
        box.replaceChildren();
        v.forEach((_, i) => {
          const line = el('div', 'te-multi-line');
          const chips = paletteChips(f, () => (getPath(spec, f.path) as string[])[i], (nv) => { const cur = [...(getPath(spec, f.path) as string[])]; cur[i] = nv; setValue(f, cur, !gesture); });
          add(line, el('span', 'te-multi-n', String(i + 1)), chips);
          if (v.length > (f.min_items ?? 1)) { const x = btn('×', 'te-ib te-ib-s', `Remove colour ${i + 1}`); x.addEventListener('click', () => { const cur = [...(getPath(spec, f.path) as string[])]; cur.splice(i, 1); setValue(f, cur); }); add(line, x); }
          syncOf(chips);
          lines.push(chips);
          add(box, line);
        });
        if (v.length < (f.max_items ?? 1)) { const bAdd = btn('+ Add a colour', 'te-btn te-add'); bAdd.addEventListener('click', () => { const cur = (getPath(spec, f.path) as string[]) ?? []; setValue(f, [...cur, cur[cur.length - 1] ?? 'light']); }); add(box, bAdd); }
      };
    }
    const fullSync = sync;
    const s2 = (): void => {
      fullSync();
      const v = get(), moved = JSON.stringify(v) !== JSON.stringify(f.default);
      r.classList.toggle('moved', moved);
      rst.disabled = !moved;
      const m = checkField(f, v);
      msg.textContent = m ?? '';
      msg.hidden = !m;
    };
    add(r, msg);
    rst.addEventListener('click', () => setValue(f, JSON.parse(JSON.stringify(f.default))));
    r.addEventListener('focusin', () => { look(f.path); redraw(); });
    rows.set(f.path, { f, r, val, rst, msg, sync: s2 });
    s2();
    return r;
  }

  function renderTab(): void {
    for (const t of tabs.children) { const on = (t as HTMLElement).dataset['tab'] === tab; t.classList.toggle('on', on); t.setAttribute('aria-selected', String(on)); }
    list.replaceChildren();
    rows.clear();
    const g = TEAM_SCHEMA.groups.find((x) => x.id === tab)!;
    let section: string | undefined;
    for (const f of g.fields) {
      if (f.section !== section) { section = f.section; if (section) add(list, el('div', 'te-sec', section)); }
      add(list, rowFor(f));
    }
    if (tab.startsWith('uniform_')) {
      const s = setOf(tab)!;
      const box = el('div', 'te-presets');
      add(box, el('div', 'te-sec', 'Styles for this uniform'));
      const grid = el('div', 'te-chips');
      for (const p of PRESETS) { const b = btn(p.name, 'te-chip'); b.addEventListener('click', () => setSpec(applyPreset(spec, p, s))); add(grid, b); }
      const copy = el('div', 'te-chips');
      for (const other of TEAM_OPTIONS.uniformSets) if (other !== s) {
        const b = btn(`Copy ${TEAM_OPTIONS.uniformLabels[other]}`, 'te-chip');
        b.addEventListener('click', () => setSpec(setPath(spec, `uniforms.${s}`, JSON.parse(JSON.stringify(spec.uniforms[other])))));
        add(copy, b);
      }
      add(box, grid, copy);
      add(list, box);
    }
    list.scrollTop = 0;
  }
  function setSpec(next: TeamSpec, rec = true): void {
    if (rec) remember();
    spec = clampTeam(next);
    renderTab();
    redraw();
  }

  // ---------- randomise
  function randomLook(): TeamSpec {
    return randomTeam(rand, { city: spec.city || 'City', nickname: spec.nickname || 'Team', id: spec.id, abbreviation: spec.abbreviation, stadiumName: spec.stadium.name, seed: spec.seed });
  }
  bRandAll.addEventListener('click', () => {
    const r = randomLook();
    setSpec({ ...r, founded: spec.founded, notes: spec.notes, roster: spec.roster, ...(spec.extra ? { extra: spec.extra } : {}) });
  });
  bRandTab.addEventListener('click', () => {
    if (tab === 'team') {
      const who = randomIdentity(rand);
      let s = { ...spec, ...who, abbreviation: abbreviate(who.city, who.nickname), id: slug(`${who.city}_${who.nickname}`) };
      s = setPath(setPath(s, 'stadium.endZones.text1', who.city.toUpperCase().slice(0, 16)), 'stadium.endZones.text2', who.nickname.toUpperCase().slice(0, 16));
      s = setPath(s, 'stadium.name', `${who.city} Stadium`);
      if (s.logo.text.value) s = setPath(s, 'logo.text.value', s.abbreviation.slice(0, s.logo.text.value.length > 1 ? 3 : 1));
      setSpec(s);
      return;
    }
    const r = randomLook(), g = TEAM_SCHEMA.groups.find((x) => x.id === tab)!;
    let s = spec;
    for (const f of g.fields) if (!['stadium.name', 'stadium.endZones.text1', 'stadium.endZones.text2'].includes(f.path)) s = setPath(s, f.path, getPath(r, f.path));
    setSpec(s);
  });

  // ---------- bars
  tabs.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
    if (!b) return;
    tab = b.dataset['tab']!;
    view = viewForTab(tab);
    const s = setOf(tab);
    if (s) set = s;
    renderTab();
    redraw();
  });
  views.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-view]'); if (b) { view = b.dataset['view'] as View; redraw(); } });
  sets.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-set]'); if (b) { set = b.dataset['set'] as UniformSet; redraw(); } });
  bUndo.addEventListener('click', () => { const p = undo(hist, spec); if (p) { setSpec(p, false); syncUndo(); } });
  bRedo.addEventListener('click', () => { const n = redo(hist, spec); if (n) { setSpec(n, false); syncUndo(); } });
  const onKey = (e: KeyboardEvent): void => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    e.preventDefault();
    (e.shiftKey ? bRedo : bUndo).click();
  };
  document.addEventListener('keydown', onKey);

  let toastTimer = 0;
  function say(text: string): void {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), EDITOR.toastMs);
  }

  // ---------- sheets
  let sheet: HTMLElement[] | null = null;
  function openSheet(build: (s: HTMLElement) => void): void {
    closeSheet();
    const veil = el('div', 'te-veil'), s = el('div', 'te-sheet');
    s.setAttribute('role', 'dialog');
    veil.addEventListener('click', closeSheet);
    build(s);
    add(root, veil, s);
    sheet = [veil, s];
  }
  function closeSheet(): void { if (sheet) for (const x of sheet) x.remove(); sheet = null; }

  function save(): boolean {
    const v = validateTeam(spec);
    if (!v.ok) {
      openSheet((s) => {
        add(s, el('h3', undefined, 'Fix these before saving'));
        const ul = el('ul', 'te-errors');
        for (const e of v.errors) {
          const li = el('li');
          const b = btn(e.message, 'te-link');
          b.addEventListener('click', () => { const f = TEAM_SCHEMA.groups.find((g) => g.fields.some((x) => x.path === e.path)); if (f) { tab = f.id; renderTab(); rows.get(e.path)?.r.scrollIntoView({ block: 'center' }); } closeSheet(); });
          add(li, b);
          add(ul, li);
        }
        add(s, ul);
      });
      return false;
    }
    try {
      saveTeam(o.storage, spec);
      savedJson = JSON.stringify(spec);
      say(`Saved ${teamName(spec)} on this device`);
      redraw();
      return true;
    } catch (err) {
      say(`Couldn't save: ${String((err as Error).message).slice(0, 80)}`);
      return false;
    }
  }
  bSave.addEventListener('click', () => { save(); });

  function card(name: string, sub: string, team: TeamSpec | null, run: () => void, key: string): HTMLButtonElement {
    const b = btn('', 'te-cardbtn');
    if (team) { const lg = el('span', 'te-cardbtn-logo'); add(lg, mount(drawLogo(team, `${key}-logo`))); add(b, lg); }
    const w = el('span', 'te-cardbtn-w');
    add(w, el('b', undefined, name), el('span', undefined, sub));
    add(b, w);
    b.addEventListener('click', () => { run(); closeSheet(); });
    return b;
  }

  bMenu.addEventListener('click', () => openSheet((s) => {
    add(s, el('h3', undefined, 'Styles'), el('p', undefined, 'Re-dress all three uniforms in a look. Your colours stay.'));
    const g1 = el('div', 'te-grid');
    for (const p of PRESETS) add(g1, card(p.name, p.note, null, () => setSpec(applyPreset(spec, p)), `p-${p.id}`));
    add(s, g1);

    const mine = loadTeams(o.storage);
    add(s, el('h3', undefined, `Saved on this device (${mine.length})`));
    if (!mine.length) add(s, el('p', undefined, 'Nothing saved yet. Save keeps a team here, in this browser.'));
    const g2 = el('div', 'te-grid');
    for (const m of mine) {
      const wrap = el('div', 'te-saved');
      add(wrap, card(teamName(m), m.abbreviation, m, () => { setSpec(m); savedJson = JSON.stringify(spec); redraw(); }, `s-${m.id}`));
      const del = btn('×', 'te-ib te-ib-s', `Delete ${teamName(m)} from this device`);
      del.addEventListener('click', () => { deleteTeam(o.storage, m.id); wrap.remove(); say(`Deleted ${teamName(m)}`); });
      add(wrap, del);
      add(g2, wrap);
    }
    add(s, g2);

    add(s, el('h3', undefined, 'Start from a league team'), el('p', undefined, 'A copy of one of the made-up league teams. Your team keeps nothing from before.'));
    const g3 = el('div', 'te-grid');
    for (const t of generateLeague(EDITOR.leagueSeed).teams) add(g3, card(teamName(t), t.abbreviation, t, () => setSpec(t), `l-${t.id}`));
    add(s, g3);

    add(s, el('h3', undefined, 'Share as a file'), el('p', undefined, 'A team is a small JSON file. Export it to keep or share; import one to edit it here.'));
    const acts = el('div', 'te-actions');
    const bDown = btn('Export file', 'te-btn'), bCopy = btn('Copy JSON', 'te-btn'), bUp = btn('Import file', 'te-btn'), bPaste = btn('Paste JSON', 'te-btn');
    const file = el('input');
    file.type = 'file';
    file.accept = 'application/json,.json';
    file.hidden = true;
    const notes = el('div', 'te-notes');
    notes.setAttribute('role', 'status');
    bDown.addEventListener('click', () => {
      const url = URL.createObjectURL(new Blob([exportTeam(spec)], { type: 'application/json' }));
      const a = el('a');
      a.href = url;
      a.download = fileName(spec);
      add(document.body, a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    bCopy.addEventListener('click', () => { void navigator.clipboard?.writeText(exportTeam(spec)).then(() => say('Copied the team as JSON'), () => say("Couldn't reach the clipboard")); });
    const take = (text: string): void => {
      const r = importTeam(text);
      notes.replaceChildren();
      if (!r.ok) { add(notes, el('p', 'te-msg', r.error)); return; }
      setSpec(r.team);
      closeSheet();
      say(r.notes.length ? `Imported ${teamName(r.team)} (${r.notes.length} fix${r.notes.length === 1 ? '' : 'es'})` : `Imported ${teamName(r.team)}`);
    };
    bUp.addEventListener('click', () => file.click());
    file.addEventListener('change', () => { const f = file.files?.[0]; if (f) void f.text().then(take); });
    bPaste.addEventListener('click', () => {
      notes.replaceChildren();
      const ta = el('textarea', 'te-paste');
      ta.rows = 5;
      ta.setAttribute('aria-label', 'Team JSON');
      ta.placeholder = '{ "kind": "team", ... }';
      const go = btn('Import this', 'te-btn pri');
      go.addEventListener('click', () => take(ta.value));
      add(notes, ta, go);
      ta.focus();
    });
    add(acts, bDown, bCopy, bUp, bPaste, file);
    add(s, acts, notes);
  }));

  function close(): void {
    if (!alive) return;
    alive = false;
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    closeSheet();
    root.remove();
    o.onClose();
  }
  bBack.addEventListener('click', () => {
    if (!dirty()) return close();
    openSheet((s) => {
      add(s, el('h3', undefined, `Keep ${teamName(spec) || 'this team'}?`), el('p', undefined, 'The changes are not saved yet.'));
      const acts = el('div', 'te-actions'), ok = btn('Save and close', 'te-btn pri'), drop = btn('Discard changes', 'te-btn'), stay = btn('Keep editing', 'te-btn');
      ok.addEventListener('click', () => { closeSheet(); if (save()) close(); });
      drop.addEventListener('click', () => { closeSheet(); close(); });
      stay.addEventListener('click', closeSheet);
      add(acts, ok, drop, stay);
      add(s, acts);
    });
  });

  syncUndo();
  renderTab();
  drawArt();
  return { close };
}
