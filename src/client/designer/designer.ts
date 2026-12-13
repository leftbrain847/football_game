/**
 * The play designer (phone first): your plays, and the editor. Drag any of the eleven to line him up, linemen too
 * (split them wide, a swinging gate, an empty backfield); tap any of them, the QB too, for one panel (seat.ts): his job
 * as chips (throw, hand off, carry, run a route, stay in as a read, block), one the league's rules or the game won't
 * allow shown disabled with why, then his route from the library or drawn, his place in the QB's reads, his position,
 * number and whether he reported eligible. The QB's drop and depth stay with the play's chips (the back can cover him). Quick
 * formations are chips (`DESIGN_PRESETS`). Every man wears an eligibility marker, and the strip under the field says
 * "Legal ✓" or lists each broken rule of the league's set (`violationsOf`); tap one to light up the players it names. The QB's drop or
 * boot, a play-action fake, the run scheme and its direction are chips. Legality shows live: if it's legal it ships.
 * Test it runs the play headless against a spread of defenses; Add to playbook puts it in your team's book or any
 * team's (src/league/designs.ts), where staffs copy and grow it like any play.
 *
 * DOM only: the model, the rules and the tests are src/league/adapt/design.ts and tryout.ts; the field is draw.ts's
 * SVG data. Pointer events, no inline styles (CSP 'self'), names go in as text.
 */
import type { FranchiseState } from '../../franchise';
import {
  DESIGN_LIMITS,
  QB_ACTIONS,
  designOf,
  designsOf,
  deleteDesign,
  giveDesign,
  legalityOf,
  leagueProgramOf,
  manLabel,
  moveMan,
  moveLineman,
  linemenOf,
  linemanNumber,
  manNumber,
  parseNumber,
  withNumber,
  violationsOf,
  newDesign,
  newDesignId,
  qbActionLabel,
  saveDesign,
  snapQb,
  snapSpot,
  takeBack,
  teamsWith,
  thinPath,
  tryProgram,
  leagueOf,
  leagueRulesOf,
  benchedDesigns,
  type DesignRoute,
  type PlayDesign,
  type Pt,
  type Tryout,
} from '../../league';
import { ROUTE_LIBRARY, RUN_LIBRARY } from '../../league/adapt/program';
import { DESIGN_PRESETS } from '../../league/adapt/presets';
import { lineLabel } from '../../league/adapt/legality';
import { newBreaks } from '../../league/adapt/eleven';
import { placedWords } from './seat';
import { teamName } from '../../teams';
import { appBar, chip, emptyState, hero, list, page, row, sheet, tabs, toast } from '../kit';
import { mount } from '../teams/svg';
import { el, render } from '../ui';
import { returnTo } from '../nav/keep';
import { playName } from '../league/play_link';
import { drawField, seatAt } from './draw';
import { canDrawRoute, dutyChips, seatHeading, seatKeyOf, seatOf, tapDuty } from './seat';
import { seatViolations } from '../../league/adapt/eleven';
import { defenseSection } from './defense_designer';
import './designer.css';

export interface DesignerOptions {
  state: () => FranchiseState;
  /** The franchise with a design saved or given (the caller keeps it and saves it). */
  save: (next: FranchiseState) => void | Promise<void>;
  onBack: () => void;
  backLabel: string;
  /** Open straight into a new play. */
  startNew?: 'pass' | 'run';
  /** A play's page in the League section (by its lore id), coming back to `back`; null when the league has none. */
  openPlay?: (id: string, back: () => void) => (() => void) | null;
}

export const DESIGNER_UI = {
  /** QB depths offered as chips (yards behind the ball). */
  qbDepths: [{ label: 'Under center', yds: 1 }, { label: 'Pistol', yds: 3.5 }, { label: 'Shotgun', yds: 5 }, { label: 'Deep', yds: 7 }],
  /** A finger moving less than this (yards) is a tap. */
  tapYds: 1,
};

