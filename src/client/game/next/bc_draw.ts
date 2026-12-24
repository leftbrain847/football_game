/** The balance gauge (lane BC): round your runner and round the stick, how close he is to his feet and which way to push. */
import type { Vec } from '../../../../engine/src';
import { gaugeColor, gaugeSpan, type GaugeLook } from '../../../game/next/bc';

/** One gauge: an arc that fills with `balance`, centred on the way he is lurching (`toward`, screen terms, y up), and an arrow that way. */
export function drawBalance(c: HTMLCanvasElement, centre: Vec, r: number, toward: Vec, balance: number, look: GaugeLook): void {
  const x = c.getContext('2d');
  if (!x) return;
  const a = Math.atan2(-toward.y, toward.x), span = gaugeSpan(balance), color = gaugeColor(balance, look);
  x.save();
  x.lineCap = 'round';
  x.lineWidth = look.widthPx + 2;
  x.strokeStyle = look.back;
  x.beginPath();
  x.arc(centre.x, centre.y, r, 0, Math.PI * 2);
  x.stroke();
  x.lineWidth = look.widthPx;
  x.strokeStyle = color;
  x.beginPath();
  x.arc(centre.x, centre.y, r, a - span, a + span);
  x.stroke();
  // The arrow, outside the arc.
  x.translate(centre.x + Math.cos(a) * (r + look.arrowPx), centre.y + Math.sin(a) * (r + look.arrowPx));
  x.rotate(a);
  x.fillStyle = color;
  x.beginPath();
  x.moveTo(look.arrowPx * 0.7, 0);
  x.lineTo(-look.arrowPx * 0.3, look.arrowPx * 0.6);
  x.lineTo(-look.arrowPx * 0.3, -look.arrowPx * 0.6);
  x.closePath();
  x.fill();
  x.restore();
}
