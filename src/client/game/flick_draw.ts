/**
 * Drawing the flick throw (src/game/flick_throw.ts) on the HUD's overlay canvas, after the stick and the pad: the
 * see-through HIKE circle before the snap (small, in the middle of the d-pad), the start ring while the QB holds the ball, the flick's trail, and for a moment after the throw where it was
 * aimed and where it comes down (short: warm). Colours and sizes are this file's `FLICK_LOOK`.
 */
import { padWordSpot, type PadSwipeConfig } from '../../game/pad_swipe';
import type { Vec } from '../../../engine/src';
import type { Sample } from '../../game/controls';

export const FLICK_LOOK = {
  hikeFill: 'rgba(255,255,255,0.16)',
  hikeRim: 'rgba(255,255,255,0.7)',
  hikeText: 'rgba(255,255,255,0.95)',
  hikeShadow: 'rgba(0,0,0,0.55)',
  hikeFont: '800 12px Inter, system-ui, sans-serif',
  rimPx: 2,
  startRing: 'rgba(255,255,255,0.35)',
  startDash: [5, 5] as number[],
  trail: 'rgba(255,255,255,0.85)',
  trailPx: 3,
  aim: 'rgba(255,255,255,0.7)',
  aimR: 10,
  land: '#ffc83a',
  short: '#ff7a59',
  landR: 7,
  readFont: '700 13px Inter, system-ui, sans-serif',
};

const ctxOf = (c: HTMLCanvasElement): CanvasRenderingContext2D | null => c.getContext('2d');

/** HIKE, see-through and readable, in a circle of radius `r` at `centre`. */
export function drawHike(c: HTMLCanvasElement, centre: Vec, r: number, label: string): void {
  const x = ctxOf(c);
  if (!x) return;
  x.save();
  x.beginPath();
  x.arc(centre.x, centre.y, r, 0, Math.PI * 2);
  x.fillStyle = FLICK_LOOK.hikeFill;
  x.fill();
  x.lineWidth = FLICK_LOOK.rimPx;
  x.strokeStyle = FLICK_LOOK.hikeRim;
  x.stroke();
  x.font = FLICK_LOOK.hikeFont;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.shadowColor = FLICK_LOOK.hikeShadow;
  x.shadowBlur = 4;
  x.fillStyle = FLICK_LOOK.hikeText;
  x.fillText(label, centre.x, centre.y);
  x.restore();
}

/** While the QB holds the ball: a quiet dashed ring where a flick may start. */
export function drawStartRing(c: HTMLCanvasElement, centre: Vec, r: number): void {
  const x = ctxOf(c);
  if (!x) return;
  x.save();
  x.beginPath();
  x.arc(centre.x, centre.y, r, 0, Math.PI * 2);
  x.setLineDash(FLICK_LOOK.startDash);
  x.lineWidth = 1.5;
  x.strokeStyle = FLICK_LOOK.startRing;
  x.stroke();
  x.restore();
}

/** The flick's trail, and the ball speed it would throw now (`mph`, shown by the thumb). */
/** The flick's trail and its words (`flickLabel`: the flick's power and its reach). */
export function drawTrail(c: HTMLCanvasElement, trail: readonly Sample[], label: string | null): void {
  const x = ctxOf(c);
  const last = trail[trail.length - 1];
  if (!x || !last || trail.length < 2) return;
  x.save();
  x.lineCap = 'round';
  x.lineJoin = 'round';
  x.lineWidth = FLICK_LOOK.trailPx;
  x.strokeStyle = FLICK_LOOK.trail;
  x.beginPath();
  trail.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y)));
  x.stroke();
  if (label !== null) {
    x.font = FLICK_LOOK.readFont;
    x.textAlign = 'center';
    x.shadowColor = FLICK_LOOK.hikeShadow;
    x.shadowBlur = 4;
    x.fillStyle = FLICK_LOOK.hikeText;
    x.fillText(label, last.x, last.y - 26);
  }
  x.restore();
}

