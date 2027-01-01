/**
 * The game screen run headless, for the tap to pass tests: `runGame` for real (its pointer handlers, timers, frame loop,
 * camera rig, `groundAt` and the engine) on a fake clock, every input it hands the engine's `step` taken down.
 *
 * Stood in for (there is no DOM or WebGL here): the HUD, the stage and the drawn field (the stand-in projects with the
 * same `toWorld` and the same camera the screen poses, as `World.screenAt` does), sound, the player models and the DOM
 * elements. So not covered by anything built on this: the drawing, real hit testing and CSS (which element a finger
 * lands on), and pointer events as a browser delivers them.
 */
import { afterEach, beforeEach, expect, vi } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_CONTROL_PLACES, DEFAULT_SCREEN, DEFAULT_CONTROLS, NO_PLACES, catchDots, resolvePlaces, toWorld } from '../../src/game';
import type { PlayState, PlayerInput } from '../../engine/src';

const recorded = vi.hoisted(() => ({
  sent: [] as unknown[],
  /** Every step the screen took: the state it started from and what it was handed. */
  steps: [] as { state: unknown; inputs: unknown[] }[],
  /** The same steps with when each was taken and what came of it. */
  timed: [] as { inputs: unknown[]; at: number; out: unknown }[],
  /** Set to be told what each frame draws: the two views the field blends, how far between them, and what goes over it. */
  onDraw: null as null | ((prev: unknown, curr: unknown, alpha: number, overlay: unknown) => void),
  camera: null as unknown,
  config: null as unknown,
  pad: null as unknown,
  leave: null as null | (() => void),
  /** What the controls' row holds now (the defender's action button among them). */
  controls: [] as unknown[],
  /** Every hint and callout put up, in order. */
  hints: [] as string[],
  /** What a tap on the lesson's card that is up does (null: none up). */
  card: null as (() => void) | null,
  /** Every result banner put up: its headline, detail and color. */
  banners: [] as [string, string, string][],
  /** How far up over the field the chips card reaches, as `Hud.cardCover` would read it. */
  cover: 0,
  /** The last sheet put up, and whether "?" was put on the screen. */
  sheet: null as unknown,
  helpOnScreen: false,
  /** Every view the field was given to draw, in order. */
  drawn: [] as { tick: number; events: { type: string }[] }[],
  /** The score bug's line and clock cell as last set. */
  situation: null as unknown,
}));

export const rec = recorded;

// --- stand-ins -----------------------------------------------------------------------------------------------------
const fake = vi.hoisted(() => {
  class FakeElement {
    children: FakeElement[] = [];
    listeners = new Map<string, ((e: unknown) => void)[]>();
    dataset: Record<string, string> = {};
    className = '';
    textContent = '';
    value = '';
    tabIndex = 0;
    type = '';
    id = '';
    hidden = false;
    disabled = false;
    style = { setProperty: () => {}, removeProperty: () => {} };
    classList = { add: () => {}, remove: () => {}, toggle: () => false, contains: () => false };
    isButton = false;
    get firstChild(): FakeElement | null { return this.children[0] ?? null; }
    get firstElementChild(): FakeElement | null { return this.firstChild; }
    appendChild(c: FakeElement): FakeElement { this.children.push(c); return c; }
    append(...c: FakeElement[]): void { this.children.push(...c); }
    insertBefore(c: FakeElement): FakeElement { this.children.unshift(c); return c; }
    replaceChildren(...c: FakeElement[]): void { this.children = c; }
    remove(): void {}
    setAttribute(): void {}
    removeAttribute(): void {}
    getAttribute(): null { return null; }
    addEventListener(type: string, f: (e: unknown) => void): void { this.listeners.set(type, [...(this.listeners.get(type) ?? []), f]); }
    removeEventListener(): void {}
    querySelector(): null { return null; }
    querySelectorAll(): FakeElement[] { return []; }
    closest(selectors = 'button'): FakeElement | null {
      const is = (s: string) => (s.startsWith('.') ? this.className.split(' ').includes(s.slice(1)) : this.isButton && (s === 'button' || s === 'a'));
      return selectors.split(',').some((s) => is(s.trim())) ? this : null;
    }
    focus(): void {}
    getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
    getContext(): null { return null; }
  }
  /** Any property or call not given: does nothing and gives itself back. */
  const anything = (known: Record<string, unknown> = {}): never => {
    const fn = () => proxy;
    const proxy: unknown = new Proxy(fn, {
      get: (_t, k) => {
        if (typeof k === 'string' && k in known) return known[k];
        if (k === 'then') return undefined;
        if (k === Symbol.iterator) return function* () {};
        if (k === Symbol.toPrimitive) return () => 0;
        return proxy;
      },
      set: (_t, k, v) => { if (typeof k === 'string') known[k] = v; return true; },
    });
    return proxy as never;
  };
  return { FakeElement, anything, size: { w: 390, h: 844 } };
});

