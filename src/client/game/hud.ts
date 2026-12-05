/**
 * The game screen's DOM: a phone-shaped viewport (letterboxed on a PC) holding the 3D canvas, a 2D overlay canvas (the
 * dial) and the HUD: score bug, down and distance, ball on, the result banner, and the bottom controls of the moment
 * (play picker, Hike, route chips, Skip, the final). Text goes in as text; no inline styles (classes only).
 */
import type { PlayDef } from '../../../engine/src';
import type { HelpSection } from '../../game';
import type { FlickPadConfig, PadArm, PadArmSpec } from '../../game/flick_pad';
import type { EdgeMarker, RadarView } from '../../game/pointers';
import type { SvgNode } from '../teams/svg';
import { isHex } from '../../teams/spec';
import { h, mount } from '../teams/svg';
import { el } from '../ui';

export interface Side {
  abbr: string;
  score: number;
  logo: SvgNode;
  /** The team's primary colour (hex): the bar under its side of the score bug. */
  color?: string;
  /** You (team 0) or the AI. */
  you: boolean;
  /** Has the ball. */
  ball: boolean;
}

export interface PickerCard {
  play: PlayDef;
  diagram: SvgNode;
}

/** A drawing in the Controls sheet (or nothing). */
const figureOf = (svg: SvgNode | null): Node => {
  const f = el('figure', { className: 'help-figure' });
  if (svg) f.appendChild(mount(svg));
  return f;
};

const add = (parent: Node, ...children: (Node | null)[]): void => {
  for (const c of children) if (c) parent.appendChild(c);
};

export class Hud {
  readonly root: HTMLElement;
  readonly phone: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly overlay: HTMLCanvasElement;
  readonly pad: HTMLElement;
  private readonly bug: HTMLElement;
  private readonly situation: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly bannerHead: HTMLElement;
  private readonly bannerDetail: HTMLElement;
  private readonly hint: HTMLElement;
  readonly bottom: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private onMute: () => void = () => {};
  private onHelp: () => void = () => {};
  private readonly helpBtn: HTMLButtonElement;
  private help: HTMLElement | null = null;
  private onSettings: () => void = () => {};
  private readonly camBtn: HTMLButtonElement;
  private onCamera: () => void = () => {};
  private sheet: HTMLElement | null = null;
  private bannerTimer = 0;
  private radarEl: HTMLElement | null = null;
  private onRadarTap: ((p: { x: number; y: number }) => void) | null = null;
  private readonly popEl: HTMLElement;
  private popTimer = 0;
  private readonly noteEl: HTMLElement;
  private noteTimer = 0;
  private helpCallout: HTMLElement | null = null;
  private thumbsEl: HTMLElement | null = null;
  private ghostEl: { root: SVGSVGElement; at: SVGGElement; line: SVGLineElement; dot: SVGCircleElement } | null = null;

