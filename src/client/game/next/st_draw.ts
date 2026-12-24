/** The star tags (lane ST): who to watch before the snap, drawn as text on the overlay. */
import { placeTags, STAR_TAG } from '../../../game/next/st';

/** One tag per star, over his head (`x`, `y`: css px). */
export function drawStarTags(c: HTMLCanvasElement, tags: readonly { x: number; y: number; lines: string[] }[], look = STAR_TAG): void {
  const x = tags.length ? c.getContext('2d') : null;
  if (!x) return;
  x.save();
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const font = (row: number): string => (row === 0 ? look.font : look.beatFont);
  const sized = tags.map((t) => ({ ...t, w: Math.max(...t.lines.map((l, i) => { x.font = font(i); return x.measureText(l).width; })) + 2 * look.padX, h: t.lines.length * look.rowPx + 2 * look.padY }));
  for (const b of placeTags(sized, c.clientWidth || Infinity, look)) {
    x.fillStyle = look.back;
    x.strokeStyle = look.edge;
    x.lineWidth = 1;
    x.beginPath();
    if (typeof x.roundRect === 'function') x.roundRect(b.x, b.y, b.w, b.h, 5);
    else x.rect(b.x, b.y, b.w, b.h);
    x.fill();
    x.stroke();
    b.lines.forEach((l, i) => {
      x.font = font(i);
      x.fillStyle = i === 0 ? look.text : look.beat;
      x.fillText(l, b.x + b.w / 2, b.y + look.padY + look.rowPx * (i + 0.5));
    });
  }
  x.restore();
}
