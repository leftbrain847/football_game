/**
 * The defense designer (Q9 3b slice 2, #241): the editor over `DefenseDesign` (src/league/adapt/defense_design.ts), phone
 * first. Drag any of the eleven defenders to a spot (until he moves he stands where the package puts him), tap one for
 * his job as chips (the call's own, guard a man, cover an area, watch, rush: linemen too), and put the design in your
 * team's defense book (src/league/defense_designs.ts). A job the rules or the engine would drop is a disabled chip with
 * its reason; a drag that newly breaks a rule says so in the league's words with one tap to put him back; the strip under
 * the field lists everything broken, and the book button waits until it's legal. Nothing is refused silently.
 *
 * DOM only: the logic is defense.ts, the field is defense_draw.ts. Pointer events, no inline styles (CSP 'self'), names
 * go in as text.
 */
import {
  DEFAULT_DEFENSE_USE,
  DEFENSE_DESIGN_LIMITS,
  defenseViolationsOf,
  type DefenseDesign,
  type DefenseUse,
} from '../../league';
import { appBar, chip, emptyState, list, page, row, toast } from '../kit';
import { mount } from '../teams/svg';
import { el, render } from '../ui';
import { defenderAt, drawDefense } from './defense_draw';
import {
  DEFENSE_UI, dropWords, homeSeat, jobKinds, jobsOf, newDefenseBreaks, placeSeat, seatBreaks, seatHeading, seatsOf, snapDefender, tapJob, tapKind, areasOf,
} from './defense';
import type { Pt } from '../../league/adapt/legality/types';
import { downLabel, toggled, useWith } from './defense_use';
import { HOST_WORDS, type DefenseHost } from './host';
import './designer.css';

/** The defense list with its new button (the designer home's, and Design's Defenses section). `redraw`: the list changed. */
export function defenseSection(host: DefenseHost, open: (d: DefenseDesign) => void, redraw: () => void): HTMLElement[] {
  const designs = host.designs(), lib = host.library;
  const create = (): void => {
    const d = host.create('My defense');
    if ('reason' in d) toast(d.reason, 'bad');
    else open(d);
  };
  return [
    el('h3', { className: 'dz-sub', text: host.heading }),
    el('div', { className: 'dz-new' }, [el('button', { text: 'New defense', onClick: create })]),
    ...(lib ? [el('button', { className: 'ghost dz-lib-add', text: HOST_WORDS.addFromLibrary, onClick: () => lib.openAdd(redraw) })] : []),
    designs.length
      ? list(designs.map((e) => row({ title: e.design.name || e.title || 'New defense', sub: e.note, trail: [el('span', { className: 'fr-chev', text: '›' })], onClick: () => open(e.design) })))
      : emptyState('🛡', host.empty.title, host.empty.body),
  ];
}

