/**
 * The game screen's DOM: a phone-shaped viewport (letterboxed on a PC) holding the 3D canvas, a 2D overlay canvas (the
 * dial) and the HUD: score bug, down and distance, ball on, the result banner, and the bottom controls of the moment
 * (play picker, Hike, route chips, Skip, the final). Text goes in as text; no inline styles (classes only).
 */
import { placeCue } from '../../game/glance';
import type { PlayDef } from '../../../engine/src';
import type { HelpSection } from '../../game';
import { DEFAULT_FLICK_PAD, DEFAULT_STICK_LOOK, stickCue, type FlickPadConfig, type GlassTint, type PadArm, type PadArmSpec, type StickLookConfig } from '../../game/flick_pad';
import type { EdgeMarker, RadarView } from '../../game/pointers';
import { actOnSecondFinger } from './second_finger';
import { CAMERA_HANDS } from '../../game/camera_hands';
import { CUSTOM_VIEWS } from '../../game/custom_views';
import { DEFAULT_HUD_FADE, partAlpha, popPlan, type HudFadeConfig } from '../../game/hud_fade';
import { bugDrops, DEFAULT_SCORE_BUG, placeBug, settleBug, timeoutPips, timeoutWords, type BugClock, type BugDrop, type ScoreBugConfig, type Span } from '../../game/score_bug';
import { DEFAULT_SLING_RING, type RingGeometry, type RingPull, type SlingRingConfig } from '../../game/sling_ring';
import type { SvgNode } from '../teams/svg';
import { isHex } from '../../teams/spec';
import { h, mount } from '../teams/svg';
import { el } from '../ui';
import type { LineChoice as ChipChoice } from '../../game/line_choices';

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
  /** A line under the name (your staff's book: where the play came from). */
  note?: string;
  /** What their defense makes of it, when it changes how they react (src/league/adapt/know.ts): a word on the drawing. */
  known?: { word: string; good: boolean };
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

/** One frame of the ghost thumb (`Hud.ghost`), screen px. */
export interface GhostView {
  /** The demo throws (the field held) rather than the live ghost. */
  demo: boolean;
  /** Where the thumb goes down, and whether its ring shows. */
  start: { x: number; y: number };
  ring: boolean;
  ringPx: number;
  thumb: { x: number; y: number };
  /** The thumb is on the glass (pulling); lifted, it fades. */
  down: boolean;
  /** The aim line from the QB to the dot, while pulling. */
  aimFrom: { x: number; y: number } | null;
  aimTo: { x: number; y: number } | null;
  ball: { x: number; y: number } | null;
  /** The dot flashes as the ball gets there. */
  flash: { x: number; y: number } | null;
  skip: string | null;
  skipAt: { x: number; y: number };
}

export class Hud {
  readonly root: HTMLElement;
  readonly phone: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly overlay: HTMLCanvasElement;
  readonly pad: HTMLElement;
  /** The score bug (src/game/score_bug.ts): one row, home | situation | clock | away. */
  private readonly bug: HTMLElement;
  private readonly teams: [HTMLElement, HTMLElement];
  /** Each side's timeout pips (kept across `score`, filled by `setSituation`). */
  private readonly pips: [HTMLElement, HTMLElement];
  private readonly situation: HTMLElement;
  private readonly clockEl: HTMLElement;
  private readonly bugCfg: ScoreBugConfig = DEFAULT_SCORE_BUG;
  private bugQueued = false;
  /** The pad was drawn since the last frame began (`drawDial` starts each frame). */
  private padDrawn = false;
  /** The stick and the pad as last drawn (overlay px): the bottom bug keeps clear of them held sideways. */
  private discs: { dial: { x: number; y: number; r: number } | null; pad: { x: number; y: number; r: number } | null } = { dial: null, pad: null };
  private readonly banner: HTMLElement;
  private readonly bannerHead: HTMLElement;
  private readonly bannerDetail: HTMLElement;
  private readonly hint: HTMLElement;
  readonly bottom: HTMLElement;
  private readonly leftSide: HTMLElement;
  private onHelp: () => void = () => {};
  private readonly helpBtn: HTMLButtonElement;
  private help: HTMLElement | null = null;
  private onPause: () => void = () => {};
  private readonly camBtn: HTMLButtonElement;
  private readonly viewsEl: HTMLElement;
  private readonly viewBtns: HTMLButtonElement[];
  private onView: (i: number, save: boolean) => void = () => {};
  private onCamera: () => void = () => {};
  private sheet: HTMLElement | null = null;
  private bannerTimer = 0;
  private radarEl: HTMLElement | null = null;
  private topEl!: HTMLElement;
  private topAt: { w: number; h: number; px: number } | null = null;
  private onRadarTap: ((p: { x: number; y: number }) => void) | null = null;
  private readonly popEl: HTMLElement;
  private popTimer = 0;
  private readonly noteEl: HTMLElement;
  private noteTimer = 0;
  private readonly mileEl: HTMLElement;
  private mileTimer = 0;
  private helpCallout: HTMLElement | null = null;
  /** The snap fade (src/game/hud_fade.ts): on while the ball is live. */
  private faded = false;
  private fadeCfg: HudFadeConfig = DEFAULT_HUD_FADE;
  private popAnim: Animation | null = null;
  private thumbsEl: HTMLElement | null = null;
  private cueEl: HTMLElement | null = null;
  private ghostEl: { root: SVGSVGElement; aim: SVGLineElement; target: SVGCircleElement; start: SVGCircleElement; band: SVGLineElement; ball: SVGCircleElement; hand: SVGGElement; skip: SVGTextElement } | null = null;

