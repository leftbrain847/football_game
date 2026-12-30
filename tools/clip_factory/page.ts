/**
 * Films one clip spec (pick.ts) on the 3D replay, a frame at a time (never built into the app). make.mjs opens this
 * page headless, calls `__factory.load(spec)`, then `__factory.next()` until it gives null: each call moves the page's
 * clock on by exactly one video frame, draws, lays the words over it and hands the picture back. However slow the
 * machine, the clip comes out at full speed, and the same spec films the same way.
 */
import { replayReel, DEFAULT_REPLAY_3D } from '../../src/game/replay_reel';
import { FIELD_LOOK } from '../../src/game/field_look';
import { unpackWarehouse } from '../../src/league/playlog';
import { openReplay3d } from '../../src/client/game/replay3d';
import { drawLogo } from '../../src/client/teams/draw';
import { mount } from '../../src/client/teams/svg';
import { DEFAULT_PLAN, eventsOf, planOf, type Plan, type PlayEvent } from './plan';
import type { ClipSpec } from './pick';
import { drawWords, type WordsLook } from './words';

interface Hooks {
  clock(): { at: number; playing: boolean };
  real(): boolean; ready(): boolean; restart(): void; play(): void; speed(s: number): void;
  follow(id: string | null): void; standOf(id: string): { x: number; z: number; heading: number } | null;
  free: { set(c: { yawDeg: number; pitchDeg: number; zoom: number }): void; reset(): void };
}
const hooks = (): Hooks => (window as unknown as { __replay: Hooks }).__replay;

export const SIZE = { w: 1080, h: 1920 };
/** The close look: round to the star's front quarter, low, near. */
export const CLOSE = { yawDeg: 150, pitchDeg: -12, zoom: 3.4 };

// --- the page's clock, held in our hand once the players are in ---
let held = false, nowMs = 0, queue: FrameRequestCallback[] = [];
const realNow = performance.now.bind(performance), realRaf = window.requestAnimationFrame.bind(window);
performance.now = () => (held ? nowMs : realNow());
window.requestAnimationFrame = (f) => { if (!held) return realRaf(f); queue.push(f); return -1; };
function tick(ms: number): void {
  nowMs += ms;
  const q = queue;
  queue = [];
  for (const f of q) f(nowMs);
}
const wait = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));

let spec: ClipSpec, plan: Plan, events: PlayEvent[], shot = 0, frameNo = 0, look: WordsLook;
const out = document.createElement('canvas');
out.width = SIZE.w; out.height = SIZE.h;
const g = out.getContext('2d')!;

async function logo(t: ClipSpec['home']): Promise<HTMLImageElement> {
  const svg = mount(drawLogo(t, `logo-${t.id}`));
  svg.setAttribute('width', '256'); svg.setAttribute('height', '256');
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  await img.decode();
  return img;
}

async function load(s: ClipSpec): Promise<{ plan: Plan; events: PlayEvent[] }> {
  spec = s;
  localStorage.setItem(FIELD_LOOK.key, 'broadcast');
  const reel = replayReel(unpackWarehouse(s.play), 0, (id) => { const p = s.people[id]; return p ? { position: p.position as never, jersey: p.jersey } : undefined; });
  events = eventsOf(reel);
  plan = planOf(events, (reel.states.length - 1 - reel.start) * reel.config.sim.tickMs);
  look = { home: await logo(s.home), away: await logo(s.away) };
  openReplay3d(reel, {
    home: s.home, away: s.away, title: s.id,
    config: { ...DEFAULT_REPLAY_3D, leadInMs: DEFAULT_PLAN.leadS * 1000, holdEndMs: 20_000, kitWaitMs: 600_000 },
    nextContacts: true,
    record: { shape: 'portrait', frame: () => {}, end: () => {} },
  });
  const css = document.createElement('style');
  css.textContent = `.r3d.r3d-rec.portrait .r3d-canvas { width: ${SIZE.w / 2}px; height: ${SIZE.h / 2}px; }`;
  document.head.appendChild(css);
  for (let i = 0; i < 1200 && !hooks().real(); i++) { await wait(250); if (hooks().ready()) hooks().restart(); }
  if (!hooks().real()) throw new Error('the players never came in');
  nowMs = realNow();
  held = true;
  await wait(400);
  start(0);
  return { plan, events };
}

/** Cut to shot `i`: the play again from the line-up, run on (unfilmed) to where the shot starts. */
function start(i: number): void {
  const s = plan.shots[i]!, h = hooks();
  shot = i;
  h.speed(1);
  h.restart();
  if (s.view === 'close') { h.follow(spec.starSlot); h.free.set(CLOSE); } else { h.follow(null); h.free.reset(); }
  // Long steps far off, video steps for the last stretch, so every stride is settled when the shot opens.
  while (h.clock().at < s.from - 1) tick(Math.min(s.from - h.clock().at > 900 ? 90 : 1000 / DEFAULT_PLAN.fps, s.from - h.clock().at));
  h.speed(s.speed);
}

/** The next frame as a JPEG (base64), or null at the end. */
function next(quality = 0.94): string | null {
  if (shot >= plan.shots.length) return null;
  if (hooks().clock().at >= plan.shots[shot]!.to - 1) {
    if (shot + 1 >= plan.shots.length) return null;
    start(shot + 1);
  }
  tick(1000 / DEFAULT_PLAN.fps);
  const field = document.querySelector<HTMLCanvasElement>('.r3d-canvas')!;
  g.drawImage(field, 0, 0, SIZE.w, SIZE.h);
  drawWords(g, SIZE, spec, plan, { shot, at: hooks().clock().at, frame: frameNo }, look);
  frameNo++;
  return out.toDataURL('image/jpeg', quality).split(',')[1]!;
}

/** Skip on `n` frames without the picture (for a look at a few frames). */
function skip(n: number): void { for (let i = 0; i < n; i++) next(0.1); }

(window as unknown as { __factory: unknown }).__factory = { load, next, skip, start, tick, hooks };
document.body.dataset['ready'] = '1';