export function editDefense(host: DefenseHost, start: DefenseDesign, back: () => void, backLabel = 'Back to your plays'): void {
  let d = start, dragFrom = d;
  let sel: number | null = null;
  let hl: { rule: string; players: string[] } | null = null;
  let placed: { from: DefenseDesign; breaks: ReturnType<typeof newDefenseBreaks> } | null = null;
  const rulesNow = () => host.rules();
  const set = (next: DefenseDesign): void => { d = next; host.changed(d); hl = null; placed = null; draw(); };
  const book = host.book;
  /** When your staff plays it, picked before it is in the book (after that the book keeps it). */
  let draftUse: DefenseUse = DEFAULT_DEFENSE_USE.fresh;

  const fieldBox = el('div', { className: 'dz-field-box' });
  const hint = el('p', { className: 'ui-note dz-hint' });
  const seatBox = el('div', { className: 'dz-panel dz-seat' });
  const placeBox = el('div', { className: 'dz-placed' });
  placeBox.setAttribute('role', 'status');
  const legal = el('div', { className: 'dz-legal' });
  legal.setAttribute('aria-live', 'polite');
  const bookBtn = el('button', { text: 'Put it in my book', onClick: () => give() });
  const outBtn = el('button', { className: 'ghost', text: 'Take it out', onClick: () => take() });
  const unsaved = el('p', { className: 'ui-note dz-unsaved', text: DEFENSE_UI.text.unsaved });
  let svg: SVGSVGElement | null = null;
  let seats = seatsOf(rulesNow(), d.packageId);

  const drawFieldOnly = (): void => {
    seats = seatsOf(rulesNow(), d.packageId);
    svg = mount(drawDefense(d, seats, { selected: sel, highlight: hl?.players ?? [], areas: areasOf(d, rulesNow()) })) as SVGSVGElement;
    fieldBox.replaceChildren(svg);
  };
  const toField = (e: PointerEvent): Pt => {
    const m = svg?.getScreenCTM();
    if (!svg || !m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: -p.y };
  };

  // One drag at a time, on the box (it outlives the SVG, which is redrawn as a man moves).
  let g: { idx: number; start: Pt; moved: boolean } | null = null;
  fieldBox.addEventListener('pointerdown', (e) => {
    if (!svg || g) return;
    const at = toField(e), hit = defenderAt(d, seats, at);
    fieldBox.setPointerCapture(e.pointerId);
    e.preventDefault();
    if (hit === null) { sel = null; draw(); return; }
    g = { idx: hit, start: at, moved: false };
    dragFrom = d;
  });
  fieldBox.addEventListener('pointermove', (e) => {
    if (!g) return;
    const p = toField(e);
    if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) < DEFENSE_UI.tapYds) return;
    g.moved = true;
    placed = null;
    hl = null;
    d = placeSeat(d, g.idx, snapDefender(p));
    drawFieldOnly();
    drawLegal();
  });
  const end = (): void => {
    const done = g;
    g = null;
    if (!done) return;
    sel = done.idx;
    if (done.moved) {
      host.changed(d);
      const breaks = newDefenseBreaks(dragFrom, d, rulesNow());
      placed = breaks.length ? { from: dragFrom, breaks } : null;
    }
    draw();
  };
  fieldBox.addEventListener('pointerup', end);
  fieldBox.addEventListener('pointercancel', end);

  const chips = (kids: HTMLElement[], label?: string): HTMLElement => el('div', { className: 'dz-group' }, [
    ...(label ? [el('span', { className: 'dz-label', text: label })] : []),
    el('div', { className: 'dz-chips' }, kids),
  ]);
  const pick = (f: (x: DefenseDesign) => DefenseDesign) => (): void => { set(f(d)); };

  /** One man's panel: his job as chips (a refused one disabled, its reason under the chips), then which man or area, and his spot. */
  function seatPanel(i: number): HTMLElement[] {
    const base = rulesNow(), kinds = jobKinds(d, i, base), nots = kinds.filter((c) => !c.allowed);
    const now = d.men[i]?.duty ?? null;
    const job = el('div', { className: 'dz-group dz-duty' }, [
      el('span', { className: 'dz-label', text: 'Job' }),
      el('div', { className: 'dz-chips' }, kinds.map((c) => {
        const b = chip(c.label, c.on, pick((x) => tapKind(x, i, c.kind, rulesNow())));
        if (!c.allowed) { b.disabled = true; b.classList.add('dz-no'); }
        return b;
      })),
      ...(nots.length ? [el('ul', { className: 'dz-nots' }, nots.map((c) => el('li', { text: `${c.label}: ${c.why.join(' ')}` })))] : []),
    ]);
    const kids: HTMLElement[] = [el('h3', { className: 'dz-who', text: seatHeading(d, seats, i) }), job];
    if (now && now.kind !== 'pressure') {
      const which = jobsOf(d, i, base).filter((j) => j.duty.kind === now.kind);
      kids.push(chips(which.map((j) => {
        const b = chip(j.label, j.on, pick((x) => tapJob(x, i, j.duty, rulesNow())));
        if (!j.allowed) { b.disabled = true; b.classList.add('dz-no'); b.title = j.why.join(' '); }
        return b;
      }), now.kind === 'guard' ? 'Guards' : now.kind === 'cover' ? 'Area' : 'Watches'));
      const refused = which.filter((j) => !j.allowed && j.why.length);
      if (refused.length) kids.push(el('ul', { className: 'dz-nots' }, refused.map((j) => el('li', { text: `${j.label}: ${j.why.join(' ')}` }))));
    }
    if (d.men[i]?.at) kids.push(chips([chip('Back to the package\'s spot', false, pick((x) => homeSeat(x, i)))], 'Spot'));
    const broken = seatBreaks(d, i, base);
    if (broken.length) kids.push(el('ul', { className: 'dz-nots dz-his' }, broken.map((v) => el('li', { text: v.text }))));
    return kids;
  }

  function packagePanel(): HTMLElement {
    const pk = rulesNow().formation.defensePackages;
    // In the book, the package is kept there at once, as the rest of when it's played is.
    const to = (packageId: string | undefined) => (): void => {
      if (book?.has(d.id) && !book.setPackage(d.id, packageId)) return;
      const { packageId: _p, ...rest } = d;
      set({ ...rest, ...(packageId !== undefined ? { packageId } : {}) });
    };
    return chips([
      chip(book ? DEFENSE_UI.text.anyPackage : DEFENSE_UI.text.own, d.packageId === undefined, to(undefined)),
      ...pk.map((p) => chip(p.label, d.packageId === p.id, to(p.id))),
    ], 'Package');
  }

  /** A franchise: when your staff plays it (package, downs, yards to go) and how often. In the book each tap is kept at once. */
  function usePanel(b: NonNullable<DefenseHost['book']>): HTMLElement {
    const U = DEFAULT_DEFENSE_USE, inBook = b.has(d.id), kept = inBook ? b.use(d.id) : draftUse;
    // One nobody has set yet plays on every call it fits that is left.
    const u: DefenseUse = kept ?? { often: 1 }, downs = Array.from({ length: rulesNow().sport.series.downsPerSeries }, (_, i) => i + 1), go = U.toGo.map((g) => g.id);
    const to = (next: DefenseUse) => (): void => {
      if (!inBook) draftUse = next;
      else if (!b.setUse(d.id, next)) return;
      draw();
    };
    const when = u.often > 0 ? [
      chips([chip('Any', !u.downs, to(useWith(u, { downs: undefined }))), ...downs.map((n) => chip(downLabel(n), !!u.downs?.includes(n), to(useWith(u, { downs: toggled(u.downs, n, downs) }))))], 'Down'),
      chips([chip('Any', !u.toGo, to(useWith(u, { toGo: undefined }))), ...U.toGo.map((g) => chip(g.label, !!u.toGo?.includes(g.id), to(useWith(u, { toGo: toggled(u.toGo, g.id, go) }))))], 'Yards to go'),
    ] : [];
    return el('div', { className: 'dz-panel dz-use' }, [
      el('h3', { className: 'dz-who', text: DEFENSE_UI.text.useHead }),
      el('p', { className: 'ui-note', text: DEFENSE_UI.text.useNote }),
      chips(U.often.map((o) => chip(o.label, !!kept && u.often === o.share, to(useWith(u, { often: o.share })))), 'How often'),
      packagePanel(),
      ...when,
      el('p', { className: 'dz-use-now', text: `${inBook ? b.words(d.id) : DEFENSE_UI.text.useNotYet}.` }),
    ]);
  }

  function drawPlaced(): void {
    const p = placed;
    if (!p) { placeBox.replaceChildren(); placeBox.className = 'dz-placed'; return; }
    placeBox.className = 'dz-placed shown';
    placeBox.replaceChildren(
      el('p', { className: 'dz-placed-head', text: dropWords(p.breaks.length) }),
      el('ul', {}, p.breaks.map((v) => el('li', { text: v.text }))),
      el('button', { className: 'ghost dz-undo', text: 'Put him back', onClick: () => { set(p.from); } }),
    );
  }

  function drawLegal(): void {
    const broken = defenseViolationsOf(d, rulesNow());
    if (hl && !broken.some((v) => v.rule === hl!.rule && v.players.join() === hl!.players.join())) hl = null;
    legal.className = `dz-legal ${broken.length ? 'bad' : 'good'}`;
    legal.replaceChildren(...(broken.length
      ? [
        el('p', { className: 'dz-legal-head', text: DEFENSE_UI.text.notLegal.replace('{n}', String(broken.length)) }),
        el('ul', {}, broken.map((v) => {
          const on = !!hl && hl.rule === v.rule && hl.players.join() === v.players.join();
          const b = el('button', { className: `dz-why${on ? ' on' : ''}`, text: v.text, onClick: () => {
            hl = on || !v.players.length ? null : { rule: v.rule, players: v.players };
            drawFieldOnly();
            drawLegal();
          } });
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
          return el('li', {}, [b]);
        })),
      ]
      : [el('p', { text: book ? DEFENSE_UI.text.legal : HOST_WORDS.deviceDefenseLegal })]));
    bookBtn.disabled = broken.length > 0 || !book?.team();
    const kept = book?.kept(d.id) ?? null, changed = !!kept && JSON.stringify({ ...d, rev: 0 }) !== JSON.stringify({ ...kept, rev: 0 });
    outBtn.hidden = !kept;
    unsaved.hidden = !changed;
    if (kept && !changed) bookBtn.disabled = true;
    bookBtn.textContent = kept ? 'Update my book' : 'Put it in my book';
  }

  function give(): void {
    const kept = book?.put(d, book.has(d.id) ? undefined : draftUse);
    if (!kept) return;
    d = kept;
    toast('In your defense book');
    draw();
  }
  function take(): void {
    if (!book?.team()) return;
    const use = book.use(d.id);
    if (!book.take(d.id)) return;
    // Put back in, it is played as it was.
    if (use) draftUse = use;
    toast('Taken out of your book');
    draw();
  }

  function draw(): void {
    const name = el('input', { className: 'dz-name' });
    name.type = 'text';
    name.maxLength = DEFENSE_DESIGN_LIMITS.maxName;
    name.value = d.name;
    name.placeholder = 'Name the defense';
    name.setAttribute('aria-label', 'Defense name');
    name.addEventListener('change', () => { d = { ...d, name: name.value.slice(0, DEFENSE_DESIGN_LIMITS.maxName) }; host.changed(d); draw(); });
    drawFieldOnly();
    hint.textContent = sel !== null ? `Defender ${sel + 1}: drag to move him, or give him a job below.` : 'Drag any of the eleven to a spot. Tap one for his job. G guard · C cover · W watch · P rush.';
    seatBox.replaceChildren(...(sel !== null ? seatPanel(sel) : []));
    drawLegal();
    drawPlaced();
    const lib = host.library, remove = host.remove;
    render(page(appBar({ kicker: `${host.owner} · Defense designer`, title: d.name || host.designs().find((x) => x.design.id === d.id)?.title || 'New defense', back: { label: backLabel, onClick: back } }), [
      el('div', { className: 'dz-top' }, [name]),
      fieldBox,
      hint,
      placeBox,
      seatBox,
      legal,
      ...(book ? [unsaved, el('div', { className: 'dz-actions' }, [bookBtn, outBtn])] : [el('p', { className: 'ui-note', text: HOST_WORDS.deviceDefenseNote })]),
      ...(lib ? [el('button', { className: 'ghost dz-lib-add', text: HOST_WORDS.saveToLibrary, onClick: () => lib.keep(d) })] : []),
      book ? usePanel(book) : packagePanel(),
      ...(remove ? [el('div', { className: 'dz-actions dz-foot' }, [el('button', { className: 'ghost dz-delete', text: 'Delete this defense', onClick: () => { remove.call(host, d.id); back(); } })])] : []),
    ], 'dz'));
  }
  draw();
  window.scrollTo(0, 0);
}