  /** `leave`: leaving the game (the pause menu's button). */
  constructor(readonly leave: () => void) {
    this.canvas = el('canvas', { className: 'game-3d' });
    this.overlay = el('canvas', { className: 'game-overlay' });
    this.teams = [el('div', { className: 'bug-team home' }), el('div', { className: 'bug-team away' })];
    this.pips = [el('span', { className: 'bug-tos' }), el('span', { className: 'bug-tos' })];
    this.situation = el('div', { className: 'situation' });
    this.clockEl = el('div', { className: 'bug-clock' });
    this.bug = el('div', { className: 'hud-bug' }, [this.teams[0], this.situation, this.clockEl, this.teams[1]]);
    // The buttons on the screen (src/game/hud_buttons.ts): ❚❚ top left, which opens the pause menu (everything else is
    // in it), and the camera toggle top right; Learn to play adds ? under ❚❚ (`showHelpButton`).
    this.helpBtn = el('button', { className: 'hud-help-btn', text: '?', onClick: () => this.onHelp() });
    this.helpBtn.setAttribute('aria-label', 'Controls');
    // The camera choice (Tight, Medium, Wide; then any saved Custom view): a tap goes to the next. `setCamera` names it.
    this.camBtn = el('button', { className: 'hud-cam', text: 'Medium', onClick: () => this.onCamera() });
    // The pause menu (src/game/pause_menu.ts): the actions, play-by-play with replays, box score, depth charts, Resume.
    const pause = el('button', { className: 'hud-pause', text: '\u275A\u275A', onClick: () => this.onPause() });
    pause.setAttribute('aria-label', 'Pause menu');
    pause.title = 'Pause (M)';
    // Both work with a thumb held on the run stick.
    actOnSecondFinger(this.camBtn, () => this.onCamera());
    actOnSecondFinger(pause, () => this.onPause());
    this.leftSide = el('div', { className: 'hud-side' }, [pause]);
    this.viewBtns = CUSTOM_VIEWS.labels.map((_, i) => this.viewButton(i));
    this.viewsEl = el('div', { className: 'hud-views' }, this.viewBtns);
    this.viewsEl.setAttribute('role', 'group');
    this.viewsEl.setAttribute('aria-label', 'Saved cameras');
    this.viewsEl.hidden = true;
    const top = el('div', { className: 'hud-top' }, [this.leftSide, el('div', { className: 'hud-side hud-right' }, [this.camBtn, this.viewsEl])]);
    this.topEl = top;
    this.bannerHead = el('div', { className: 'banner-head' });
    this.bannerDetail = el('div', { className: 'banner-detail' });
    this.banner = el('div', { className: 'hud-banner' }, [this.bannerHead, this.bannerDetail]);
    this.hint = el('div', { className: 'hud-hint' });
    this.popEl = el('div', { className: 'hud-pop' });
    this.popEl.setAttribute('aria-live', 'polite');
    this.noteEl = el('div', { className: 'hud-note' });
    this.noteEl.setAttribute('aria-live', 'polite');
    this.mileEl = el('div', { className: 'hud-mile' });
    this.mileEl.setAttribute('aria-live', 'polite');
    this.bottom = el('div', { className: 'hud-bottom' });
    this.pad = el('div', { className: 'hud' }, [top, this.bug, this.banner, this.hint, this.popEl, this.mileEl, this.noteEl, this.bottom]);
    this.phone = el('div', { className: 'game-phone' }, [this.canvas, this.overlay, this.pad]);
    this.root = el('div', { className: 'game' }, [this.phone]);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.layoutBug()).observe(this.phone);
  }

  /** Fit and place the score bug on the next frame (once however often it's asked). */
  private layoutBug(): void {
    if (this.bugQueued || typeof requestAnimationFrame === 'undefined') return;
    this.bugQueued = true;
    requestAnimationFrame(() => {
      this.bugQueued = false;
      settleBug(() => this.fitBug(), () => this.placeBugEl());
    });
  }

  /** The fewest drops (`ScoreBugConfig.dropOrder`) with which the row shows whole: never cuts down and distance, scores or clock. */
  private fitBug(): void {
    const b = this.bug;
    const set = (drops: readonly BugDrop[], over: boolean) => {
      for (const d of this.bugCfg.dropOrder) b.classList.toggle(`drop-${d}`, drops.includes(d));
      b.classList.toggle('over', over);
    };
    const r = bugDrops(this.bugCfg.dropOrder, (drops) => {
      set(drops, false);
      return b.scrollWidth <= b.clientWidth + 0.5;
    });
    set(r.drops, r.over);
  }

  /**
   * Held sideways (the bug at the bottom): keep it clear of the bottom controls, the pad, the stick and the safe area
   * (`placeBug`). Returns whether it moved or its widest changed (then it's fitted and placed again: `settleBug`).
   */
  private placeBugEl(): boolean {
    const b = this.bug;
    const before = `${b.style.getPropertyValue('left')}|${b.style.getPropertyValue('max-width')}`;
    const reset = () => {
      b.classList.remove('placed');
      b.style.removeProperty('left');
      b.style.removeProperty('max-width');
    };
    const phone = this.phone.getBoundingClientRect();
    const band = b.getBoundingClientRect();
    // Only the bug at the bottom (held sideways, a game): upright and the tutorial's or a rep's line sit at the top.
    if (band.height === 0 || band.top + band.height / 2 < phone.top + phone.height / 2) {
      reset();
      return before !== '|';
    }
    const across = (top: number, bottom: number) => bottom > band.top - phone.top && top < band.bottom - phone.top;
    const blocked: Span[] = [];
    this.bottom.querySelectorAll('button, .picker, .route-chips, .their-row, .final, .rep-end').forEach((e) => {
      const r = e.getBoundingClientRect();
      if (r.width > 0 && across(r.top - phone.top, r.bottom - phone.top)) blocked.push({ left: r.left - phone.left, right: r.right - phone.left });
    });
    for (const d of [this.discs.dial, this.discs.pad]) if (d && across(d.y - d.r, d.y + d.r)) blocked.push({ left: d.x - d.r, right: d.x + d.r });
    // The top row's inset says where the safe area ends (it sits at max(8px, the inset) from each side).
    const top = (this.pad.firstElementChild as HTMLElement | null)?.getBoundingClientRect();
    const inset = (px: number) => Math.max(0, px - this.bugCfg.clearPx);
    const edge = top ? { left: inset(top.left - phone.left), right: inset(phone.right - top.right) } : { left: 0, right: 0 };
    const share = phone.width * this.bugCfg.maxWidthShare;
    const p = placeBug(phone.width, Math.min(b.scrollWidth, share), edge, blocked, this.bugCfg);
    b.classList.add('placed');
    b.style.setProperty('left', `${Math.round(p.left)}px`);
    const max = `${Math.floor(Math.min(p.maxWidth, share))}px`;
    b.style.setProperty('max-width', max);
    return before !== `${b.style.getPropertyValue('left')}|${max}`;
  }

  /** The score bug's teams (logo, abbreviation, score; a dot on the team with the ball; its timeout pips under it). */
  score(sides: [Side, Side]): void {
    sides.forEach((s, i) => {
      // Decorative: the abbreviation names the team (and the logo goes when the row is too wide).
      const logo = el('span', { className: 'bug-logo' });
      logo.setAttribute('aria-hidden', 'true');
      logo.appendChild(mount(s.logo));
      // the team's colour as a bar along the bottom (an SVG fill: the CSP allows no inline colours)
      const bar = mount(h('svg', { class: 'bug-color', viewBox: '0 0 10 1', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, [h('rect', { width: 10, height: 1, fill: isHex(s.color) ? s.color : '#5a6573' })]));
      const team = this.teams[i as 0 | 1];
      team.className = `bug-team ${i === 0 ? 'home' : 'away'}${s.ball ? ' has-ball' : ''}${s.you ? ' you' : ''}`;
      team.replaceChildren(logo, el('span', { className: 'bug-abbr', text: s.abbr }), el('span', { className: 'bug-score', text: String(s.score) }), this.pips[i as 0 | 1], bar);
    });
    this.layoutBug();
  }

  /** What the "?" button does (open the Controls sheet). */
  onHelpPress(fn: () => void): void {
    this.onHelp = fn;
  }

  /** Put "?" on the screen (Learn to play only: `onScreen('help', …)`). */
  showHelpButton(): void {
    this.leftSide.appendChild(this.helpBtn);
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

  /**
   * Custom 1, 2 and 3 on the screen, beside the camera button (J, 2026-12-31: "easy to lock these as custom 1, 2 and 3
   * without pausing"): a tap goes to the view, a hold saves the camera into it. Pointer events, not clicks: they work
   * with a thumb held on the run stick, where a second finger's click never comes. A key press is a tap.
   */
  private viewButton(i: number): HTMLButtonElement {
    const b = el('button', { className: 'hud-view', text: String(i + 1) });
    b.type = 'button';
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = (): boolean => { const on = timer !== null; if (timer !== null) clearTimeout(timer); timer = null; return on; };
    b.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      stop();
      timer = setTimeout(() => { timer = null; this.onView(i, true); }, CAMERA_HANDS.saveHoldMs);
    });
    b.addEventListener('pointerup', () => { if (stop()) this.onView(i, false); });
    for (const ev of ['pointercancel', 'pointerleave'] as const) b.addEventListener(ev, () => { stop(); });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('click', (e) => { if (e.detail === 0) this.onView(i, false); });
    return b;
  }
  onViewPress(fn: (i: number, save: boolean) => void): void {
    this.onView = fn;
  }
  /** Which of the three hold a view, which is picked, and whether they show. */
  setViews(used: readonly boolean[], pick: number | null, show: boolean): void {
    this.viewsEl.hidden = !show;
    this.viewBtns.forEach((b, i) => {
      b.classList.toggle('used', !!used[i]);
      b.classList.toggle('on', pick === i);
      const name = CUSTOM_VIEWS.labels[i]!;
      b.setAttribute('aria-pressed', String(pick === i));
      b.setAttribute('aria-label', used[i] ? `${name}: tap to use it, hold to save over it` : `${name}, empty: hold to save this camera`);
    });
  }

  /** The camera button: shows the current choice; `onPress` moves to the next. */
  setCamera(label: string, onPress?: () => void): void {
    if (onPress) this.onCamera = onPress;
    this.camBtn.textContent = label;
    this.camBtn.setAttribute('aria-label', `Camera: ${label}`);
    this.camBtn.title = `Camera: ${label} (C)`;
  }

  /**
   * The top HUD's top edge now, px (game.css `--g-top`: 8, or deeper under a notch), read once per screen size; the
   * thumb controls' safe area moves down with it (`withHudTop`), so none can sit under ❚❚.
   */
  hudTop(): number {
    const w = innerWidth, h = innerHeight;
    if (!this.topEl.isConnected) return 0;
    if (!this.topAt || this.topAt.w !== w || this.topAt.h !== h) this.topAt = { w, h, px: this.topEl.offsetTop };
    return this.topAt.px;
  }

  /** What the pause button does (open the pause menu). */
  onPausePress(fn: () => void): void {
    this.onPause = fn;
  }

  get sheetOpen(): boolean {
    return this.sheet !== null;
  }

  /** A sheet over the game (outside the touch pad, so taps on it never reach the field): a title, Done, the body. */
  showSheet(title: string, body: Node[], onClose: () => void, doneText = 'Done'): void {
    this.hideSheet();
    const done = el('button', { className: 'sheet-done', text: doneText, onClick: onClose });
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

  /**
   * The score bug's middle: the situation (`text`; `spot`, the ball's spot after "Ball on", which upright is only for a
   * screen reader, and which goes first when the row is too wide) and the game's clock: a clocked game's `BugClock`
   * (period and time, the hurry-up's word, the timeouts as pips under each team), or words (the snap or drive count).
   */
  setSituation(text: string, clock: string | BugClock = '', spot = ''): void {
    const parts: Node[] = [];
    if (text) parts.push(document.createTextNode(text));
    if (spot) parts.push(el('span', { className: 'sit-where' }, [el('span', { className: 'sit-sep', text: text ? ' · ' : '' }), el('span', { className: 'sit-ball', text: 'Ball on ' }), el('span', { className: 'sit-spot', text: spot })]));
    // one inline run (a flex item of its own would lose the spaces at its edges)
    this.situation.replaceChildren(...(parts.length ? [el('span', { className: 'sit-text' }, parts)] : []));
    if (typeof clock === 'string') this.clockEl.textContent = clock;
    else {
      const hurry = clock.hurry ? [el('span', { className: 'bug-hurry', text: ` · ${clock.hurry}` }), el('span', { className: 'bug-hurry-mark', text: ` · ${this.bugCfg.hurryMark}` })] : [];
      hurry[1]?.setAttribute('aria-hidden', 'true');
      this.clockEl.replaceChildren(el('span', { className: 'bug-clock-text' }, [el('span', { className: 'bug-time', text: clock.time }), ...hurry]));
    }
    this.pips.forEach((p, i) => {
      if (typeof clock === 'string') {
        p.replaceChildren();
        p.removeAttribute('aria-label');
        return;
      }
      const left = clock.timeouts[i as 0 | 1];
      p.replaceChildren(...timeoutPips(left, clock.max).map((on) => el('span', { className: on ? 'pip on' : 'pip' })));
      p.setAttribute('role', 'img');
      p.setAttribute('aria-label', timeoutWords(left));
    });
    this.layoutBug();
  }

  /**
   * The snap fade (J, 2026-12-06: everything but the clock near transparent while the ball is live): `game.css`'s
   * `.game.snap-live` fades the DOM parts; the controls on the overlay read `partAlpha` as they're drawn.
   */
  snapFade(on: boolean, cfg: HudFadeConfig = DEFAULT_HUD_FADE): void {
    this.fadeCfg = cfg;
    this.faded = on && cfg.enabled;
    this.root.classList.toggle('snap-live', this.faded);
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

  /**
   * A word that pops over the play (a carrier move that met its man: "TRUCK!", "Stuffed"): in, held at full for
   * `holdMs`, then out (`popPlan`, src/game/hud_fade.ts; Web Animations, no scale or drift with reduced motion). Never
   * dimmed by the snap fade.
   */
  /** Take the popped word off at once (a result banner is coming up under it). */
  clearPop(): void {
    window.clearTimeout(this.popTimer);
    this.popAnim?.cancel();
    this.popAnim = null;
    this.popEl.className = 'hud-pop';
  }

  pop(text: string, tone: 'good' | 'bad', holdMs: number): void {
    this.popEl.textContent = text;
    this.popAnim?.cancel();
    this.popAnim = null;
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const plan = popPlan(holdMs, reduced, this.fadeCfg.pop);
    this.popEl.className = `hud-pop show ${tone}`;
    if (typeof this.popEl.animate === 'function') {
      this.popAnim = this.popEl.animate(
        plan.frames.map((f) => ({ offset: f.offset, opacity: f.opacity, transform: `translateY(${f.y}px) scale(${f.scale})` })),
        { duration: plan.totalMs, easing: 'ease-out', fill: 'forwards' },
      );
    }
    window.clearTimeout(this.popTimer);
    this.popTimer = window.setTimeout(() => {
      this.popEl.className = 'hud-pop';
      this.popAnim?.cancel();
      this.popAnim = null;
    }, plan.totalMs);
  }

  /** A milestone's caption (src/franchise/career/milestones.ts): one quiet gold-edged line after the whistle, for `ms`. */
  milestone(text: string, ms: number): void {
    this.mileEl.textContent = text;
    this.mileEl.className = text ? 'hud-mile show' : 'hud-mile';
    window.clearTimeout(this.mileTimer);
    if (text && ms > 0) this.mileTimer = window.setTimeout(() => { this.mileEl.className = 'hud-mile'; }, ms);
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

  /**
   * A lesson's words in play (src/game/glance.ts): a few words in a small box pointing at the spot `at` they are about
   * (screen px), clear of the lesson's line at the top and of `bottom`. Null hides them. Each frame: the spot moves.
   */
  cue(v: { text: string; at: { x: number; y: number }; gap: number; bottom: number } | null): void {
    if (!v) {
      this.cueEl?.remove();
      this.cueEl = null;
      return;
    }
    if (!this.cueEl) {
      this.cueEl = el('div', { className: 'play-cue' });
      this.cueEl.setAttribute('role', 'status');
      this.phone.appendChild(this.cueEl);
    }
    const c = this.cueEl;
    if (c.textContent !== v.text) c.textContent = v.text;
    const { w, h } = { w: this.phone.clientWidth, h: this.phone.clientHeight };
    const top = this.bug.getBoundingClientRect().bottom - this.phone.getBoundingClientRect().top + 6;
    const p = placeCue(v.at, { w: c.offsetWidth, h: c.offsetHeight }, { w, h, top, bottom: v.bottom }, v.gap);
    c.style.setProperty('transform', `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`);
    c.style.setProperty('--tail', `${Math.round(p.tail)}px`);
    c.classList.toggle('under', p.under);
  }

  hideThumbs(): void {
    this.thumbsEl?.remove();
    this.thumbsEl = null;
  }

  get thumbsOpen(): boolean {
    return this.thumbsEl !== null;
  }

  /**
   * The ghost thumb (src/game/throw_demo.ts): the throw gesture drawn over the field, each frame, in screen px. A ring
   * where the thumb goes down (`start`), the thumb (`thumb`, down or lifted), the pull's band from the ring to it, the
   * aim line from the QB to the dot, the ghost ball and the dot's flash. `demo`: the demo throws (the field held, the
   * skip line); otherwise the lighter live ghost. Null hides it.
   */
  ghost(v: GhostView | null): void {
    if (!v) {
      this.ghostEl?.root.remove();
      this.ghostEl = null;
      return;
    }
    if (!this.ghostEl) {
      const root = mount(h('svg', { class: 'ghost-finger', 'aria-hidden': 'true' }, [
        h('line', { class: 'ghost-aim', x1: 0, y1: 0, x2: 0, y2: 0 }),
        h('circle', { class: 'ghost-target', cx: 0, cy: 0, r: 18 }),
        h('circle', { class: 'ghost-start', cx: 0, cy: 0, r: 26 }),
        h('line', { class: 'ghost-band', x1: 0, y1: 0, x2: 0, y2: 0 }),
        h('circle', { class: 'ghost-ball', cx: 0, cy: 0, r: 6 }),
        h('g', { class: 'ghost-hand' }, [h('circle', { class: 'ghost-ring', cx: 0, cy: 0, r: 24 }), h('circle', { class: 'ghost-tip', cx: 0, cy: 0, r: 15 })]),
        h('text', { class: 'ghost-skip', x: 0, y: 0, 'text-anchor': 'middle' }, []),
      ])) as SVGSVGElement;
      this.phone.insertBefore(root, this.pad);
      const q = <T extends Element>(c: string) => root.querySelector(`.${c}`) as T;
      this.ghostEl = { root, aim: q('ghost-aim'), target: q('ghost-target'), start: q('ghost-start'), band: q('ghost-band'), ball: q('ghost-ball'), hand: q('ghost-hand'), skip: q('ghost-skip') };
    }
    const g = this.ghostEl;
    const f = (n: number) => n.toFixed(1);
    const line = (l: SVGLineElement, a: { x: number; y: number } | null, b: { x: number; y: number } | null) => {
      l.classList.toggle('off', !a || !b);
      if (a && b) { l.setAttribute('x1', f(a.x)); l.setAttribute('y1', f(a.y)); l.setAttribute('x2', f(b.x)); l.setAttribute('y2', f(b.y)); }
    };
    const dot = (c: SVGCircleElement, at: { x: number; y: number } | null) => {
      c.classList.toggle('off', !at);
      if (at) { c.setAttribute('cx', f(at.x)); c.setAttribute('cy', f(at.y)); }
    };
    g.root.classList.toggle('demo', v.demo);
    dot(g.start, v.ring ? v.start : null);
    g.start.setAttribute('r', f(v.ringPx));
    line(g.band, v.down ? v.start : null, v.down ? v.thumb : null);
    line(g.aim, v.aimFrom, v.aimTo);
    dot(g.ball, v.ball);
    dot(g.target, v.flash ? v.flash : null);
    g.hand.classList.toggle('lifted', !v.down);
    g.hand.setAttribute('transform', `translate(${f(v.thumb.x)} ${f(v.thumb.y)})`);
    g.skip.classList.toggle('off', !v.skip);
    if (v.skip) {
      if (g.skip.textContent !== v.skip) g.skip.textContent = v.skip;
      g.skip.setAttribute('x', f(v.skipAt.x));
      g.skip.setAttribute('y', f(v.skipAt.y));
    }
  }

  /**
   * The lowest edge (page px) of what covers the top of the field: the top row of buttons, the score bug when it sits
   * up there (upright), and, while it shows, the hint.
   */
  coveredTop(): number {
    const row = this.pad.firstElementChild?.getBoundingClientRect().bottom ?? 0;
    const bug = this.bug.getBoundingClientRect();
    const phone = this.phone.getBoundingClientRect();
    const top = bug.height > 0 && bug.top < phone.top + phone.height / 2 ? Math.max(row, bug.bottom) : row;
    return this.hint.classList.contains('show') ? Math.max(top, this.hint.getBoundingClientRect().bottom) : top;
  }

  /** How far up over the field a chips card (route or carrier) at the bottom reaches, px; 0 with none, or docked beside it. */
  cardCover(): number {
    const card = this.bottom.querySelector('.route-chips');
    if (!card) return 0;
    const c = card.getBoundingClientRect(), f = this.canvas.getBoundingClientRect();
    return c.left < f.right - 1 && c.top < f.bottom ? Math.max(0, f.bottom - c.top) : 0;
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
    this.layoutBug();
  }

  /**
   * `node` rising `risePx` into place and fading in over `ms` (a picker after the beat, src/game/flow.ts `callBeat`).
   * The Web Animations API, so no style attribute (CSP); none at 0 ms or with reduced motion asked for.
   */
  easeIn<T extends HTMLElement>(ms: number, risePx: number, node: T): T {
    if (ms <= 0 || typeof node.animate !== 'function' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return node;
    node.animate([{ opacity: 0, transform: `translateY(${risePx}px)` }, { opacity: 1, transform: 'translateY(0)' }], { duration: ms, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    return node;
  }

  /** The play picker: Run and Pass tabs, five cards each with the play drawn from the real formation. */
  picker(head: string, cards: PickerCard[], tab: 'run' | 'pass', onTab: (t: 'run' | 'pass') => void, onPick: (id: string) => void, suggest: HTMLElement | null = null, top: readonly HTMLElement[] = []): HTMLElement {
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
          const b = el('button', { className: 'play-card', onClick: () => onPick(c.play.id) }, [mount(c.diagram), ...(c.known ? [el('span', { className: `play-known${c.known.good ? ' good' : ''}`, text: c.known.word })] : []), el('span', { className: 'play-name', text: c.play.label }), ...(c.note ? [el('span', { className: 'play-note', text: c.note })] : []), el('span', { className: 'play-key', text: String(i + 1) })]);
          b.dataset['play'] = c.play.id;
          return b;
        }),
    );
    return el('div', { className: 'picker' }, [el('div', { className: 'picker-head' }, [el('span', { className: 'picker-title', text: head }), el('div', { className: 'tabs' }, [tabBtn('pass', 'Pass'), tabBtn('run', 'Run')])]), ...top, ...(suggest ? [suggest] : []), grid]);
  }

  /** Your defensive call when they have the ball: the calls as cards with the coverage drawn. */
  defensePicker(head: string, cards: { id: string; label: string; blurb: string; diagram: SvgNode }[], onPick: (id: string) => void, top: readonly HTMLElement[] = []): HTMLElement {
    const grid = el(
      'div',
      { className: 'picker-grid def-grid' },
      cards.map((c, i) => {
        const b = el('button', { className: 'play-card def-card', onClick: () => onPick(c.id) }, [mount(c.diagram), el('span', { className: 'play-name', text: c.label }), el('span', { className: 'play-blurb', text: c.blurb }), ...(i < 9 ? [el('span', { className: 'play-key', text: String(i + 1) })] : [])]);
        b.dataset['call'] = c.id;
        return b;
      }),
    );
    return el('div', { className: 'picker def-picker' }, [el('div', { className: 'picker-head' }, [el('span', { className: 'picker-title', text: head })]), ...top, grid]);
  }

  /** Route chips for the receiver picked pre-snap. */
  routeChips(label: string, routes: ChipChoice[], chosen: string | null, onPick: (id: string) => void, onDone: () => void, motion?: { label: string; choices: ChipChoice[]; chosen: string | null; onPick: (id: string | null) => void }, onBlocked: (reason: string) => void = () => {}, carrier?: { label: string; choices: ChipChoice[]; chosen: string | null; onPick: (id: string) => void }): HTMLElement {
    // A choice the league forbids stays on the screen, greyed, and says why (its title, and a tap shows it).
    const chip = (r: ChipChoice, on: boolean, key: string, pick: () => void): HTMLElement => {
      const b = el('button', { className: `chip${on ? ' on' : ''}${r.reason ? ' off' : ''}`, text: `${key}${r.label}`, onClick: () => (r.reason ? onBlocked(r.reason) : pick()) });
      if (r.reason) { b.setAttribute('aria-disabled', 'true'); b.title = r.reason; }
      return b;
    };
    const carrierRow = (): HTMLElement[] => carrier ? [group(carrier.label, 'carrier-chips', carrier.choices.map((c) => chip(c, c.id === carrier.chosen, '', () => carrier.onPick(c.id as string))))] : [];
    // A labelled row of chips under the routes: the label beside it in a landscape panel (it has no height to spare).
    const group = (text: string, cls: string, chips: HTMLElement[]): HTMLElement => el('div', { className: 'chips-group' }, [el('div', { className: 'chips-head chips-sub' }, [el('span', { text })]), el('div', { className: `chips ${cls}` }, chips)]);
    // Nothing to route (a run with a man's carry to pick): the card is the carrier row alone.
    if (!routes.length && carrier) return el('div', { className: 'route-chips carrier-only' }, [el('div', { className: 'chips-head' }, [el('span', { text: carrier.label })]), el('div', { className: 'chips carrier-chips' }, carrier.choices.map((c) => chip(c, c.id === carrier.chosen, '', () => carrier.onPick(c.id as string))))]);
    return el('div', { className: 'route-chips' }, [
      el('div', { className: 'chips-head' }, [el('span', { text: label }), el('button', { className: 'chip done', text: 'Done', onClick: onDone })]),
      el('div', { className: 'chips' }, routes.map((r, i) => chip(r, r.id === chosen, i < 9 ? `${i + 1} ` : '', () => onPick(r.id as string)))),
      ...carrierRow(),
      ...(motion ? [group(motion.label, 'motion-chips', motion.choices.map((m) => chip(m, m.id === motion.chosen, '', () => motion.onPick(m.id))))] : []),
    ]);
  }

  /** The steering stick (bottom left), the flick pad's twin (`DEFAULT_STICK_LOOK`): a glass disc and a lighter glass knob. `active`: it steers now; otherwise dimmed. */
  drawDial(centre: { x: number; y: number } | null, knob: { x: number; y: number } | null, radiusPx: number, dpr: number, active = true, pace: { innerR: number; sprint: boolean } | null = null, look: StickLookConfig = DEFAULT_STICK_LOOK, pad: FlickPadConfig = DEFAULT_FLICK_PAD): void {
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
    // A new frame starts here: a pad not drawn in the last one is gone (watching, defending, a sheet up, the call).
    if (!this.padDrawn) this.noteDisc('pad', null);
    this.padDrawn = false;
    const R = radiusPx + 14;
    this.noteDisc('dial', centre ? { ...centre, r: R } : null);
    if (!centre) return;
    const C = pad.colors;
    const disc = (r: number) => () => {
      x.beginPath();
      x.arc(0, 0, r, 0, Math.PI * 2);
    };
    x.save();
    x.translate(centre.x, centre.y);
    x.globalAlpha = (active ? 1 : look.dimAlpha) * partAlpha('stick', this.faded, knob !== null, this.fadeCfg);
    // Base: the pad's glass, its rim brighter in the sprint zone.
    this.glass(x, disc(R), R, { top: C.glassTop, bottom: C.glassBottom, rim: pace?.sprint ? look.sprintRing : C.rim }, pad);
    // The two-speed stick: the inner ring (jog inside, sprint past it), a quiet hairline.
    if (pace) {
      x.strokeStyle = look.inner;
      x.lineWidth = look.innerWidth;
      disc(pace.innerR)();
      x.stroke();
    }
    // Where it's pushed: an accent arc on the rim toward the steer and a chevron past it, for the corner of your eye.
    const cue = active ? stickCue(knob, radiusPx, look) : null;
    if (cue) {
      const Q = look.cue, a = cue.angle, rimR = R - Q.widthPx / 2;
      x.save();
      x.globalAlpha *= 0.45 + 0.55 * cue.strength;
      x.strokeStyle = Q.color;
      x.shadowColor = Q.glow;
      x.shadowBlur = Q.glowPx * cue.strength;
      x.lineCap = 'round';
      x.lineWidth = Q.widthPx;
      const half = Q.arcRad * (0.6 + 0.4 * cue.strength);
      x.beginPath();
      x.arc(0, 0, rimR, a - half, a + half);
      x.stroke();
      const tipR = R + Q.tickPx + 2, s2 = Q.tickPx;
      x.lineWidth = 2.5;
      x.beginPath();
      x.moveTo(Math.cos(a) * tipR - s2 * Math.cos(a - 0.8), Math.sin(a) * tipR - s2 * Math.sin(a - 0.8));
      x.lineTo(Math.cos(a) * tipR, Math.sin(a) * tipR);
      x.lineTo(Math.cos(a) * tipR - s2 * Math.cos(a + 0.8), Math.sin(a) * tipR - s2 * Math.sin(a + 0.8));
      x.stroke();
      x.restore();
    }
    // Knob: a lighter glass disc, lifted by a soft shadow.
    const k = knob ?? { x: 0, y: 0 };
    x.save();
    x.translate(k.x, k.y);
    x.save();
    x.shadowColor = C.shadow;
    x.shadowBlur = pace?.sprint ? 10 : 6;
    x.fillStyle = 'rgba(0,0,0,0.01)';
    disc(look.knobR)();
    x.fill();
    x.restore();
    this.glass(x, disc(look.knobR), look.knobR, knob ? (pace?.sprint ? look.knobSprint : look.knobHeld) : look.knob, pad);
    x.restore();
    x.shadowColor = C.shadow;
    x.shadowBlur = 3;
    x.fillStyle = C.text;
    x.font = pad.font;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(look.label, 0, -radiusPx - 24);
    x.restore();
  }

  /**
   * The slingshot's ring round the QB (src/game/sling_ring.ts), on the overlay after `drawDial` (which clears it): a band
   * of the stick's glass at a full pull, the dead zone a hairline inside; while you pull, the yard marks, a band from the
   * centre the way you pull to its tip (gold while letting go now would be a bullet), and the throw's yards and style.
   * `active`: you can throw now; otherwise dimmed.
   */
  drawSlingRing(geo: RingGeometry, pull: RingPull | null, active: boolean, ring: SlingRingConfig = DEFAULT_SLING_RING, pad: FlickPadConfig = DEFAULT_FLICK_PAD): void {
    const x = this.overlay.getContext('2d');
    if (!x || geo.radiusPx <= ring.bandPx) return;
    const C = pad.colors;
    const R = geo.radiusPx, r = R - ring.bandPx;
    const circle = (rad: number) => {
      x.beginPath();
      x.arc(0, 0, rad, 0, Math.PI * 2);
    };
    x.save();
    x.translate(geo.centre.x, geo.centre.y);
    x.globalAlpha = (active ? ring.alpha : ring.dimAlpha) * partAlpha('slingRing', this.faded, pull !== null, this.fadeCfg);
    // The band: an annulus of glass (outer one way, inner the other, so the middle stays clear for the play).
    const band = () => {
      x.beginPath();
      x.arc(0, 0, R, 0, Math.PI * 2, false);
      x.moveTo(r, 0);
      x.arc(0, 0, r, 0, Math.PI * 2, true);
    };
    this.glass(x, band, R, { top: C.glassTop, bottom: C.glassBottom, rim: pull?.full ? ring.pull : C.rim }, pad);
    x.lineWidth = 0.75;
    x.strokeStyle = ring.mark;
    circle(geo.deadPx);
    x.stroke();
    if (pull) {
      // The marks: how far each pull throws, labelled across from the pull (where the thumb isn't).
      x.font = ring.font;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      const len = Math.hypot(pull.tip.x, pull.tip.y);
      const ux = len > 0 ? pull.tip.x / len : 0, uy = len > 0 ? pull.tip.y / len : 1;
      for (const m of geo.marks) {
        x.setLineDash([2, 4]);
        circle(m.r);
        x.stroke();
        x.setLineDash([]);
        x.fillStyle = ring.mark;
        x.fillText(String(m.yds), -ux * m.r, -uy * m.r);
      }
      const colour = pull.style === 'bullet' ? ring.bullet : ring.pull;
      x.strokeStyle = colour;
      x.lineWidth = 3;
      x.lineCap = 'round';
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(pull.tip.x, pull.tip.y);
      x.stroke();
      x.save();
      x.translate(pull.tip.x, pull.tip.y);
      this.glass(x, () => circle(ring.tipR), ring.tipR, { top: colour, bottom: C.glassBottom, rim: colour }, pad);
      x.restore();
      if (pull.style) {
        x.shadowColor = C.shadow;
        x.shadowBlur = 3;
        x.fillStyle = colour;
        x.fillText(`${Math.round(pull.yds)} yd · ${pull.style === 'bullet' ? 'BULLET' : 'TOUCH'}`, pull.tip.x + ux * (ring.tipR + 14), pull.tip.y + uy * (ring.tipR + 14));
      }
    }
    x.restore();
  }

  /**
   * A shape of glass about the origin (`trace` makes its path; `L` its reach, px), as the flick pad draws it: a tint top
   * to bottom on screen, a fine grain, a soft glare band across the upper left, the lower edge shaded and a lit hairline
   * rim. `tiltRad`: the frame's turn, so the light still comes from above.
   */
  private glass(x: CanvasRenderingContext2D, trace: () => void, L: number, tint: GlassTint, c: FlickPadConfig, tiltRad = 0): void {
    const C = c.colors;
    trace();
    const body = x.createLinearGradient(-L * Math.sin(tiltRad), -L * Math.cos(tiltRad), L * Math.sin(tiltRad), L * Math.cos(tiltRad));
    body.addColorStop(0, tint.top);
    body.addColorStop(1, tint.bottom);
    x.fillStyle = body;
    x.fill();
    x.save();
    x.clip();
    const grain = this.grainOf(x, c.grainAlpha);
    if (grain) {
      x.fillStyle = grain;
      x.fillRect(-L, -L, 2 * L, 2 * L);
    }
    x.rotate(-tiltRad);
    const glare = x.createLinearGradient(-L, -L, L * 0.2, L * 0.2);
    glare.addColorStop(0, 'rgba(255,255,255,0)');
    glare.addColorStop(0.42, C.glare);
    glare.addColorStop(0.55, 'rgba(255,255,255,0.04)');
    glare.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = glare;
    x.fillRect(-L * 1.5, -L * 1.5, 3 * L, 3 * L);
    const shade = x.createLinearGradient(0, 0, 0, L);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, C.edgeShade);
    x.fillStyle = shade;
    x.fillRect(-L * 1.5, 0, 3 * L, 1.5 * L);
    x.restore();
    trace();
    x.lineWidth = 1;
    x.strokeStyle = tint.rim;
    x.stroke();
  }

  /** A fine grain tile for the glass (made once; a fixed hash, no randomness). */
  private grain: CanvasPattern | null | undefined;
  private grainOf(x: CanvasRenderingContext2D, alpha: number): CanvasPattern | null {
    if (this.grain !== undefined) return this.grain;
    const t = document.createElement('canvas');
    t.width = t.height = 64;
    const g = t.getContext('2d');
    if (!g) return (this.grain = null);
    const img = g.createImageData(64, 64);
    for (let i = 0; i < 64 * 64; i++) {
      const h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
      // Light specks only: glass catches light, it doesn't darken.
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
      img.data[i * 4 + 3] = Math.round(((h >>> 16) & 255) * alpha);
    }
    g.putImageData(img, 0, 0);
    return (this.grain = x.createPattern(t, 'repeat'));
  }

  /** The outline of two crossed bars (a plus before the tilt), one path, rounded at the ends. */
  private crossPath(x: CanvasRenderingContext2D, L: number, B: number, r: number): void {
    const pts: [number, number][] = [
      [-B, -L], [B, -L], [B, -B], [L, -B], [L, B], [B, B], [B, L], [-B, L], [-B, B], [-L, B], [-L, -B], [-B, -B],
    ];
    const outer = new Set([0, 1, 3, 4, 6, 7, 9, 10]);
    x.beginPath();
    const n = pts.length;
    const mid = (i: number) => [(pts[i]![0] + pts[(i + 1) % n]![0]) / 2, (pts[i]![1] + pts[(i + 1) % n]![1]) / 2] as const;
    const s0 = mid(n - 1);
    x.moveTo(s0[0], s0[1]);
    for (let i = 0; i < n; i++) {
      const [px, py] = pts[i]!;
      const [nx, ny] = pts[(i + 1) % n]!;
      x.arcTo(px, py, (px + nx) / 2, (py + ny) / 2, outer.has(i) ? r : r * 0.6);
    }
    x.closePath();
  }

  /** The stick or the pad was drawn here: if it moved, the bottom bug looks again. */
  private noteDisc(k: 'dial' | 'pad', d: { x: number; y: number; r: number } | null): void {
    const o = this.discs[k];
    if (o === d || (o && d && Math.abs(o.x - d.x) < 1 && Math.abs(o.y - d.y) < 1 && Math.abs(o.r - d.r) < 1)) return;
    this.discs[k] = d;
    this.layoutBug();
  }

  /**
   * The flick pad (the d-pad, bottom right; src/game/flick_pad.ts): two crossed bars of glass (tinted, grained, a lit rim, a shaded
   * lower edge and a glare), a white chevron per short flick near the middle, two gold ones per long flick at the ends,
   * a dot in the middle for the hold. The fired arm glows and its word shows over the pad. Dimmed while it can't be used.
   */
  drawPad(centre: { x: number; y: number }, arms: readonly PadArmSpec[], c: FlickPadConfig, active: boolean, lit: PadArm | null, litT = 0): void {
    const x = this.overlay.getContext('2d');
    if (!x) return;
    const C = c.colors;
    const L = c.outerR + 4, B = c.barHalfW;
    this.noteDisc('pad', { ...centre, r: L });
    this.padDrawn = true;
    x.save();
    x.translate(centre.x, centre.y);
    x.globalAlpha = (active ? 1 : c.dimAlpha) * partAlpha('pad', this.faded, lit !== null, this.fadeCfg);
    x.save();
    x.rotate((c.tiltDeg * Math.PI) / 180);
    // Glass: tint, grain, glare, shade and a lit rim, the light from above on screen whatever the tilt.
    this.glass(x, () => this.crossPath(x, L, B, c.cornerPx), L, { top: C.glassTop, bottom: C.glassBottom, rim: C.rim }, c, (c.tiltDeg * Math.PI) / 180);
    // Glyphs, turned with the cross.
    const s = c.chevronPx;
    const chevron = (tx: number, ty: number, ang: number, size: number) => {
      x.beginPath();
      x.moveTo(tx - size * Math.cos(ang - 0.8), ty - size * Math.sin(ang - 0.8));
      x.lineTo(tx, ty);
      x.lineTo(tx - size * Math.cos(ang + 0.8), ty - size * Math.sin(ang + 0.8));
      x.stroke();
    };
    x.lineCap = 'round';
    x.lineJoin = 'round';
    // The fired arm's streak: from the middle out along its way, past the pad's edge, fading as its light runs out.
    const firedArm = lit ? arms.find((a) => a.arm === lit) : undefined;
    if (firedArm) {
      const ang = Math.atan2(firedArm.to[1] - firedArm.from[1], firedArm.to[0] - firedArm.from[0]);
      const fade = Math.max(0, 1 - litT), end = L + c.streakPx, root = B * 0.4;
      const ux = Math.cos(ang), uy = Math.sin(ang), px = -uy, py = ux, w0 = c.streakWidthPx / 2;
      const g = x.createLinearGradient(ux * root, uy * root, ux * end, uy * end);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.35, C.streak);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.save();
      x.globalAlpha *= fade;
      x.fillStyle = g;
      x.shadowColor = C.glow;
      x.shadowBlur = c.litGlowPx;
      x.beginPath();
      x.moveTo(ux * root + px * w0, uy * root + py * w0);
      x.lineTo(ux * end, uy * end);
      x.lineTo(ux * root - px * w0, uy * root - py * w0);
      x.closePath();
      x.fill();
      x.restore();
    }
    let word: string | null = null;
    for (const a of arms) {
      const on = lit === a.arm;
      if (on) word = a.label;
      const colour = on ? C.lit : a.glyph === 'diagonal' ? C.diagonal : C.short;
      x.strokeStyle = colour;
      x.lineWidth = on ? 3.5 : a.glyph === 'diagonal' ? 1.6 : 2;
      x.shadowColor = on ? C.glow : C.shadow;
      x.shadowBlur = on ? c.litGlowPx : 2;
      const [tx, ty] = a.to;
      const ang = Math.atan2(a.to[1] - a.from[1], a.to[0] - a.from[0]);
      chevron(tx, ty, ang, (a.glyph === 'diagonal' ? s * c.diagonalScale : s) * (on ? c.litScale : 1));
      // Out and back: a small return tick behind the chevron, pointing home.
      if (a.glyph === 'back') chevron(tx - c.backGapPx * Math.cos(ang), ty - c.backGapPx * Math.sin(ang), ang + Math.PI, s * c.backTickScale);
    }
    x.restore();
    if (word) {
      x.shadowColor = C.shadow;
      x.shadowBlur = 4;
      x.fillStyle = C.text;
      x.font = c.font;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(word, 0, -L - 14);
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

  /** Name tags above followed players (the Tags highlight): a rounded label, its text drawn as text. */
  drawTags(tags: readonly { x: number; y: number; text: string }[], c: { text: string; back: string; edge: string; font: string }): void {
    if (tags.length === 0) return;
    const x = this.overlay.getContext('2d');
    if (!x) return;
    x.save();
    x.font = c.font;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    // "#23 Name" in that order whatever the name's script (the name is isolated in `tagText`)
    x.direction = 'ltr';
    const edge = 4;
    const W = this.overlay.clientWidth || Infinity;
    for (const t of tags) {
      const w = x.measureText(t.text).width + 10;
      const hgt = 16;
      // kept on the screen: a tag near the edge slides in rather than being cut off
      const cx = Math.min(Math.max(t.x, w / 2 + edge), W - w / 2 - edge);
      x.fillStyle = c.back;
      x.strokeStyle = c.edge;
      x.lineWidth = 1;
      x.beginPath();
      if (typeof x.roundRect === 'function') x.roundRect(cx - w / 2, t.y - hgt, w, hgt, 5);
      else x.rect(cx - w / 2, t.y - hgt, w, hgt);
      x.fill();
      x.stroke();
      x.fillStyle = c.text;
      x.fillText(t.text, cx, t.y - hgt / 2);
    }
    x.restore();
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