export const dom = fake;

vi.mock('../../engine/src', async (original) => {
  const real = await original<typeof import('../../engine/src')>();
  return {
    ...real,
    step: (s: PlayState, inputs: PlayerInput[], c: Parameters<typeof real.step>[2]) => {
      rec.sent.push(...inputs);
      const out = real.step(s, inputs, c);
      rec.steps.push({ state: s, inputs: [...inputs] });
      rec.timed.push({ inputs: [...inputs], at: performance.now(), out });
      rec.config = c;
      return out;
    },
  };
});

vi.mock('../../src/client/ui', () => ({
  el: (tag: string, props: { className?: string; text?: string; onClick?: () => void } = {}, children: unknown[] = []) => {
    const e = new dom.FakeElement();
    if (props.onClick) e.listeners.set('click', [props.onClick]);
    e.isButton = tag === 'button' || tag === 'a';
    e.className = props.className ?? '';
    e.textContent = props.text ?? '';
    e.children = children as InstanceType<typeof dom.FakeElement>[];
    return e;
  },
}));

vi.mock('../../src/client/game/hud', () => ({
  Hud: class {
    constructor(leave: () => void) {
      rec.leave = leave;
      const canvas = new dom.FakeElement() as unknown as Record<string, unknown>;
      Object.defineProperty(canvas, 'clientWidth', { get: () => dom.size.w });
      Object.defineProperty(canvas, 'clientHeight', { get: () => dom.size.h });
      const pad = new dom.FakeElement();
      rec.pad = pad;
      const known: Record<string, unknown> = {
        root: new dom.FakeElement(), pad, canvas, phone: new dom.FakeElement(), overlay: dom.anything(),
        thumbsOpen: false, sheetOpen: false,
        leave,
        cardCover: () => rec.cover,
        showBanner: (head: string, detail: string, tone: string) => void rec.banners.push([head, detail, tone]),
        setHint: (text: string) => void rec.hints.push(text),
        showThumbs: (_w: unknown, _svg: unknown, onGo: () => void) => { rec.card = onGo; },
        hideThumbs: () => { rec.card = null; },
        controls: (...nodes: unknown[]) => { rec.controls = nodes.filter(Boolean); },
        showSheet: (title: string, body: unknown[]) => { rec.sheet = { title, body }; },
        hideSheet: () => { rec.sheet = null; },
        showHelpButton: () => { rec.helpOnScreen = true; },
        setSituation: (text: string, clock: unknown) => { rec.situation = { text, clock }; },
        hudTop: () => DEFAULT_CONTROL_PLACES.hudTopPx,
        coveredTop: () => 100,
      };
      return dom.anything(known);
    }
  },
}));

vi.mock('../../src/client/game/stage', async (original) => {
  const real = await original<typeof import('../../src/client/game/stage')>();
  return {
    ...real,
    Stage: class {
      constructor() {
        const camera = new THREE.PerspectiveCamera(30, dom.size.w / dom.size.h, 1, 2000);
        rec.camera = camera;
        return dom.anything({
          camera,
          renderer: { compileAsync: () => Promise.resolve(), compile: () => {} },
          device: 'phone',
          render: () => camera.updateMatrixWorld(true),
          resize: () => {},
        });
      }
    },
  };
});

vi.mock('../../src/client/game/world', () => ({
  FieldPlay: class {
    constructor(_scene: unknown, _kit: unknown, _sides: unknown, _names: unknown, size: { widthYds: number; totalYds: number }, yardM: number) {
      let offense: 0 | 1 = 0;
      const point = (camera: InstanceType<typeof THREE.PerspectiveCamera>, at: { x: number; y: number }, above: number, w: number, h: number) => {
        const q = toWorld(at, above, offense, size, yardM);
        const v = new THREE.Vector3(q.x, q.y, q.z).project(camera);
        return { at: { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h }, behind: v.z > 1 };
      };
      return dom.anything({
        // Whose ball it is, as `World.setPlay` is told: their ball is drawn the other way.
        setPlay: (_view: unknown, o: 0 | 1) => { offense = o; },
        frame: (view: { offense?: 0 | 1 }, curr: { tick: number; events: { type: string }[] }, alpha: number, _dtS: number, overlay: unknown) => {
          offense = view?.offense ?? offense;
          rec.drawn.push({ tick: curr.tick, events: curr.events });
          rec.onDraw?.(view, curr, alpha, overlay);
        },
        screenPoint: point,
        screenAt: (camera: InstanceType<typeof THREE.PerspectiveCamera>, at: { x: number; y: number }, w: number, h: number) => point(camera, at, 1, w, h).at,
        screenOf: (camera: InstanceType<typeof THREE.PerspectiveCamera>, view: { players: { id: string; pos: { x: number; y: number } }[] }, ids: string[], w: number, h: number) =>
          view.players.filter((p) => ids.includes(p.id)).map((p) => ({ id: p.id, at: point(camera, p.pos, 1, w, h).at })),
        warmJobs: () => [],
        takeBorrowed: () => [],
        incomingJobs: () => [],
        endingLeftS: () => 0,
        detailCounts: () => ({}),
        precompile: () => Promise.resolve(),
        rootOf: () => null,
      });
    }
  },
}));

