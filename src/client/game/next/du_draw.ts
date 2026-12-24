/** Your defender's cues on the overlay canvas (src/game/next/du_pad.ts): the blocker's hands and lean, and the d-pad's middle word. */
import type { DuBallCue, DuRushCue, Vec } from '../../../../engine/src';

export const DU_LOOK = {
  /** The ring round the blocker's hands: from `farPx` out down to `nearPx` over the last `leadMs`. */
  leadMs: 480,
  farPx: 34,
  nearPx: 13,
  /** How long past the best moment it still shows, and the timing from which it reads as "now". */
  lateMs: 120,
  nowAt: 0.6,
  ring: 'rgba(255,255,255,0.85)',
  now: '#f5c644',
  dim: 0.3,
  shadow: 'rgba(0,0,0,0.6)',
  /** From this much lean the open side is marked. */
  leanAt: 0.35,
  font: '800 12px system-ui, sans-serif',
  text: 'rgba(255,255,255,0.95)',
};

/** Ring radius and strength for a cue: `null` when there is nothing to show yet. */
export function duRing(cue: Pick<DuRushCue, 'bestInMs' | 'timing'>, look = DU_LOOK): { r: number; now: boolean } | null {
  if (cue.bestInMs > look.leadMs || cue.bestInMs < -look.lateMs) return null;
  const t = Math.min(1, Math.max(0, cue.bestInMs / look.leadMs));
  return { r: look.nearPx + (look.farPx - look.nearPx) * t, now: cue.timing >= look.nowAt };
}

/** `at`: the blocker's hands on the screen; `aside`: a point one yard along `cue.across` from him (which way + lean is). */
export function drawDuCue(c: HTMLCanvasElement, at: Vec, aside: Vec, cue: Omit<DuRushCue, 'blockerId' | 'across'>, look = DU_LOOK): void {
  const x = c.getContext('2d');
  if (!x) return;
  x.save();
  x.globalAlpha = cue.ready ? 1 : look.dim;
  x.shadowColor = look.shadow;
  x.shadowBlur = 4;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  const ring = duRing(cue, look);
  // Where to be when it closes.
  x.strokeStyle = look.ring;
  x.lineWidth = 1;
  x.beginPath();
  x.arc(at.x, at.y, look.nearPx, 0, Math.PI * 2);
  x.stroke();
  if (ring) {
    x.strokeStyle = ring.now ? look.now : look.ring;
    x.lineWidth = ring.now ? 4 : 2;
    x.beginPath();
    x.arc(at.x, at.y, ring.r, 0, Math.PI * 2);
    x.stroke();
  }
  // He leans one way: chevrons on the other, the open side.
  if (Math.abs(cue.lean) >= look.leanAt) {
    const len = Math.hypot(aside.x - at.x, aside.y - at.y) || 1;
    const s = -Math.sign(cue.lean), ux = ((aside.x - at.x) / len) * s, uy = ((aside.y - at.y) / len) * s;
    x.strokeStyle = look.now;
    x.lineWidth = 3;
    for (const k of Math.abs(cue.lean) > 0.8 ? [0, 8] : [0]) {
      const tx = at.x + ux * (look.farPx + 8 + k), ty = at.y + uy * (look.farPx + 8 + k);
      x.beginPath();
      x.moveTo(tx - ux * 7 - uy * 7, ty - uy * 7 + ux * 7);
      x.lineTo(tx, ty);
      x.lineTo(tx - ux * 7 + uy * 7, ty - uy * 7 - ux * 7);
      x.stroke();
    }
  }
  // Sat down against the bull: a bar under him (go round him).
  if (cue.anchored) {
    x.strokeStyle = look.now;
    x.lineWidth = 4;
    x.beginPath();
    x.moveTo(at.x - 14, at.y + look.farPx);
    x.lineTo(at.x + 14, at.y + look.farPx);
    x.stroke();
  }
  x.restore();
}

/** The same ring where the ball comes down, or on the man you can hit: press as it closes. */
export function drawDuBall(c: HTMLCanvasElement, at: Vec, cue: Pick<DuBallCue, 'bestInMs' | 'timing'>, look = DU_LOOK): void {
  if (duRing(cue, look)) drawDuCue(c, at, at, { ...cue, lean: 0, anchored: false, ready: true }, look);
}

/** What a tap on the d-pad does now, in its middle. */
export function drawDuTap(c: HTMLCanvasElement, centre: Vec, word: string, look = DU_LOOK): void {
  const x = c.getContext('2d');
  if (!x || !word) return;
  x.save();
  x.font = look.font;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.shadowColor = look.shadow;
  x.shadowBlur = 4;
  x.fillStyle = look.text;
  x.fillText(word, centre.x, centre.y);
  x.restore();
}