const OUTCOME_WORDS: Record<string, string> = { catch: 'Catch', incomplete: 'Incomplete', interception: 'Interception', touchdown: 'Touchdown', sack: 'Sack', run: 'Run', fumble: 'Fumble' };

export function openDesigner(o: DesignerOptions): void {
  const persist = (next: FranchiseState): void => { void o.save(next); };

  function create(kind: 'pass' | 'run'): void {
    const n = newDesignId(o.state());
    const d = newDesign(n.id, kind, kind === 'pass' ? 'My pass' : 'My run');
    persist(saveDesign(n.state, d));
    edit(d);
  }

  function home(): void {
    const s = o.state(), b = designsOf(s), benched = new Set(benchedDesigns(s).map((x) => x.id));
    const rows = b.plays.map((d) => {
      const n = teamsWith(s, d.id).length, bad = legalityOf(d, leagueRulesOf(s)).length;
      const off = benched.has(d.id) || [...benched].some((id) => id.startsWith(`${d.id}-`));
      return row({ title: `${d.kind === 'run' ? 'Run' : 'Pass'} · ${d.name || 'New play'}`, sub: `${off ? 'Benched: the league\'s rules changed' : bad ? `Not legal yet (${bad} to fix)` : 'Legal'} · ${n ? `in ${n} playbook${n === 1 ? '' : 's'}` : 'in no playbook yet'}`, trail: [el('span', { className: 'fr-chev', text: '›' })], onClick: () => edit(d) });
    });
    render(page(appBar({ kicker: 'Play designer', title: 'Your plays', back: { label: o.backLabel, onClick: o.onBack } }), [
      hero('Draw it, test it, ship it', 'If it\'s legal, it goes in a playbook, yours or any team\'s, and the league finds out what it\'s worth. Staffs copy what works and grow their own plays from it.'),
      el('div', { className: 'dz-new' }, [
        el('button', { text: 'New pass play', onClick: () => create('pass') }),
        el('button', { className: 'ghost', text: 'New run play', onClick: () => create('run') }),
      ]),
      rows.length ? list(rows) : emptyState('✎', 'No plays yet', 'Start one: the engine\'s own formation, everyone blocking, ready for your routes.'),
      ...defenseSection(o, home),
    ], 'dz'));
    window.scrollTo(0, 0);
  }

  function edit(start: PlayDesign): void {
    let d = start;
    let sel: number | null = null, qbSel = false, lineSel: number | null = null;
    /** The players the tapped broken rule names (lit on the field), and which rule. */
    let hl: { rule: string; players: string[] } | null = null;
    /** The last drop's new broken rules (in the league's words) and the design before it, to put him back. */
    let placed: { from: PlayDesign; breaks: ReturnType<typeof newBreaks> } | null = null;
    let dragFrom: PlayDesign = d;
    let drawing: 'route' | 'path' | null = null;
    let tried: Tryout | null = null;
    const keep = (): void => persist(saveDesign(o.state(), d));
    const set = (next: PlayDesign, redraw = true): void => { d = next; tried = null; hl = null; placed = null; if (redraw) draw(); };
    const rulesNow = () => leagueRulesOf(o.state());

    // The field, kept across redraws of the panels so a drag never loses its element.
    const fieldBox = el('div', { className: 'dz-field-box' });
    const hint = el('p', { className: 'ui-note dz-hint' });
    const panel = el('div', { className: 'dz-panel' });
    /** The tapped man's panel, right under the field so a tap shows his job without a scroll. */
    const seatBox = el('div', { className: 'dz-panel dz-seat' });
    /** Why the last drop is not legal, with one tap to undo it; it stays until the next edit. */
    const placeBox = el('div', { className: 'dz-placed' });
    placeBox.setAttribute('role', 'status');
    const legal = el('div', { className: 'dz-legal' });
    legal.setAttribute('aria-live', 'polite');
    const result = el('div', { className: 'dz-result' });
    result.setAttribute('aria-live', 'polite');

    let svg: SVGSVGElement | null = null;
    const drawFieldOnly = (): void => {
      svg = mount(drawField(d, { selected: sel, qbSelected: qbSel, lineSelected: lineSel, highlight: hl?.players ?? [], rules: rulesNow().formationRules })) as SVGSVGElement;
      fieldBox.replaceChildren(svg);
    };
    const toField = (e: PointerEvent): Pt => {
      const m = svg?.getScreenCTM();
      if (!svg || !m) return { x: 0, y: 0 };
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      return { x: p.x, y: -p.y };
    };

    // --- pointer: drag a man or the QB, or draw a route / the run's path --------------------------------------------
    // One gesture at a time, on the box (it outlives the SVG, which is redrawn as a man moves).
    type Gesture = { kind: 'drag'; idx: number | null; line: number | null; qb: boolean; start: Pt; moved: boolean } | { kind: 'stroke'; trail: Pt[] };
    let g: Gesture | null = null;
    fieldBox.addEventListener('pointerdown', (e) => {
      if (!svg || g) return;
      // Who the finger touches: the nearest mark within his tap circle (`seatAt`), not the top-most drawn one.
      const at = toField(e), hit = seatAt(d, at);
      const idx = hit?.startsWith('m') ? Number(hit.slice(1)) : null;
      const li = hit?.startsWith('ol') ? Number(hit.slice(2)) : null;
      fieldBox.setPointerCapture(e.pointerId);
      e.preventDefault();
      // Drawing: a stroke replaces the route (or path); a tap adds a point. Touching another man picks him instead
      // (and ends the drawing). A route is drawn only for a man who may have one (`canDrawRoute`).
      const now = seatKeyOf(sel, lineSel, qbSel), other = hit !== null && hit !== now;
      if (drawing === 'route' && !canDrawRoute(d, now, rulesNow())) drawing = null;
      if (drawing && !(drawing === 'route' && other)) { g = { kind: 'stroke', trail: [at] }; return; }
      if (hit === null) { g = null; sel = null; lineSel = null; qbSel = false; drawing = null; draw(); return; }
      g = { kind: 'drag', idx, line: li, qb: hit === 'qb', start: at, moved: false };
      dragFrom = d;
    });
    fieldBox.addEventListener('pointermove', (e) => {
      if (!g) return;
      const p = toField(e);
      if (g.kind === 'stroke') { g.trail.push(p); preview(g.trail); return; }
      if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) < DESIGNER_UI.tapYds) return;
      g.moved = true;
      placed = null;
      d = g.qb ? { ...d, qb: snapQb(p) } : g.line !== null ? moveLineman(d, g.line, snapSpot(p)) : moveMan(d, g.idx!, snapSpot(p));
      tried = null;
      hl = null;
      drawFieldOnly();
      drawLegal();
    });
    const end = (): void => {
      const done = g;
      g = null;
      if (!done) return;
      if (done.kind === 'stroke') { finishStroke(done.trail); return; }
      const was = seatKeyOf(sel, lineSel, qbSel);
      if (done.qb) { qbSel = true; sel = null; lineSel = null; } else if (done.line !== null) { lineSel = done.line; sel = null; qbSel = false; } else { sel = done.idx; lineSel = null; qbSel = false; }
      if (drawing === 'route' && seatKeyOf(sel, lineSel, qbSel) !== was) drawing = null; // a route being drawn belongs to the man it was started for
      if (done.moved) {
        keep();
        const breaks = newBreaks(dragFrom, d, rulesNow());
        placed = breaks.length ? { from: dragFrom, breaks } : null;
      }
      draw();
    };
    fieldBox.addEventListener('pointerup', end);
    fieldBox.addEventListener('pointercancel', end);

    const preview = (trail: Pt[]): void => {
      if (!svg) return;
      const old = svg.querySelector('.dz-stroke');
      old?.remove();
      const line = mount({ tag: 'polyline', attrs: { class: 'dz-stroke', points: trail.map((p) => `${p.x},${-p.y}`).join(' ') }, children: [] });
      svg.appendChild(line);
    };

    function finishStroke(trail: Pt[]): void {
      const first = trail[0]!, last = trail[trail.length - 1]!;
      const tap = Math.hypot(last.x - first.x, last.y - first.y) < DESIGNER_UI.tapYds && trail.length < 6;
      if (drawing === 'route' && !canDrawRoute(d, seatKeyOf(sel, lineSel, qbSel), rulesNow())) { drawing = null; draw(); return; }
      if (drawing === 'route' && lineSel !== null) {
        const w = d.line ? d : { ...d, line: linemenOf(d) }, l = w.line![lineSel]!;
        const had = l.route?.kind === 'drawn' ? l.route.points : [];
        const points = tap ? [...had, { x: Math.round(first.x * 2) / 2, y: Math.round(first.y * 2) / 2 }].slice(0, DESIGN_LIMITS.maxPoints) : thinPath(trail, l.at);
        const end = l.route?.kind === 'drawn' ? l.route.end : 'continue';
        set({ ...w, line: w.line!.map((x, j) => (j === lineSel ? { ...x, route: { kind: 'drawn', end, points } } : x)) });
      } else if (drawing === 'route' && sel !== null) {
        const m = d.men[sel]!;
        const had = m.route?.kind === 'drawn' ? m.route.points : [];
        const points = tap ? [...had, { x: Math.round(first.x * 2) / 2, y: Math.round(first.y * 2) / 2 }].slice(0, DESIGN_LIMITS.maxPoints) : thinPath(trail, m.at);
        const end = m.route?.kind === 'drawn' ? m.route.end : 'continue';
        set({ ...d, men: d.men.map((x, j) => (j === sel ? { ...x, route: { kind: 'drawn', end, points } } : x)) });
      } else if (drawing === 'path') {
        const c = d.men[d.run.carrier];
        const had = d.run.path ?? [];
        const path = tap ? [...had, { x: Math.round(first.x * 2) / 2, y: Math.round(first.y * 2) / 2 }].slice(0, DESIGN_LIMITS.maxPoints) : thinPath(trail, c?.at ?? first);
        set({ ...d, run: { ...d.run, path } });
      } else draw();
      keep();
    }

    // --- panels -----------------------------------------------------------------------------------------------------
    const chips = (kids: HTMLElement[], label?: string): HTMLElement => el('div', { className: 'dz-group' }, [
      ...(label ? [el('span', { className: 'dz-label', text: label })] : []),
      el('div', { className: 'dz-chips' }, kids),
    ]);
    const pick = (f: (x: PlayDesign) => PlayDesign) => (): void => { set(f(d)); keep(); };

    /**
     * One panel for whoever is tapped, any of the eleven (Q9 part 2): his job first, each duty a chip (one he may not
     * take is disabled, and the reason is written under the chips), then what goes with it (his route, his place in the
     * reads), then his position, number, eligibility and spot, and the broken rules that name him.
     */
    function seatPanel(key: string): HTMLElement[] {
      const base = rulesNow(), s = seatOf(d, key, base);
      if (!s) return [];
      const duties = dutyChips(d, key, base), nots = duties.filter((c) => !c.allowed);
      const job = el('div', { className: 'dz-group dz-duty' }, [
        el('span', { className: 'dz-label', text: 'Job' }),
        el('div', { className: 'dz-chips' }, duties.map((c) => {
          const b = chip(c.label, c.on, pick((x) => tapDuty(x, key, c.kind, rulesNow())));
          if (!c.allowed) { b.disabled = true; b.classList.add('dz-no'); }
          return b;
        })),
        ...(nots.length ? [el('ul', { className: 'dz-nots' }, nots.map((c) => el('li', { text: `${c.label}: ${c.why.join(' ')}` })))] : []),
      ]);
      const kids: HTMLElement[] = [el('h3', { className: 'dz-who', text: seatHeading(s) }), job];
      const routeOk = duties.some((c) => c.kind === 'route' && (c.allowed || c.on));
      if (key === 'qb') {
        kids.push(el('p', { className: 'ui-note', text: d.kind === 'pass' ? 'His drop and his depth are with the play\'s chips below. A run makes him hand off.' : 'His depth is with the play\'s chips below. A pass makes him throw.' }));
      } else if (key.startsWith('m')) {
        const i = Number(key.slice(1)), m = d.men[i]!;
        const setMan = (f: (x: PlayDesign['men'][number]) => PlayDesign['men'][number]) => pick((x) => ({ ...x, men: x.men.map((y, j) => (j === i ? f(y) : y)) }));
        if (d.kind === 'pass') {
          const r = m.route;
          if (routeOk) kids.push(routeChips(r, (route) => setMan((y) => ({ ...y, route }))));
          if (r?.kind === 'drawn') {
            kids.push(chips([
              chip('Keep running', r.end === 'continue', setMan((y) => ({ ...y, route: { ...r, end: 'continue' } }))),
              chip('Settle', r.end === 'stop', setMan((y) => ({ ...y, route: { ...r, end: 'stop' } }))),
              chip('Undo a point', false, setMan((y) => ({ ...y, route: { ...r, points: r.points.slice(0, -1) } }))),
            ], 'At the end'));
          }
          const at = d.pass.reads.indexOf(i);
          if (r || at >= 0) {
            kids.push(chips([
              chip(at >= 0 ? `Read ${at + 1} · tap to drop` : 'Add to the reads', at >= 0, pick((x) => ({ ...x, pass: { ...x.pass, reads: at >= 0 ? x.pass.reads.filter((j) => j !== i) : [...x.pass.reads, i] } }))),
            ], 'QB\'s progression'));
          }
        }
        kids.push(
          chips((['WR', 'TE', 'RB'] as const).map((r) => chip(r, m.role === r, setMan((y) => ({ ...y, role: r })))), 'Position'),
          jersey(manNumber(d, i), m.number !== undefined, (n) => setMan((y) => withNumber(y, n))()),
          chips([chip(m.reported ? 'Reported eligible ✓' : 'Report eligible', !!m.reported, setMan((y) => ({ ...y, reported: !y.reported })))], 'Eligibility'),
        );
      } else {
        const i = Number(key.slice(2)), ls = linemenOf(d), l = ls[i]!;
        const setLine = (f: (x: (typeof ls)[number]) => (typeof ls)[number]) => pick((x) => {
          const w = x.line ? x : { ...x, line: linemenOf(x) };
          return { ...w, line: w.line!.map((y, j) => (j === i ? f(y) : y)) };
        });
        if (d.kind === 'pass' && routeOk) kids.push(routeChips(l.route, (route) => setLine((y) => ({ ...y, route }))));
        if (d.kind === 'run') kids.push(el('p', { className: 'ui-note', text: 'On a run every lineman blocks: in the trenches near the ball, downfield when he\'s split out wide.' }));
        kids.push(
          jersey(linemanNumber(d, i), d.line?.[i]?.number !== undefined, (n) => setLine((y) => withNumber(y, n))()),
          chips([chip(l.reported ? 'Reported eligible ✓' : 'Report eligible', !!l.reported, setLine((y) => ({ ...y, reported: !y.reported })))], 'Eligibility'),
        );
        if (d.line) {
          const home = linemenOf({ ...d, line: undefined })[i]!.at;
          if (home.x !== l.at.x || home.y !== l.at.y) kids.push(chips([chip('Back to his usual spot', false, pick((x) => moveLineman(x, i, home)))], 'Spot'));
        }
      }
      const broken = seatViolations(d, key, base);
      if (broken.length) kids.push(el('ul', { className: 'dz-nots dz-his' }, broken.map((v) => el('li', { text: v.text }))));
      return kids;
    }

    /** The route chips: the library and Draw (a library chip gives him that route; Draw lets a finger draw one). */
    function routeChips(r: DesignRoute | null | undefined, setRoute: (route: DesignRoute) => () => void): HTMLElement {
      return chips([
        ...ROUTE_LIBRARY.map((lib) => chip(lib.label, r?.kind === 'library' && r.id === lib.id, setRoute({ kind: 'library', id: lib.id }))),
        chip(drawing === 'route' ? 'Drawing… done' : 'Draw ✎', drawing === 'route', () => { drawing = drawing === 'route' || !canDrawRoute(d, seatKeyOf(sel, lineSel, qbSel), rulesNow()) ? null : 'route'; draw(); }),
      ], 'Route');
    }

    /** A jersey number field: typed, checked as typed (blank = the usual number). */
    function jersey(now: number, set: boolean, onSet: (n: number | undefined) => void): HTMLElement {
      const input = el('input', { className: 'dz-num-in' });
      input.type = 'text';
      input.inputMode = 'numeric';
      input.maxLength = 2;
      input.value = set ? String(now) : '';
      input.placeholder = String(now);
      input.setAttribute('aria-label', 'Jersey number');
      input.addEventListener('change', () => onSet(parseNumber(input.value)));
      return el('label', { className: 'dz-group' }, [el('span', { className: 'dz-label', text: 'Number' }), input]);
    }

    function playPanel(): HTMLElement[] {
      const kids: HTMLElement[] = [chips(DESIGN_PRESETS.map((pr) => chip(pr.label, false, pick((x) => pr.apply(x)))), 'Quick formations')];
      if (d.kind === 'pass') {
        kids.push(chips(QB_ACTIONS.map((a) => chip(qbActionLabel(a), d.pass.action === a, pick((x) => ({ ...x, pass: { ...x.pass, action: a } })))), 'QB'));
        kids.push(chips([chip('No fake', d.pass.fake === null, pick((x) => ({ ...x, pass: { ...x.pass, fake: null } }))),
          ...RUN_LIBRARY.filter((r) => !r.directSnap).map((r) => chip(r.label, d.pass.fake === r.id, pick((x) => ({ ...x, pass: { ...x.pass, fake: r.id } }))))], 'Play action'));
      } else {
        kids.push(chips(RUN_LIBRARY.map((r) => chip(r.label, d.run.scheme === r.id, pick((x) => ({ ...x, run: { ...x.run, scheme: r.id } })))), 'Scheme'));
        kids.push(chips([
          chip('Left', d.run.dir === -1, pick((x) => ({ ...x, run: { ...x.run, dir: -1, path: x.run.path?.map((p) => ({ x: -p.x, y: p.y })) ?? null } }))),
          chip('Right', d.run.dir === 1, pick((x) => ({ ...x, run: { ...x.run, dir: 1, path: x.run.path?.map((p) => ({ x: -p.x, y: p.y })) ?? null } }))),
        ], 'Direction'));
        kids.push(chips([
          chip('Scheme\'s path', !d.run.path, pick((x) => ({ ...x, run: { ...x.run, path: null } }))),
          chip(drawing === 'path' ? 'Drawing… done' : 'Draw the path ✎', drawing === 'path', () => { drawing = drawing === 'path' ? null : 'path'; sel = null; draw(); }),
        ], 'Carrier\'s path'));
      }
      kids.push(chips(DESIGNER_UI.qbDepths.map((q) => chip(q.label, d.qb.x === 0 && d.qb.y === -q.yds, pick((x) => ({ ...x, qb: { x: 0, y: -q.yds } })))), 'QB depth'));
      kids.push(chips([
        chip('Balanced', d.unbalanced === 0, pick((x) => ({ ...x, unbalanced: 0 }))),
        chip('Unbalanced left', d.unbalanced === -1, pick((x) => ({ ...x, unbalanced: -1 }))),
        chip('Unbalanced right', d.unbalanced === 1, pick((x) => ({ ...x, unbalanced: 1 }))),
      ], 'Line'));
      return kids;
    }

    function drawPlaced(): void {
      const p = placed;
      if (!p) { placeBox.replaceChildren(); placeBox.className = 'dz-placed'; return; }
      placeBox.className = 'dz-placed shown';
      placeBox.replaceChildren(
        el('p', { className: 'dz-placed-head', text: placedWords(p.breaks.length) }),
        el('ul', {}, p.breaks.map((v) => el('li', { text: v.text }))),
        el('button', { className: 'ghost dz-undo', text: 'Put him back', onClick: () => { set(p.from); keep(); } }),
      );
    }

    function drawLegal(): void {
      const broken = violationsOf(d, rulesNow());
      if (hl && !broken.some((v) => v.rule === hl!.rule && v.players.join() === hl!.players.join())) hl = null;
      legal.className = `dz-legal ${broken.length ? 'bad' : 'good'}`;
      legal.replaceChildren(...(broken.length
        ? [
          el('p', { className: 'dz-legal-head', text: `Not legal: ${broken.length} to fix. Tap one to see who.` }),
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
        : [el('p', { text: 'Legal ✓ It ships.' })]));
      for (const b of [testBtn, giveBtn]) b.disabled = broken.length > 0;
    }

    function drawResult(): void {
      if (!tried) { result.replaceChildren(); return; }
      result.replaceChildren(
        el('p', { className: 'dz-line', text: tried.line }),
        el('ol', { className: 'dz-snaps' }, tried.snaps.map((s) => el('li', {}, [
          el('span', { className: 'dz-snap-d', text: s.defense }),
          el('span', { text: OUTCOME_WORDS[s.outcome] ?? s.outcome }),
          el('b', { text: `${s.yards >= 0 ? '+' : ''}${s.yards}` }),
        ]))),
        el('p', { className: 'ui-note', text: 'One snap against each defense, neutral players, 1st and 10 at their 35, the ball moved across the hashes. What happened, not a grade.' }),
      );
    }

    const testBtn = el('button', { text: 'Test it', onClick: () => {
      keep();
      const s = o.state(), rules = leagueOf(s)?.rules ?? {};
      tried = tryProgram(leagueProgramOf(s, d), rules);
      drawResult();
    } });
    const giveBtn = el('button', { className: 'ghost', text: 'Add to playbook', onClick: () => { keep(); giveSheet(); } });

    function giveSheet(): void {
      const s = o.state(), mine = s.userTeamId, holding = new Set(teamsWith(s, d.id));
      const picked = new Set<string>(holding.size ? holding : mine ? [mine] : []);
      const sh = sheet('Add to playbook');
      const body = (): void => {
        const teams = [...s.league.teams].sort((a, b) => (a.id === mine ? -1 : b.id === mine ? 1 : teamName(a).localeCompare(teamName(b))));
        sh.body.replaceChildren(
          el('p', { className: 'ui-note', text: 'Pick the teams whose staffs get it. Yours is first. They\'ll run it in simmed games; everyone sees it on film and can copy it. It stays yours.' }),
          // The button first: thirty-odd team chips run off a phone screen.
          el('div', { className: 'dz-actions' }, [
            el('button', { text: picked.size ? `Put it in ${picked.size} playbook${picked.size === 1 ? '' : 's'}` : holding.size ? 'Take it out of every playbook' : 'Pick a team', onClick: () => {
              const add = [...picked], drop = [...holding].filter((t) => !picked.has(t));
              if (!add.length && !drop.length) return;
              let next = drop.length ? takeBack(o.state(), d.id, drop) : o.state();
              if (add.length) {
                const r = giveDesign(next, d.id, add);
                if (!r.ok) { toast(r.reasons[0] ?? 'It can\'t go in yet.', 'bad'); return; }
                next = r.state;
              }
              persist(next);
              sh.close();
              toast(add.length ? `In ${add.length} playbook${add.length === 1 ? '' : 's'}` : 'Taken out of every playbook');
              draw();
            } }),
          ]),
          el('div', { className: 'dz-chips dz-teams' }, teams.map((t) => chip(`${t.id === mine ? '★ ' : ''}${teamName(t)}`, picked.has(t.id), () => { if (picked.has(t.id)) picked.delete(t.id); else picked.add(t.id); body(); }))),
        );
      };
      body();
    }

    function draw(): void {
      const s = o.state(), n = teamsWith(s, d.id).length;
      const name = el('input', { className: 'dz-name' });
      name.type = 'text';
      name.maxLength = DESIGN_LIMITS.maxName;
      name.value = d.name;
      name.placeholder = 'Name the play';
      name.setAttribute('aria-label', 'Play name');
      name.addEventListener('change', () => { d = { ...d, name: name.value.slice(0, DESIGN_LIMITS.maxName) }; keep(); draw(); });
      const kind = tabs([{ id: 'pass', label: 'Pass' }, { id: 'run', label: 'Run' }] as const, d.kind, (k) => { set({ ...d, kind: k }); keep(); });
      drawFieldOnly();
      hint.textContent = drawing === 'route' && lineSel !== null ? `Draw ${lineLabel(lineSel, 5)}'s route with your finger, or tap to add points. Tap Drawing… done when you're done.`
        : drawing === 'route' && sel !== null ? `Draw ${manLabel(d, sel)}'s route with your finger, or tap to add points. Tap Drawing… done when you're done.`
        : drawing === 'path' ? 'Draw the ball carrier\'s path, or tap to add points. A handoff starts at the mesh with the QB.'
          : sel !== null ? `${manLabel(d, sel)}: drag to move him, or give him a job below.` : lineSel !== null ? `${lineLabel(lineSel, 5)}: drag him anywhere (split him out, a swinging gate), or give him a job below.` : qbSel ? 'The QB: drag him anywhere.' : 'Drag any of the eleven to line him up, linemen too. Tap any player, the QB too, for his job. E eligible · R reported · ✕ ineligible.';
      const key = seatKeyOf(sel, lineSel, qbSel);
      seatBox.replaceChildren(...(key ? seatPanel(key) : []));
      panel.replaceChildren(...playPanel());
      drawLegal();
      drawPlaced();
      drawResult();
      render(page(appBar({ kicker: 'Play designer', title: d.name || 'New play', back: { label: 'Back to your plays', onClick: () => { keep(); home(); } } }), [
        el('div', { className: 'dz-top' }, [name, kind]),
        fieldBox,
        hint,
        placeBox,
        seatBox,
        legal,
        el('div', { className: 'dz-actions' }, [testBtn, giveBtn]),
        el('p', { className: 'ui-note', text: n ? `In ${n} playbook${n === 1 ? '' : 's'}.` : 'In no playbook yet.' }),
        ...leagueLinks(s),
        result,
        panel,
        el('div', { className: 'dz-actions dz-foot' }, [el('button', { className: 'ghost dz-delete', text: 'Delete this play', onClick: () => { persist(deleteDesign(o.state(), d.id)); home(); } })]),
      ], 'dz'));
    }
    /** Each version of this play the league has run (a play given again after an edit is a new one): its page. */
    function leagueLinks(s: FranchiseState): HTMLElement[] {
      const lore = leagueOf(s)?.adapt?.lore ?? {};
      const ids = Object.keys(lore).filter((id) => id === d.id || id.startsWith(`${d.id}-`)).sort((a, b) => lore[a]!.born - lore[b]!.born || (a < b ? -1 : 1));
      const links = ids.flatMap((id, i) => {
        const go = o.openPlay?.(id, returnTo(() => edit(d)));
        return go ? [playName(ids.length > 1 ? `${lore[id]!.program.name} (version ${i + 1})` : lore[id]!.program.name, go)] : [];
      });
      return links.length ? [el('p', { className: 'ui-note dz-league' }, [document.createTextNode('In the league: '), ...links.flatMap((b, i) => (i ? [document.createTextNode(' · '), b] : [b]))])] : [];
    }
    draw();
    window.scrollTo(0, 0);
  }

  if (o.startNew) create(o.startNew);
  else home();
}

/** Open one saved design straight in the editor (for links from elsewhere). */
export function designExists(state: FranchiseState, id: string): boolean { return !!designOf(state, id); }