  constructor(onQuit: () => void) {
    this.canvas = el('canvas', { className: 'game-3d' });
    this.overlay = el('canvas', { className: 'game-overlay' });
    this.bug = el('div', { className: 'scorebug' });
    this.situation = el('div', { className: 'situation' });
    const quit = el('button', { className: 'hud-quit', text: '‹', onClick: onQuit });
    quit.setAttribute('aria-label', 'Leave the game');
    this.muteBtn = el('button', { className: 'hud-mute', text: '♪', onClick: () => this.onMute() });
    this.muteBtn.setAttribute('aria-label', 'Sound');
    this.helpBtn = el('button', { className: 'hud-help-btn', text: '?', onClick: () => this.onHelp() });
    this.helpBtn.setAttribute('aria-label', 'Controls');
    // U+FE0E keeps the gear a text glyph (not an emoji) so it takes the HUD's colour.
    const gear = el('button', { className: 'hud-gear', text: '\u2699\uFE0E', onClick: () => this.onSettings() });
    gear.setAttribute('aria-label', 'Difficulty');
    // The camera choice (Tight, Wide, Auto): a tap goes to the next.
    this.camBtn = el('button', { className: 'hud-cam', text: 'Auto', onClick: () => this.onCamera() });
    // Left: leave, and under it the Controls sheet; right: sound, and under it difficulty. The score bug stays centred between them.
    const top = el('div', { className: 'hud-top' }, [el('div', { className: 'hud-side' }, [quit, this.helpBtn]), el('div', { className: 'hud-bug' }, [this.bug, this.situation]), el('div', { className: 'hud-side' }, [this.muteBtn, gear, this.camBtn])]);
    this.bannerHead = el('div', { className: 'banner-head' });
    this.bannerDetail = el('div', { className: 'banner-detail' });
    this.banner = el('div', { className: 'hud-banner' }, [this.bannerHead, this.bannerDetail]);
    this.hint = el('div', { className: 'hud-hint' });
    this.popEl = el('div', { className: 'hud-pop' });
    this.popEl.setAttribute('aria-live', 'polite');
    this.noteEl = el('div', { className: 'hud-note' });
    this.noteEl.setAttribute('aria-live', 'polite');
    this.bottom = el('div', { className: 'hud-bottom' });
    this.pad = el('div', { className: 'hud' }, [top, this.banner, this.hint, this.popEl, this.noteEl, this.bottom]);
    this.phone = el('div', { className: 'game-phone' }, [this.canvas, this.overlay, this.pad]);
    this.root = el('div', { className: 'game' }, [this.phone]);
  }

