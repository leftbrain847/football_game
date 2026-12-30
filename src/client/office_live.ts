/**
 * The title screen's office, live in 3D (J, 2026-12-29; docs/decisions/title_office.md): 3d_engine's front office on its
 * own canvas, lit by the player's clock. Loaded only by office.ts's dynamic import, after the menu shows; until its
 * first full picture (and for good if this fails) the drawn office stands in. It ends itself: off the page it stops and
 * lets everything go. The room, the city and the television are the engine's; this file only runs them.
 */
import * as THREE from 'three';
import { buildField, buildStadium, PHONE, type Device } from '3d_engine/index.js';
import { createOffice, drawTvStill, OFFICE as ROOM } from '3d_engine/kits/office/index.js';
import proField from '3d_engine/kits/football/presets/pro_field.json';
import { footballKit } from './game/stage';
import { el } from './ui';

export const OFFICE_LIVE = {
  /** The light follows the clock this often (ms). */
  clockMs: 60_000,
  /** How often it checks it is still on the page while nothing is drawn (ms). */
  watchMs: 400,
  /** The television's picture (px), one canvas for its whole life. */
  tv: { w: 512, h: 288 },
  /** The longest step the room takes in one frame (s), after a stall. */
  maxStepS: 0.1,
};

export interface OfficeLive {
  /** Hang the television, dark until its first picture. Answers the canvas it shows. */
  hangTv(): HTMLCanvasElement;
  /** The canvas has a new picture: call straight after drawing it. `now`: do not skip this one. */
  tvFrame(now?: boolean): void;
  /** Draw one still field on the television (less motion). */
  tvStill(): void;
  /** The television goes dark and stays up. */
  tvDark(): void;
  /** When it ends: `lost` when the 3D gave out with the title screen still up, false when the screen was left. */
  onEnd(f: (lost: boolean) => void): void;
  stop(): void;
}

export interface OfficeLiveOptions {
  /** Less motion: the room holds still. */
  still?: boolean;
  /** The player's clock. */
  now?: () => Date;
}

/** What it is built from (the tests put stand-ins here). */
export const officeParts = {
  renderer: (canvas: HTMLCanvasElement): any => new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }),
  office: (renderer: unknown, device: Device) => {
    footballKit();
    return createOffice({ engine: { buildStadium, buildField }, renderer, device, fieldSpec: proField });
  },
  tvStill: drawTvStill,
};

/**
 * Put the live office in `host` (an empty box over the drawn one). Answers once its first full picture is up; throws
 * when there is no WebGL, or it gave out before then, or the title screen was left first.
 */
export function startOfficeLive(host: HTMLElement, o: OfficeLiveOptions = {}, parts = officeParts): Promise<OfficeLive> {
  const device: Device = PHONE ? 'phone' : 'desktop', clock = o.now ?? (() => new Date());
  const canvas = el('canvas', { className: 'office-live-canvas' });
  host.appendChild(canvas);
  let renderer: any, office: ReturnType<typeof parts.office>;
  try {
    renderer = parts.renderer(canvas);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ROOM.dpr[device]));
    office = parts.office(renderer, device);
  } catch (e) {
    renderer?.dispose();
    renderer?.forceContextLoss();
    canvas.remove();
    return Promise.reject(e);
  }
  if (o.still) office.still(true);

  let raf = 0, last = 0, w = 0, h = 0, ended = false, gaveOut = false, up = false;
  let tv: HTMLCanvasElement | null = null;
  const ends: ((lost: boolean) => void)[] = [];
  let ready: (l: OfficeLive) => void, failed: (e: unknown) => void;
  const first = new Promise<OfficeLive>((yes, no) => { ready = yes; failed = no; });

  const fit = (): void => {
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (!cw || !ch || (cw === w && ch === h)) return;
    w = cw; h = ch;
    renderer.setSize(w, h, false);
    office.resize(w, h);
  };
  const setTime = (): void => { if (!ended && !document.hidden) office.setTime(clock()); };

  function end(lost: boolean, why?: unknown): void {
    if (ended) return;
    ended = true; gaveOut = lost;
    cancelAnimationFrame(raf);
    window.clearInterval(watch);
    window.clearInterval(minutes);
    document.removeEventListener('visibilitychange', onShow);
    canvas.removeEventListener('webglcontextlost', onLost);
    host.classList.remove('up');
    // What plays on the television stops before the room it hangs in goes.
    for (const f of ends) f(lost);
    office.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    failed(why ?? new Error('left before the office was ready'));
  }

  function frame(now: number): void {
    if (ended) return;
    if (!canvas.isConnected) return end(false);
    raf = requestAnimationFrame(frame);
    try {
      fit();
      if (!w) return;
      office.update(Math.min(OFFICE_LIVE.maxStepS, Math.max(0, (now - last) / 1000)));
      last = now;
      renderer.render(office.scene, office.camera);
      // A new screen shape draws the city again over some frames: the drawn office stands in for those too.
      const show = office.ready && office.view.ready;
      if (show !== up) { up = show; host.classList.toggle('up', up); }
      if (up) ready(live);
    } catch (e) { end(true, e); }
  }
  const draw = (): void => { cancelAnimationFrame(raf); if (ended || document.hidden) return; last = performance.now(); raf = requestAnimationFrame(frame); };
  const onShow = (): void => { setTime(); draw(); };
  const onLost = (): void => end(true, new Error('the browser took the 3D away'));

  const live: OfficeLive = {
    hangTv() {
      if (tv) return tv;
      tv = el('canvas');
      tv.width = OFFICE_LIVE.tv.w; tv.height = OFFICE_LIVE.tv.h;
      if (!ended) { office.hangTv(); office.tvPicture(tv); }
      return tv;
    },
    tvFrame(now) { if (!ended && tv) office.tvFrame(now); },
    tvStill() { if (ended) return; parts.tvStill(live.hangTv()); office.tvFrame(true); },
    tvDark() { if (!ended) office.tvPicture(null); },
    onEnd(f) { if (ended) f(gaveOut); else ends.push(f); },
    stop: () => end(false),
  };

  document.addEventListener('visibilitychange', onShow);
  canvas.addEventListener('webglcontextlost', onLost);
  // Frames stop in a hidden page: this still notices the screen was left.
  const watch = window.setInterval(() => { if (!canvas.isConnected) end(false); }, OFFICE_LIVE.watchMs);
  const minutes = window.setInterval(setTime, OFFICE_LIVE.clockMs);
  try { fit(); office.setTime(clock()); draw(); } catch (e) { end(true, e); }
  return first;
}