vi.mock('../../src/client/game/audio', () => ({ Sound: class { constructor() { return dom.anything({ isMuted: false }); } } }));
vi.mock('../../src/client/game/real_players', () => ({ loadRealPlayers: () => new Promise(() => {}) }));
vi.mock('../../src/client/teams/draw', () => ({ drawLogo: () => dom.anything() }));
vi.mock('../../src/client/teams/svg', () => ({ mount: () => dom.anything(), h: () => dom.anything() }));
vi.mock('../../src/client/game/diagram', async (original) => ({
  ...(await original<typeof import('../../src/client/game/diagram')>()),
  playDiagram: () => dom.anything(),
  defenseDiagram: () => dom.anything(),
}));

// --- the game ------------------------------------------------------------------------------------------------------
type Hooks = { play: () => PlayState };
type Listener = (e: unknown) => void;

const keys = new Map<string, Listener[]>();
export let hooks: Hooks;
let stopGame: (() => void) | null = null;
let pointer = 0;

/** Leave the game under way (each `runGame` is a fresh one). */
export const stop = (): void => {
  stopGame?.();
  stopGame = null;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  // The frame loop on the fake clock, a frame every 16 ms.
  vi.stubGlobal('requestAnimationFrame', (f: (now: number) => void) => setTimeout(() => f(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', (t: Parameters<typeof clearTimeout>[0]) => clearTimeout(t));
  const storeMap = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => storeMap.get(k) ?? null, setItem: (k: string, v: string) => void storeMap.set(k, v), removeItem: (k: string) => void storeMap.delete(k) });
  vi.stubGlobal('Element', dom.FakeElement);
  vi.stubGlobal('HTMLElement', dom.FakeElement);
  vi.stubGlobal('HTMLInputElement', class {});
  vi.stubGlobal('HTMLTextAreaElement', class {});
  const app = new dom.FakeElement();
  vi.stubGlobal('document', {
    getElementById: () => app,
    createElement: () => new dom.FakeElement(),
    createElementNS: () => new dom.FakeElement(),
    createTextNode: () => new dom.FakeElement(),
    querySelector: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
    visibilityState: 'visible',
  });
  keys.clear();
  const win: Record<string, unknown> = {
    devicePixelRatio: 1,
    setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a),
    clearTimeout: (t: Parameters<typeof clearTimeout>[0]) => clearTimeout(t),
    addEventListener: (type: string, f: Listener) => keys.set(type, [...(keys.get(type) ?? []), f]),
    removeEventListener: () => {},
    confirm: () => true,
  };
  vi.stubGlobal('window', win);
});

