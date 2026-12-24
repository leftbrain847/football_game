/** The star tags (lane ST): who to watch before the snap, drawn as text on the overlay. */
import { placeTags, STAR_TAG } from '../../../game/next/st';

/** One tag per star, over his head or under his feet (`x`, `y`: css px), with a line to him when it had to move. */
export function drawStarTags(c: HTMLCanvasElement, tags: readonly { x: number; y: number; lines: string[]; below: boolean; edge: boolean }[], look = STAR_TAG): void {
  const x = tags.length ? c.getContext('2d') : null;
  if (!x) return;
  x.save();
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const font = (row: number): string => (row === 0 ? look.font : look.beatFont);
  const sized = tags.map((t) => ({ ...t, w: Math.max(...t.lines.map((l, i) => { x.font = font(i); return x.measureText(l).width; })) + 2 * look.padX, h: t.lines.length * look.rowPx + 2 * look.padY }));
  for (const b of placeTags(sized, c.clientWidth || Infinity, look, c.clientHeight || Infinity)) {
    const from = { x: Math.max(b.x + 6, Math.min(b.at.x, b.x + b.w - 6)), y: b.below ? b.y : b.y + b.h };
    // A man off the screen has his arrow, no line.
    if (!b.edge && Math.abs(from.x - b.at.x) + Math.abs(from.y - b.at.y) > look.gapPx) {
      x.strokeStyle = look.line;
      x.lineWidth = 1.5;
      x.beginPath();
      x.moveTo(from.x, from.y);
      x.lineTo(b.at.x, b.at.y);
      x.stroke();
    }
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
