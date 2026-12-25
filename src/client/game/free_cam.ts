/**
 * The free camera's hands (pure part: src/game/free_cam.ts): one finger or the mouse drags the view round, two fingers
 * or the wheel zoom, a double tap puts the TV shot back. Arrow keys turn and tilt, + and − zoom, 0 resets.
 * `enabled` gates everything, so a screen that also plays (the game screen) only hands the canvas over while watching.
 */
import { DEFAULT_FREE_CAM, FREE_CAM_HOME, freeCamDrag, freeCamMoved, freeCamShot, freeCamTurn, freeCamWheel, freeCamZoom, type CamShot, type FreeCam, type FreeCamConfig } from '../../game/free_cam';

export const FREE_CAM_WORDS = { reset: 'TV view', zoomIn: 'Zoom in', zoomOut: 'Zoom out', hint: 'Drag to look around · pinch or scroll to zoom' };

export interface FreeCamHands {
  /** The rig's shot as the player has turned it. */
  shot<S extends CamShot>(shot: S): S;
  readonly moved: boolean;
  readonly state: FreeCam;
  set(c: FreeCam): void;
  reset(): void;
  zoomStep(dir: 1 | -1): void;
  /** A key press; true when it was the camera's. */
  key(e: KeyboardEvent): boolean;
  dispose(): void;
}

export interface FreeCamOptions {
  cfg?: FreeCamConfig;
  /** Off: no gesture is read (default: always on). */
  enabled?: () => boolean;
  /** Called whenever the view changes (to show or hide a reset button). */
  onChange?: (c: FreeCam) => void;
  /** Presses the camera leaves alone (on a button). */
  skip?: (e: Event) => boolean;
  /** A tap (a press that hardly moved), before the double-tap rule; true: it was used, so it is no half of a double tap. */
  onTap?: () => boolean;
  /** A double tap within this many ms and px resets. */
  doubleTapMs?: number;
  doubleTapPx?: number;
}

export function freeCamHands(target: HTMLElement, o: FreeCamOptions = {}): FreeCamHands {
  const cfg = o.cfg ?? DEFAULT_FREE_CAM, on = o.enabled ?? (() => true);
  const tapMs = o.doubleTapMs ?? 300, tapPx = o.doubleTapPx ?? 24;
  let cam: FreeCam = FREE_CAM_HOME;
  const pts = new Map<number, { x: number; y: number }>();
  let spread = 0, movedPx = 0, downAt = 0, lastTap: { t: number; x: number; y: number } | null = null;
  const put = (c: FreeCam): void => {
    if (c === cam) return;
    cam = c;
    o.onChange?.(cam);
  };
  const spreadNow = (): number => {
    const [a, b] = [...pts.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const down = (e: PointerEvent): void => {
    if (!on() || o.skip?.(e)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { target.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer has no capture */ }
    if (pts.size === 1) { movedPx = 0; downAt = e.timeStamp; }
    spread = spreadNow();
  };
  const move = (e: PointerEvent): void => {
    const p = pts.get(e.pointerId);
    if (!p || !on()) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 1) {
      movedPx += Math.abs(dx) + Math.abs(dy);
      put(freeCamDrag(cam, dx, dy, cfg));
    } else if (pts.size === 2) {
      const s = spreadNow();
      if (spread > 0 && s > 0) put(freeCamZoom(cam, s / spread, cfg));
      spread = s;
    }
    e.preventDefault();
  };
  const up = (e: PointerEvent): void => {
    if (!pts.delete(e.pointerId)) return;
    spread = spreadNow();
    if (pts.size > 0 || !on() || e.type === 'pointercancel') return;
    // A tap (hardly moved, short): the second one close by resets.
    if (movedPx > tapPx / 2 || e.timeStamp - downAt > tapMs) { lastTap = null; return; }
    if (o.onTap?.()) { lastTap = null; return; }
    if (lastTap && e.timeStamp - lastTap.t <= tapMs && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) <= tapPx) {
      lastTap = null;
      put(FREE_CAM_HOME);
    } else lastTap = { t: e.timeStamp, x: e.clientX, y: e.clientY };
  };
  const wheel = (e: WheelEvent): void => {
    if (!on()) return;
    e.preventDefault();
    put(freeCamWheel(cam, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, cfg));
  };
  target.addEventListener('pointerdown', down);
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', up);
  target.addEventListener('pointercancel', up);
  target.addEventListener('wheel', wheel, { passive: false });
  return {
    shot: (s) => freeCamShot(s, cam, cfg),
    get moved() { return freeCamMoved(cam); },
    get state() { return cam; },
    set: put,
    reset: () => put(FREE_CAM_HOME),
    zoomStep: (dir) => put(freeCamZoom(cam, dir > 0 ? cfg.stepZoom : 1 / cfg.stepZoom, cfg)),
    key(e) {
      if (!on() || e.ctrlKey || e.metaKey || e.altKey) return false;
      const k = e.key;
      if (k === 'ArrowLeft') put(freeCamTurn(cam, -cfg.stepDeg, 0));
      else if (k === 'ArrowRight') put(freeCamTurn(cam, cfg.stepDeg, 0));
      else if (k === 'ArrowUp') put(freeCamTurn(cam, 0, cfg.stepDeg / 2));
      else if (k === 'ArrowDown') put(freeCamTurn(cam, 0, -cfg.stepDeg / 2));
      else if (k === '+' || k === '=') put(freeCamZoom(cam, cfg.stepZoom, cfg));
      else if (k === '-' || k === '_') put(freeCamZoom(cam, 1 / cfg.stepZoom, cfg));
      else if (k === '0') put(FREE_CAM_HOME);
      else return false;
      e.preventDefault();
      return true;
    },
    dispose() {
      target.removeEventListener('pointerdown', down);
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      target.removeEventListener('wheel', wheel);
      pts.clear();
    },
  };
}
