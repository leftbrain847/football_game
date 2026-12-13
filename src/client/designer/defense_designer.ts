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
import type { FranchiseState } from '../../franchise';
import {
  DEFENSE_DESIGN_LIMITS,
  defenseBookEntries,
  defenseDesignsOf,
  defenseViolationsOf,
  giveDefenseDesign,
  leagueRulesOf,
  newDefenseDesign,
  newDefenseDesignId,
  takeBackDefenseDesign,
  type DefenseDesign,
} from '../../league';
import { appBar, chip, emptyState, list, page, row, toast } from '../kit';
import { mount } from '../teams/svg';
import { el, render } from '../ui';
import { defenderAt, drawDefense } from './defense_draw';
import {
  DEFENSE_UI, dropWords, forBook, homeSeat, jobKinds, jobsOf, newDefenseBreaks, placeSeat, seatBreaks, seatHeading, seatsOf, snapDefender, tapJob, tapKind, areasOf,
} from './defense';
import type { Pt } from '../../league/adapt/legality/types';
import './designer.css';

export interface DefenseOptions {
  state: () => FranchiseState;
  /** The franchise with a design saved or given (the caller keeps it and saves it). */
  save: (next: FranchiseState) => void | Promise<void>;
}

/** The designer home's defense section: a button for a new one and the user's team's book, each opening the editor. `back` returns to the page that calls this. */
export function defenseSection(o: DefenseOptions, back: () => void): HTMLElement[] {
  const s = o.state(), team = s.userTeamId;
  const book = team ? defenseBookEntries(s, team) : [];
  const create = (): void => {
    const n = newDefenseDesignId(o.state());
    if ('reasons' in n) { toast(n.reasons[0] ?? 'The league can\'t keep defenses yet.', 'bad'); return; }
    void o.save(n.state);
    editDefense(o, newDefenseDesign(n.id, 'My defense'), back);
  };
  return [
    el('h3', { className: 'dz-sub', text: 'Your defenses' }),
    el('div', { className: 'dz-new' }, [el('button', { text: 'New defense', onClick: create })]),
    book.length
      ? list(book.map((e) => row({ title: e.design.name || 'New defense', sub: `${defenseViolationsOf(e.design, leagueRulesOf(s)).length ? 'Not legal under today\'s rules' : 'Legal'} · in your book`, trail: [el('span', { className: 'fr-chev', text: '›' })], onClick: () => editDefense(o, e.design, back) })))
      : emptyState('🛡', 'No defense in your book', 'Place the eleven, give them jobs, and your staff plays it.'),
  ];
}

export function editDefense(o: DefenseOptions, start: DefenseDesign, back: () => void): void {
  let d = start, dragFrom = d;
  let sel: number | null = null;
  let hl: { rule: string; players: string[] } | null = null;
  let placed: { from: DefenseDesign; breaks: ReturnType<typeof newDefenseBreaks> } | null = null;
  const rulesNow = () => leagueRulesOf(o.state());
  const set = (next: DefenseDesign): void => { d = next; hl = null; placed = null; draw(); };

  const fieldBox = el('div', { className: 'dz-field-box' });
  const hint = el('p', { className: 'ui-note dz-hint' });
  const seatBox = el('div', { className: 'dz-panel dz-seat' });
  const placeBox = el('div', { className: 'dz-placed' });
  placeBox.setAttribute('role', 'status');
  const legal = el('div', { className: 'dz-legal' });
  legal.setAttribute('aria-live', 'polite');
  const bookBtn = el('button', { text: 'Put it in my book', onClick: () => give() });
  const outBtn = el('button', { className: 'ghost', text: 'Take it out of my book', onClick: () => take() });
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
    return chips([
      chip(DEFENSE_UI.text.own, d.packageId === undefined, pick((x) => { const { packageId: _p, ...rest } = x; return rest; })),
      ...pk.map((p) => chip(p.label, d.packageId === p.id, pick((x) => ({ ...x, packageId: p.id })))),
    ], 'Package');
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
      : [el('p', { text: DEFENSE_UI.text.legal })]));
    bookBtn.disabled = broken.length > 0 || !o.state().userTeamId;
    const team = o.state().userTeamId;
    outBtn.hidden = !(team && defenseBookEntries(o.state(), team).some((e) => e.design.id === d.id));
  }

  function give(): void {
    const s = o.state(), team = s.userTeamId;
    if (!team) { toast('Pick a team first.', 'bad'); return; }
    const prior = defenseDesignsOf(s).find((x) => x.id === d.id);
    const out = forBook(d, prior);
    const r = giveDefenseDesign(s, out, [team]);
    if (!r.ok) { toast(r.reasons[0] ?? 'It can\'t go in yet.', 'bad'); return; }
    d = out;
    void o.save(r.state);
    toast('In your defense book');
    draw();
  }
  function take(): void {
    const team = o.state().userTeamId;
    if (!team) return;
    void o.save(takeBackDefenseDesign(o.state(), d.id, [team]));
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
    name.addEventListener('change', () => { d = { ...d, name: name.value.slice(0, DEFENSE_DESIGN_LIMITS.maxName) }; draw(); });
    drawFieldOnly();
    hint.textContent = sel !== null ? `Defender ${sel + 1}: drag to move him, or give him a job below.` : 'Drag any of the eleven to a spot. Tap one for his job. G guard · C cover · W watch · P rush.';
    seatBox.replaceChildren(...(sel !== null ? seatPanel(sel) : []));
    drawLegal();
    drawPlaced();
    render(page(appBar({ kicker: 'Defense designer', title: d.name || 'New defense', back: { label: 'Back to your plays', onClick: back } }), [
      el('div', { className: 'dz-top' }, [name]),
      fieldBox,
      hint,
      placeBox,
      seatBox,
      legal,
      el('div', { className: 'dz-actions' }, [bookBtn, outBtn]),
      packagePanel(),
    ], 'dz'));
  }
  draw();
  window.scrollTo(0, 0);
}
