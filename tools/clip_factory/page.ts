/**
 * Films one clip spec (pick.ts) on the 3D replay, a frame at a time (never built into the app). make.mjs opens this
 * page headless, calls `__factory.load(spec)`, then `__factory.next()` until it gives null: each call moves the page's
 * clock on by exactly one video frame, draws, lays the words over it and hands the picture back. However slow the
 * machine, the clip comes out at full speed, and the same spec films the same way.
 */
import { replayReel, DEFAULT_REPLAY_3D } from '../../src/game/replay_reel';
import { DEFAULT_SCREEN } from '../../src/game/config';
import { FIELD_LOOK } from '../../src/game/field_look';
import { unpackWarehouse } from '../../src/league/playlog';
import { openReplay3d } from '../../src/client/game/replay3d';
import { drawLogo } from '../../src/client/teams/draw';
import { mount } from '../../src/client/teams/svg';
import { DEFAULT_PLAN, eventsOf, followOf, planOf, type Plan, type PlayEvent } from './plan';
import { trackOf, type Track } from './camera';
import type { ClipSpec } from './pick';
import { drawWords, type WordsLook } from './words';

interface Hooks {
  clock(): { at: number; playing: boolean };
  real(): boolean; ready(): boolean; restart(): void; play(): void; speed(s: number): void;
}
const hooks = (): Hooks => (window as unknown as { __replay: Hooks }).__replay;

export const SIZE = { w: 1080, h: 1920 };
/** `?draft=1`: the field drawn at a third of the size, for a quick look (the words stay sharp). */
const FIELD_SHARE = new URLSearchParams(location.search).has('draft') ? 1 / 3 : 1;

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

let track: Track, spec: ClipSpec, plan: Plan, events: PlayEvent[], shot = 0, frameNo = 0, look: WordsLook;
const out = document.createElement('canvas');
out.width = SIZE.w; out.height = SIZE.h;
const g = out.getContext('2d')!;
const kept = document.createElement('canvas');
kept.width = SIZE.w; kept.height = SIZE.h;
const keep = kept.getContext('2d')!;
let stilled = 0;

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
  const f = reel.config.sport.field;
  track = trackOf({ views: reel.views, start: reel.start, tickMs: reel.config.sim.tickMs, offense: reel.offense, size: { widthYds: f.widthYds, totalYds: f.lengthYds + 2 * f.endZoneYds }, yardM: DEFAULT_SCREEN.yardM, star: followOf(events, s.starSlot) });
  look = { home: await logo(s.home), away: await logo(s.away) };
  openReplay3d(reel, {
    home: s.home, away: s.away, title: s.id,
    config: { ...DEFAULT_REPLAY_3D, leadInMs: DEFAULT_PLAN.leadS * 1000, holdEndMs: 20_000, kitWaitMs: 600_000 },
    nextContacts: true,
    record: { shape: 'portrait', frame: () => {}, end: () => {}, shot: () => { const s = plan.shots[shot]!, at = hooks().clock().at; return s.view === 'close' ? track.close(at, s) : track.tv(at); } },
  });
  const css = document.createElement('style');
  css.textContent = `.r3d.r3d-rec.portrait .r3d-canvas { width: ${(SIZE.w / 2) * FIELD_SHARE}px; height: ${(SIZE.h / 2) * FIELD_SHARE}px; }`;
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
  stilled = 0;
  h.speed(1);
  h.restart();
  // Long steps far off, video steps for the last stretch, so every stride is settled when the shot opens.
  while (h.clock().at < s.from - 1) tick(Math.min(s.from - h.clock().at > 900 ? 90 : 1000 / DEFAULT_PLAN.fps, s.from - h.clock().at));
  h.speed(s.speed);
}

/** The next frame as a JPEG (base64), or null at the end. */
function next(quality = 0.94): string | null {
  if (shot >= plan.shots.length) return null;
  if (hooks().clock().at >= plan.shots[shot]!.to - 1) {
    if (stilled < Math.round((plan.shots[shot]!.still ?? 0) * DEFAULT_PLAN.fps)) { stilled++; return picture(quality); }
    if (shot + 1 >= plan.shots.length) return null;
    start(shot + 1);
  }
  tick(1000 / DEFAULT_PLAN.fps);
  return picture(quality);
}

function picture(quality: number): string {
  const field = document.querySelector<HTMLCanvasElement>('.r3d-canvas')!;
  // A still keeps the last field picture (the page's canvas is only readable right after it is drawn).
  if (!stilled) keep.drawImage(field, 0, 0, SIZE.w, SIZE.h);
  g.drawImage(keep.canvas, 0, 0);
  drawWords(g, SIZE, spec, plan, { shot, at: hooks().clock().at, frame: frameNo }, look);
  frameNo++;
  return out.toDataURL('image/jpeg', quality).split(',')[1]!;
}

/** Skip on `n` frames without the picture (for a look at a few frames). */
function skip(n: number): void { for (let i = 0; i < n; i++) next(0.1); }

(window as unknown as { __factory: unknown }).__factory = { load, next, skip, start, tick, hooks };
document.body.dataset['ready'] = '1';