  /** The score bug: both teams (logo, abbreviation, score; a dot on the team with the ball). */
  score(sides: [Side, Side]): void {
    this.bug.replaceChildren(
      ...sides.map((s) => {
        const logo = el('span', { className: 'bug-logo' });
        logo.appendChild(mount(s.logo));
        // the team's colour as a bar along the bottom (an SVG fill: the CSP allows no inline colours)
        const bar = mount(h('svg', { class: 'bug-color', viewBox: '0 0 10 1', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, [h('rect', { width: 10, height: 1, fill: isHex(s.color) ? s.color : '#5a6573' })]));
        const team = el('span', { className: `bug-team${s.ball ? ' has-ball' : ''}${s.you ? ' you' : ''}` }, [logo, el('span', { className: 'bug-abbr', text: s.abbr }), el('span', { className: 'bug-score', text: String(s.score) })]);
        team.appendChild(bar);
        return team;
      }),
    );
  }

  /** The sound button: shows muted or not; `onToggle` flips it. */
  setMute(muted: boolean, onToggle?: () => void): void {
    if (onToggle) this.onMute = onToggle;
    this.muteBtn.className = muted ? 'hud-mute muted' : 'hud-mute';
    this.muteBtn.setAttribute('aria-pressed', String(!muted));
    this.muteBtn.title = muted ? 'Sound off' : 'Sound on';
  }

  /** What the "?" button does (open the Controls sheet). */
  onHelpPress(fn: () => void): void {
    this.onHelp = fn;
  }

  get helpOpen(): boolean {
    return this.help !== null;
  }

  /** The Controls sheet over the game (outside the touch pad, so taps on it never reach the field). */
  showHelp(sections: HelpSection[], note: string, onClose: () => void, figure: (id: NonNullable<HelpSection['figure']>) => SvgNode | null = () => null): void {
    this.hideHelp();
    const close = el('button', { className: 'help-close', text: 'Done', onClick: onClose });
    const body = el('div', { className: 'help-body' }, [
      ...sections.map((s) =>
        el('section', { className: 'help-section' }, [
          el('h3', { text: s.title }),
          ...(s.figure ? [figureOf(figure(s.figure))] : []),
          el('dl', {}, s.rows.flatMap((r) => [el('dt', { text: r.action }), el('dd', { text: r.how })])),
        ]),
      ),
      ...(note ? [el('p', { className: 'help-note', text: note })] : []),
    ]);
    const sheet = el('div', { className: 'help-sheet' }, [el('div', { className: 'help-head' }, [el('h2', { text: 'Controls' }), close]), body]);
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Controls');
    const scrim = el('div', { className: 'help-scrim' }, [sheet]);
    scrim.addEventListener('pointerdown', (e) => {
      if (e.target === scrim) onClose();
    });
    this.help = scrim;
    this.phone.appendChild(scrim);
    close.focus();
  }

  hideHelp(): void {
    this.help?.remove();
    this.help = null;
  }

  /** The camera button: shows the current choice; `onPress` moves to the next. */
  setCamera(label: string, onPress?: () => void): void {
    if (onPress) this.onCamera = onPress;
    this.camBtn.textContent = label;
    this.camBtn.setAttribute('aria-label', `Camera: ${label}`);
    this.camBtn.title = `Camera: ${label} (C)`;
  }

  /** What the gear button does (open the difficulty sheet). */
  onSettingsPress(fn: () => void): void {
    this.onSettings = fn;
  }

  get sheetOpen(): boolean {
    return this.sheet !== null;
  }

  /** A sheet over the game (outside the touch pad, so taps on it never reach the field): a title, Done, the body. */
  showSheet(title: string, body: Node[], onClose: () => void): void {
    this.hideSheet();
    const done = el('button', { className: 'sheet-done', text: 'Done', onClick: onClose });
    const panel = el('div', { className: 'sheet' }, [el('div', { className: 'sheet-head' }, [el('h2', { text: title }), done]), el('div', { className: 'sheet-body' }, body)]);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', title);
    const scrim = el('div', { className: 'sheet-scrim' }, [panel]);
    scrim.addEventListener('pointerdown', (e) => {
      if (e.target === scrim) onClose();
    });
    this.sheet = scrim;
    this.phone.appendChild(scrim);
    done.focus();
  }

  hideSheet(): void {
    this.sheet?.remove();
    this.sheet = null;
  }

  setSituation(text: string): void {
    this.situation.textContent = text;
  }

  /** The result, big, for `ms` (0 = until replaced). Tone: good, bad or plain. */
  showBanner(head: string, detail: string, tone: 'good' | 'bad' | 'plain', ms: number): void {
    this.bannerHead.textContent = head;
    this.bannerDetail.textContent = detail;
    this.banner.className = `hud-banner show ${tone}`;
    window.clearTimeout(this.bannerTimer);
    if (ms > 0) this.bannerTimer = window.setTimeout(() => this.hideBanner(), ms);
  }

  hideBanner(): void {
    this.banner.className = 'hud-banner';
  }

  /** A word that pops over the play for `ms` (a carrier move that met its man: "TRUCK!", "Stuffed"). */
  pop(text: string, tone: 'good' | 'bad', ms: number): void {
    this.popEl.textContent = text;
    // Restart the animation: drop the class, force a layout, put it back.
    this.popEl.className = 'hud-pop';
    void this.popEl.offsetWidth;
    this.popEl.className = `hud-pop show ${tone}`;
    window.clearTimeout(this.popTimer);
    this.popTimer = window.setTimeout(() => { this.popEl.className = 'hud-pop'; }, ms);
  }

  /** The coaching note (src/game/coach.ts): one quiet line after a snap, for `ms`. */
  note(text: string, tone: 'good' | 'bad' | 'plain', ms: number): void {
    this.noteEl.textContent = text;
    this.noteEl.className = text ? `hud-note show ${tone}` : 'hud-note';
    window.clearTimeout(this.noteTimer);
    if (text && ms > 0) this.noteTimer = window.setTimeout(() => { this.noteEl.className = 'hud-note'; }, ms);
  }

  /** Pulse the (?) button with a one-line callout beside it (the tutorial's start), until `clearHelpHighlight`. */
  highlightHelp(text: string): void {
    this.clearHelpHighlight();
    this.helpBtn.classList.add('pulse');
    this.helpCallout = el('div', { className: 'help-callout', text });
    this.helpCallout.setAttribute('role', 'note');
    this.pad.appendChild(this.helpCallout);
  }

  clearHelpHighlight(): void {
    this.helpBtn.classList.remove('pulse');
    this.helpCallout?.remove();
    this.helpCallout = null;
  }

  get helpHighlighted(): boolean {
    return this.helpCallout !== null;
  }

  /**
   * The two-thumbs card (the run lesson, before its first snap): a title, the drawing, the line and a Go button, over
   * the field while nothing is live (outside the touch pad, so a tap on it never reaches the field). A tap anywhere on
   * it, or `hideThumbs`, takes it away; `onGo` then snaps the play.
   */
  showThumbs(w: { title: string; line: string; more: string; go: string }, svg: SvgNode, onGo: () => void): void {
    this.hideThumbs();
    const go = el('button', { className: 'thumbs-go', text: w.go });
    const card = el('div', { className: 'thumbs-card' }, [el('h2', { className: 'thumbs-title', text: w.title }), mount(svg), el('p', { className: 'thumbs-line', text: w.line }), el('p', { className: 'thumbs-more', text: w.more }), go]);
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', w.title);
    const scrim = el('div', { className: 'thumbs-scrim' }, [card]);
    scrim.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    scrim.addEventListener('click', () => {
      this.hideThumbs();
      onGo();
    });
    this.thumbsEl = scrim;
    this.phone.appendChild(scrim);
    go.focus();
  }

  hideThumbs(): void {
    this.thumbsEl?.remove();
    this.thumbsEl = null;
  }

  get thumbsOpen(): boolean {
    return this.thumbsEl !== null;
  }

  /**
   * The ghost finger: the throw gesture played over the field (CSS animation on classes), from `from` (the QB, screen
   * px) pulling back away from `to` (the glowing dot) and letting go toward it. Call each frame with the two points;
   * null hides it. `insetPx`: the aim line stops this short of the dot. How far the finger pulls and the timing are the
   * animation's, in game.css.
   */
  ghost(from: { x: number; y: number } | null, to: { x: number; y: number } | null, insetPx: number): void {
    if (!from || !to) {
      this.ghostEl?.root.remove();
      this.ghostEl = null;
      return;
    }
    if (!this.ghostEl) {
      // The finger moves in its own frame: down the pull (local +y), then lets go (game.css). The band is a unit line
      // the CSS stretches down the pull with the finger.
      const root = mount(h('svg', { class: 'ghost-finger', 'aria-hidden': 'true' }, [
        h('g', { class: 'ghost-at' }, [
          h('line', { class: 'ghost-aim', x1: 0, y1: 0, x2: 0, y2: -100, pathLength: 1 }),
          h('circle', { class: 'ghost-target', cx: 0, cy: -100, r: 16 }),
          h('line', { class: 'ghost-band', x1: 0, y1: 0, x2: 0, y2: 1 }),
          h('g', { class: 'ghost-track' }, [h('g', { class: 'ghost-hand' }, [h('circle', { class: 'ghost-tip', cx: 0, cy: 0, r: 15 }), h('circle', { class: 'ghost-ring', cx: 0, cy: 0, r: 24 })])]),
        ]),
      ])) as SVGSVGElement;
      this.phone.insertBefore(root, this.pad);
      this.ghostEl = { root, at: root.querySelector('.ghost-at') as SVGGElement, line: root.querySelector('.ghost-aim') as SVGLineElement, dot: root.querySelector('.ghost-target') as SVGCircleElement };
    }
    const dx = to.x - from.x, dy = to.y - from.y;
    const dist = Math.max(0, Math.hypot(dx, dy) - insetPx);
    // Local −y points at the dot.
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    this.ghostEl.at.setAttribute('transform', `translate(${from.x.toFixed(1)} ${from.y.toFixed(1)}) rotate(${deg.toFixed(1)})`);
    this.ghostEl.line.setAttribute('y2', (-dist).toFixed(1));
    this.ghostEl.dot.setAttribute('cy', (-(dist + insetPx)).toFixed(1));
  }

  /** The lowest edge (page px) of what covers the top of the field: the top row of buttons and, while it shows, the hint. */
  coveredTop(): number {
    const top = this.pad.firstElementChild?.getBoundingClientRect().bottom ?? 0;
    return this.hint.classList.contains('show') ? Math.max(top, this.hint.getBoundingClientRect().bottom) : top;
  }

  /** `lesson`: the tutorial's boxed instruction style. */
  setHint(text: string, lesson = false): void {
    this.hint.textContent = text;
    this.hint.className = text ? `hud-hint show${lesson ? ' lesson' : ''}` : 'hud-hint';
  }

  /** Replace the bottom controls. */
  controls(...nodes: (Node | null)[]): void {
    this.bottom.replaceChildren();
    add(this.bottom, ...nodes);
  }

  /** The play picker: Run and Pass tabs, five cards each with the play drawn from the real formation. */
  picker(head: string, cards: PickerCard[], tab: 'run' | 'pass', onTab: (t: 'run' | 'pass') => void, onPick: (id: string) => void, onWatch?: () => void): HTMLElement {
    const tabBtn = (t: 'run' | 'pass', label: string) => {
      const b = el('button', { className: `tab tab-${t}${t === tab ? ' on' : ''}`, text: label, onClick: () => onTab(t) });
      b.setAttribute('aria-pressed', String(t === tab));
      return b;
    };
    const grid = el(
      'div',
      { className: 'picker-grid' },
      cards
        .filter((c) => c.play.type === tab)
        .map((c, i) => {
          const b = el('button', { className: 'play-card', onClick: () => onPick(c.play.id) }, [mount(c.diagram), el('span', { className: 'play-name', text: c.play.label }), el('span', { className: 'play-key', text: String(i + 1) })]);
          b.dataset['play'] = c.play.id;
          return b;
        }),
    );
    const watch = onWatch ? [el('button', { className: 'ghost small sim watch', text: 'Watch ▸', onClick: onWatch })] : [];
    return el('div', { className: 'picker' }, [el('div', { className: 'picker-head' }, [el('span', { className: 'picker-title', text: head }), ...watch, el('div', { className: 'tabs' }, [tabBtn('pass', 'Pass'), tabBtn('run', 'Run')])]), grid]);
  }

  /** Your defensive call when they have the ball: the calls as cards with the coverage drawn, and Sim drive. */
  defensePicker(head: string, cards: { id: string; label: string; blurb: string; diagram: SvgNode }[], onPick: (id: string) => void, onSim: () => void, onWatch?: () => void, simLabel = 'Sim drive ▸▸'): HTMLElement {
    const grid = el(
      'div',
      { className: 'picker-grid def-grid' },
      cards.map((c, i) => {
        const b = el('button', { className: 'play-card def-card', onClick: () => onPick(c.id) }, [mount(c.diagram), el('span', { className: 'play-name', text: c.label }), el('span', { className: 'play-blurb', text: c.blurb }), el('span', { className: 'play-key', text: String(i + 1) })]);
        b.dataset['call'] = c.id;
        return b;
      }),
    );
    const sim = el('button', { className: 'ghost small sim', text: simLabel, onClick: onSim });
    const watch = onWatch ? [el('button', { className: 'ghost small sim watch', text: 'Watch ▸', onClick: onWatch })] : [];
    return el('div', { className: 'picker def-picker' }, [el('div', { className: 'picker-head' }, [el('span', { className: 'picker-title', text: head }), ...watch, sim]), grid]);
  }

  /** Route chips for the receiver picked pre-snap. */
  routeChips(label: string, routes: { id: string; label: string }[], chosen: string | null, onPick: (id: string) => void, onDone: () => void): HTMLElement {
    return el('div', { className: 'route-chips' }, [
      el('div', { className: 'chips-head' }, [el('span', { text: label }), el('button', { className: 'chip done', text: 'Done', onClick: onDone })]),
      el(
        'div',
        { className: 'chips' },
        routes.map((r, i) => el('button', { className: `chip${r.id === chosen ? ' on' : ''}`, text: `${i < 9 ? `${i + 1} ` : ''}${r.label}`, onClick: () => onPick(r.id) })),
      ),
    ]);
  }

  /** Draw the dial (bottom centre) on the overlay, with its knob pushed by `knob` px; `null` hides it. */
  /** The steering stick (bottom right). `active`: it steers now; otherwise drawn dimmed. */
  drawDial(centre: { x: number; y: number } | null, knob: { x: number; y: number } | null, radiusPx: number, dpr: number, active = true): void {
    const c = this.overlay;
    const w = Math.round(c.clientWidth * dpr);
    const h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const x = c.getContext('2d');
    if (!x) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, c.clientWidth, c.clientHeight);
    if (!centre) return;
    x.save();
    x.globalAlpha = active ? 1 : 0.4;
    x.lineWidth = 2;
    x.strokeStyle = 'rgba(255,255,255,0.55)';
    x.fillStyle = 'rgba(10,14,20,0.35)';
    x.beginPath();
    x.arc(centre.x, centre.y, radiusPx + 14, 0, Math.PI * 2);
    x.fill();
    x.stroke();
    const k = knob ?? { x: 0, y: 0 };
    x.fillStyle = knob ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.6)';
    x.beginPath();
    x.arc(centre.x + k.x, centre.y + k.y, 18, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = 'rgba(255,255,255,0.85)';
    x.font = '600 9px Inter, system-ui, sans-serif';
    x.textAlign = 'center';
    x.fillText('STEER', centre.x, centre.y - radiusPx - 20);
    x.restore();
  }