/** After a throw, fading by `t` (0 just thrown .. 1 gone): the aim ring at the lift, the landing spot, and the throw's numbers. */
export function drawMarks(c: HTMLCanvasElement, aim: Vec, land: Vec, short: boolean, words: string, t: number): void {
  const x = ctxOf(c);
  if (!x || t >= 1) return;
  x.save();
  x.globalAlpha = Math.max(0, 1 - t);
  x.setLineDash([5, 5]);
  x.lineWidth = 1.5;
  x.strokeStyle = FLICK_LOOK.aim;
  x.beginPath();
  x.arc(aim.x, aim.y, FLICK_LOOK.aimR, 0, Math.PI * 2);
  x.stroke();
  x.setLineDash([]);
  x.fillStyle = short ? FLICK_LOOK.short : FLICK_LOOK.land;
  x.beginPath();
  x.arc(land.x, land.y, FLICK_LOOK.landR, 0, Math.PI * 2);
  x.fill();
  x.font = FLICK_LOOK.readFont;
  x.textAlign = 'center';
  x.shadowColor = FLICK_LOOK.hikeShadow;
  x.shadowBlur = 4;
  x.fillStyle = FLICK_LOOK.hikeText;
  x.fillText(words, land.x, land.y - 14);
  x.restore();
}

/** Placing the controls: each one's footprint and its name, the one being dragged brighter. */
export function drawPlacing(c: HTMLCanvasElement, at: Record<string, Vec>, radius: Record<string, number>, labels: Record<string, string>, dragging: string | null): void {
  const x = ctxOf(c);
  if (!x) return;
  x.save();
  for (const id of Object.keys(at)) {
    const p = at[id]!, r = radius[id] ?? 50;
    x.beginPath();
    x.arc(p.x, p.y, r, 0, Math.PI * 2);
    x.fillStyle = id === dragging ? 'rgba(245,198,68,0.28)' : FLICK_LOOK.hikeFill;
    x.fill();
    x.setLineDash(id === dragging ? [] : [6, 5]);
    x.lineWidth = 2;
    x.strokeStyle = id === dragging ? '#f5c644' : FLICK_LOOK.hikeRim;
    x.stroke();
    x.setLineDash([]);
    x.font = FLICK_LOOK.readFont;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.shadowColor = FLICK_LOOK.hikeShadow;
    x.shadowBlur = 4;
    x.fillStyle = FLICK_LOOK.hikeText;
    x.fillText(labels[id] ?? id, p.x, p.y - r - 10);
    x.shadowBlur = 0;
  }
  x.restore();
}

/** The camera dial's look (src/game/camera_dial.ts): a glass ring with ticks round it and a knob where the camera stands. */
export const CAMERA_DIAL_LOOK = {
  fill: 'rgba(255,255,255,0.10)',
  rim: 'rgba(255,255,255,0.55)',
  rimHeld: '#f5c644',
  ticks: 12,
  tickPx: 6,
  knobR: 7,
  knob: 'rgba(255,255,255,0.95)',
  font: '700 11px Inter, system-ui, sans-serif',
  /** The word in the middle, and the dial's alpha with no thumb turning it: lined up, and with the ball live (J, 2026-12-22: "more translucent"). */
  label: 'CAM',
  idleAlpha: 0.4,
  liveAlpha: 0.25,
};

/**
 * The camera dial at `centre`, radius `r`: the knob at the top when the camera is square behind the play, turned with
 * it (`yawDeg`, clockwise on the screen positive). `held`: a thumb is on it.
 */