afterEach(() => {
  stop();
  rec.cover = 0;
  rec.onDraw = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

export const key = (k: string, shift = false, more: Record<string, unknown> = {}): void => {
  for (const f of keys.get('keydown') ?? []) f({ key: k, code: /^[1-9]$/.test(k) ? `Digit${k}` : '', target: null, preventDefault: () => {}, repeat: false, shiftKey: shift, ctrlKey: false, metaKey: false, altKey: false, ...more });
  for (const f of keys.get('keyup') ?? []) f({ key: k });
};

/** A quick game, the first pass card called (or the first run card), lined up. */
export async function lineUp(w = 390, h = 844, play: 'pass' | 'run' = 'pass', opts: Record<string, unknown> = {}): Promise<void> {
  dom.size.w = w;
  dom.size.h = h;
  const { runGame, DEFAULT_GAME_SCREEN } = await import('../../src/client/game/screen');
  const { generateLeague } = await import('../../src/teams');
  const { EDITOR } = await import('../../src/client/teams/editor');
  const [home, away] = generateLeague(EDITOR.leagueSeed).teams;
  runGame(home!, away!, () => {}, { seed: 7, config: { ...DEFAULT_GAME_SCREEN, realPlayers: false }, ...opts });
  stopGame = rec.leave;
  hooks = (window as unknown as { __game: Hooks }).__game;
  await vi.advanceTimersByTimeAsync(3000);
  key(play === 'pass' ? 'p' : 'r');
  key('1');
  await vi.advanceTimersByTimeAsync(3000);
  expect(hooks.play().phase).toBe('presnap');
  expect(hooks.play().call.type).toBe(play);
}

/** A game started with `opts` (a lesson, a rep, a drill): the hooks as `lineUp` leaves them. */
export async function start(opts: Record<string, unknown>, w = 390, h = 844): Promise<void> {
  dom.size.w = w;
  dom.size.h = h;
  const { runGame, DEFAULT_GAME_SCREEN } = await import('../../src/client/game/screen');
  const { generateLeague } = await import('../../src/teams');
  const { EDITOR } = await import('../../src/client/teams/editor');
  const [home, away] = generateLeague(EDITOR.leagueSeed).teams;
  runGame(home!, away!, () => {}, { seed: 7, config: { ...DEFAULT_GAME_SCREEN, realPlayers: false }, ...opts });
  stopGame = rec.leave;
  hooks = (window as unknown as { __game: Hooks }).__game;
  await vi.advanceTimersByTimeAsync(3000);
}

/** ... and hiked with Space, `ms` into the play, the QB holding the ball. */
export async function live(w = 390, h = 844, ms = 700): Promise<void> {
  await lineUp(w, h);
  key(' ');
  await vi.advanceTimersByTimeAsync(ms);
  expect(hooks.play().phase).toBe('live');
  expect(hooks.play().ball.status).toBe('held');
  rec.sent.length = 0;
}

interface Finger {
  id: number;
  move: (x: number, y: number) => void;
  up: (x?: number, y?: number) => void;
  cancel: () => void;
}

/** A finger (or the mouse) down on the pad at screen px. */
export function press(at: { x: number; y: number }, o: { type?: 'touch' | 'mouse'; button?: number; onButton?: boolean; onCard?: boolean } = {}): Finger {
  const pad = rec.pad as InstanceType<typeof dom.FakeElement>;
  const id = ++pointer;
  const target = new dom.FakeElement();
  target.isButton = !!o.onButton;
  if (o.onCard) target.className = 'route-chips';
  let last = at;
  const fire = (type: string, p: { x: number; y: number }) => {
    for (const f of pad.listeners.get(type) ?? []) f({ pointerId: id, clientX: p.x, clientY: p.y, pointerType: o.type ?? 'touch', button: o.button ?? 0, target, preventDefault: () => {} });
  };
  fire('pointerdown', at);
  return {
    id,
    move: (x, y) => { last = { x, y }; fire('pointermove', last); },
    up: (x, y) => fire('pointerup', x === undefined ? last : { x, y: y! }),
    cancel: () => fire('pointercancel', last),
  };
}

export const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** Long enough for a tick to take whatever is waiting. */
export const settle = () => wait(100);
export const thrown = () => (rec.sent as PlayerInput[]).filter((i) => i.type === 'throwAt' || i.type === 'throw' || i.type === 'throwAway' || i.type === 'snap');

export const camera = () => rec.camera as InstanceType<typeof THREE.PerspectiveCamera>;
export const config = () => rec.config as Parameters<typeof catchDots>[1];
const fieldSize = () => ({ widthYds: config().sport.field.widthYds, totalYds: config().sport.field.lengthYds + 2 * config().sport.field.endZoneYds });
/** Where a field spot lands on screen now (drawn 1 yd up, as `World.screenAt`; you are team 0). */
export function screenAt(at: { x: number; y: number }): { x: number; y: number } {
  const q = toWorld(at, 1, 0, fieldSize(), DEFAULT_SCREEN.yardM);
  const v = new THREE.Vector3(q.x, q.y, q.z).project(camera());
  return { x: ((v.x + 1) / 2) * dom.size.w, y: ((1 - v.y) / 2) * dom.size.h };
}
export const dotsNow = () => catchDots(hooks.play(), config(), DEFAULT_CONTROLS.dots);
export const qb = () => hooks.play().disks.find((d) => d.role === 'QB')!;
/** Where each control of the pass layout sits (the run stick, the moves pad, the camera dial). */
export const places = () => resolvePlaces(NO_PLACES, dom.size.w, dom.size.h, null, 'stickLeft', DEFAULT_CONTROL_PLACES, 'pass');
