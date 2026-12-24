/** Rain and snow drawn over the field on the screen's 2D overlay (lane WX; src/game/next/wx_weather.ts says where every drop is). */
import { dropAt, dropCount, PRECIP, slantOf, type GameSky } from '../../../game/next/wx_weather';

/** Draw this moment's rain or snow (`t` seconds). Nothing for any other sky. `light`: a light board, so the drops are dark. */
export function drawPrecip(overlay: HTMLCanvasElement, sky: GameSky, offense: 0 | 1, t: number, light: boolean): void {
  if (sky.sky !== 'rain' && sky.sky !== 'snow') return;
  const x = overlay.getContext('2d'), w = overlay.clientWidth, h = overlay.clientHeight;
  if (!x || w <= 0 || h <= 0) return;
  const slant = slantOf(sky, offense), layers = PRECIP[sky.sky], ink = light ? PRECIP.onLight : PRECIP.onDark;
  x.save();
  x.strokeStyle = x.fillStyle = ink;
  x.lineCap = 'round';
  layers.forEach((l, k) => {
    x.globalAlpha = l.alpha;
    x.lineWidth = l.width;
    // One path a layer: a few draw calls a frame, whatever the count.
    x.beginPath();
    for (let i = 0, n = dropCount(l, sky.strength, w, h); i < n; i++) {
      const p = dropAt(l, k, i, t, w, h, slant);
      if (l.length > 0) {
        x.moveTo(p.x, p.y);
        x.lineTo(p.x - l.length * slant, p.y - l.length);
      } else {
        x.moveTo(p.x + l.width, p.y);
        x.arc(p.x, p.y, l.width, 0, Math.PI * 2);
      }
    }
    if (l.length > 0) x.stroke();
    else x.fill();
  });
  x.restore();
}