export function drawCameraDial(c: HTMLCanvasElement, centre: Vec, r: number, yawDeg: number, held: boolean, live = false, look = CAMERA_DIAL_LOOK): void {
  const x = ctxOf(c);
  if (!x) return;
  x.save();
  x.globalAlpha = held ? 1 : live ? look.liveAlpha : look.idleAlpha;
  x.beginPath();
  x.arc(centre.x, centre.y, r, 0, Math.PI * 2);
  x.fillStyle = look.fill;
  x.fill();
  x.lineWidth = FLICK_LOOK.rimPx;
  x.strokeStyle = held ? look.rimHeld : look.rim;
  x.stroke();
  // The ticks turn with the camera, so a turn reads as the dial going round.
  const turn = (yawDeg * Math.PI) / 180;
  x.lineWidth = 1.5;
  x.strokeStyle = look.rim;
  for (let k = 0; k < look.ticks; k++) {
    const a = turn - Math.PI / 2 + (2 * Math.PI * k) / look.ticks;
    x.beginPath();
    x.moveTo(centre.x + Math.cos(a) * (r - look.tickPx), centre.y + Math.sin(a) * (r - look.tickPx));
    x.lineTo(centre.x + Math.cos(a) * r, centre.y + Math.sin(a) * r);
    x.stroke();
  }
  const a = turn - Math.PI / 2, kr = r - look.tickPx - look.knobR - 2;
  x.beginPath();
  x.arc(centre.x + Math.cos(a) * kr, centre.y + Math.sin(a) * kr, look.knobR, 0, Math.PI * 2);
  x.fillStyle = look.knob;
  x.fill();
  x.font = look.font;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.shadowColor = FLICK_LOOK.hikeShadow;
  x.shadowBlur = 4;
  x.fillStyle = FLICK_LOOK.hikeText;
  x.fillText(look.label, centre.x, centre.y);
  x.restore();
}

/** The seconds the camera's turn holds after the snap (src/game/presnap_camera.ts): the number to scroll, arrows over and under it. */
export function drawHoldDial(c: HTMLCanvasElement, centre: Vec, r: number, seconds: number, unit: string, held: boolean, look = CAMERA_DIAL_LOOK): void {
  const x = ctxOf(c);
  if (!x) return;
  x.save();
  x.beginPath();
  x.arc(centre.x, centre.y, r, 0, Math.PI * 2);
  x.fillStyle = 'rgba(12,16,24,0.72)';
  x.fill();
  x.lineWidth = FLICK_LOOK.rimPx;
  x.strokeStyle = held ? look.rimHeld : look.rim;
  x.stroke();
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillStyle = FLICK_LOOK.hikeText;
  x.font = '800 20px Inter, system-ui, sans-serif';
  x.fillText(String(seconds), centre.x, centre.y - 2);
  x.font = '600 9px Inter, system-ui, sans-serif';
  x.fillText(unit, centre.x, centre.y + 12);
  // The two arrows, outside the circle: it scrolls.
  x.strokeStyle = held ? look.rimHeld : look.rim;
  x.lineWidth = 2;
  for (const way of [-1, 1]) {
    const tip = centre.y + way * (r + 9);
    x.beginPath();
    x.moveTo(centre.x - 7, tip - way * 5);
    x.lineTo(centre.x, tip);
    x.lineTo(centre.x + 7, tip - way * 5);
    x.stroke();
  }
  x.restore();
}

/** What each way of the d-pad calls before the snap (src/game/pad_swipe.ts `labels`, clockwise from the right), round its edge. */
export function drawPadCalls(c: HTMLCanvasElement, centre: Vec, words: readonly string[], look: PadSwipeConfig): void {
  const x = ctxOf(c);
  if (!x) return;
  x.save();
  x.font = '700 10px Inter, system-ui, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.shadowColor = FLICK_LOOK.hikeShadow;
  x.shadowBlur = 4;
  x.fillStyle = FLICK_LOOK.hikeText;
  words.forEach((text, i) => {
    const at = padWordSpot(i, centre, { w: c.clientWidth, h: c.clientHeight }, x.measureText(text).width, look);
    x.fillText(text, at.x, at.y);
  });
  x.restore();
}