  /**
   * The flick pad (bottom left; src/game/flick_pad.ts): a d-pad of the flicks the other thumb makes anywhere off the
   * stick. Short arms white inside the inner ring, long ones gold past it with two chevrons; the arm of the move that
   * just fired (`lit`) glows. Dimmed while it can't be used (`active` false).
   */
  drawPad(centre: { x: number; y: number }, arms: readonly PadArmSpec[], c: FlickPadConfig, active: boolean, lit: PadArm | null): void {
    const x = this.overlay.getContext('2d');
    if (!x) return;
    const C = c.colors;
    x.save();
    x.translate(centre.x, centre.y);
    x.globalAlpha = active ? 1 : c.dimAlpha;
    x.fillStyle = C.fill;
    x.strokeStyle = C.ring;
    x.lineWidth = 1.5;
    x.beginPath();
    x.arc(0, 0, c.outerR, 0, Math.PI * 2);
    x.fill();
    x.stroke();
    x.setLineDash([3, 4]);
    x.beginPath();
    x.arc(0, 0, c.innerR, 0, Math.PI * 2);
    x.stroke();
    x.setLineDash([]);
    const head = (tx: number, ty: number, ang: number, size: number) => {
      x.beginPath();
      x.moveTo(tx - size * Math.cos(ang - 0.55), ty - size * Math.sin(ang - 0.55));
      x.lineTo(tx, ty);
      x.lineTo(tx - size * Math.cos(ang + 0.55), ty - size * Math.sin(ang + 0.55));
      x.stroke();
    };
    x.lineCap = 'round';
    x.lineJoin = 'round';
    x.textBaseline = 'middle';
    for (const a of arms) {
      const on = lit === a.arm;
      const colour = on ? C.lit : a.long ? C.long : C.short;
      x.strokeStyle = colour;
      x.fillStyle = colour;
      x.lineWidth = on ? 4 : a.long ? 3 : 2.5;
      if (a.arm === 'hold') {
        // The middle: press and hold anywhere off the stick.
        x.beginPath();
        x.arc(0, 0, on ? 7 : 5, 0, Math.PI * 2);
        x.fill();
      } else if (a.arm === 'circle') {
        const [cx, cy] = a.from, R = 9, end = -Math.PI * 0.85;
        x.beginPath();
        x.arc(cx, cy, R, -Math.PI / 2, end + Math.PI * 2);
        x.stroke();
        const ex = cx + R * Math.cos(end), ey = cy + R * Math.sin(end);
        head(ex, ey, end + Math.PI / 2, 5);
      } else {
        const [x1, y1] = a.from, [x2, y2] = a.to, ang = Math.atan2(y2 - y1, x2 - x1);
        x.beginPath();
        x.moveTo(x1, y1);
        x.lineTo(x2, y2);
        x.stroke();
        head(x2, y2, ang, 7);
        // A long flick: a second chevron behind the first.
        if (a.long) head(x2 - 7 * Math.cos(ang), y2 - 7 * Math.sin(ang), ang, 7);
      }
      x.fillStyle = on ? C.lit : C.text;
      x.font = `${on ? 800 : 700} 9px Inter, system-ui, sans-serif`;
      x.textAlign = a.anchor === 'middle' ? 'center' : a.anchor === 'start' ? 'left' : 'right';
      x.fillText(a.label, a.labelAt[0], a.labelAt[1]);
    }
    x.restore();
  }

  /** Edge pointers: an arrow at the screen's edge for each receiver off the screen, gold while his catch dot is lit. */
  drawPointers(markers: readonly EdgeMarker[], colors: { plain: string; lit: string; back: string }): void {
    if (markers.length === 0) return;
    const x = this.overlay.getContext('2d');
    if (!x) return;
    for (const m of markers) {
      x.save();
      x.translate(m.x, m.y);
      x.rotate(m.angle);
      x.fillStyle = colors.back;
      x.beginPath();
      x.arc(-3, 0, 12, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = m.lit ? colors.lit : colors.plain;
      x.beginPath();
      x.moveTo(7, 0);
      x.lineTo(-7, -7);
      x.lineTo(-3, 0);
      x.lineTo(-7, 7);
      x.closePath();
      x.fill();
      x.restore();
    }
  }

  /** The all-22 radar in its corner (null hides it): SVG built as data; `onTap` gets a tap in the radar's own px. */
  radar(v: RadarView | null, onTap?: (p: { x: number; y: number }) => void): void {
    if (!v) {
      this.radarEl?.remove();
      this.radarEl = null;
      return;
    }
    if (!this.radarEl) {
      this.radarEl = el('div', { className: 'radar' });
      this.radarEl.setAttribute('aria-label', 'All-22 radar: tap a receiver to throw to him');
      this.radarEl.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        const svg = this.radarEl?.querySelector('svg');
        if (!svg) return;
        const r = svg.getBoundingClientRect();
        const vb = svg.viewBox.baseVal;
        this.onRadarTap?.({ x: ((e.clientX - r.left) / r.width) * vb.width, y: ((e.clientY - r.top) / r.height) * vb.height });
      });
      this.phone.appendChild(this.radarEl);
    }
    if (onTap) this.onRadarTap = onTap;
    const kids = [
      h('rect', { class: 'radar-field', x: 0, y: 0, width: v.w, height: v.h, rx: 3 }),
      h('line', { class: 'radar-los', x1: 0, y1: v.losPx, x2: v.w, y2: v.losPx }),
      ...v.spots.map((p) => h('circle', { class: 'radar-spot', cx: p.x, cy: p.y, r: 4.6 })),
      ...v.dots.map((d) => h('circle', { class: `radar-dot ${d.side}${d.receiver ? ' receiver' : ''}${d.lit ? ' lit' : ''}${d.ball ? ' ball' : ''}`, cx: d.x, cy: d.y, r: d.ball ? 3.8 : 3.2 })),
    ];
    this.radarEl.replaceChildren(mount(h('svg', { class: 'radar-svg', viewBox: `0 0 ${v.w} ${v.h}`, width: v.w, height: v.h }, kids)));
  }

  /** The pull of a slingshot throw: a faint line from where the thumb landed to where it is. */
  drawPull(from: { x: number; y: number } | null, to: { x: number; y: number } | null): void {
    if (!from || !to) return;
    const x = this.overlay.getContext('2d');
    if (!x) return;
    x.strokeStyle = 'rgba(255,255,255,0.35)';
    x.lineWidth = 2;
    x.setLineDash([4, 6]);
    x.beginPath();
    x.moveTo(from.x, from.y);
    x.lineTo(to.x, to.y);
    x.stroke();
    x.setLineDash([]);
    x.fillStyle = 'rgba(255,255,255,0.5)';
    x.beginPath();
    x.arc(from.x, from.y, 5, 0, Math.PI * 2);
    x.fill();
  }
}
