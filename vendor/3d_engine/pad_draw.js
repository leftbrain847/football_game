/**
 * Drawing the flick pad and the stick on a 2D canvas (football_game's HUD look, ported via Undercover's pad_draw.js):
 * glass with a top-to-bottom tint, a fine grain, a glare band, a shaded lower edge and a lit rim. Arms that can act
 * show their word inside the arm (armWords); the rest dim. The fired arm lights with a streak and its word shows over
 * the pad. Plain canvas calls, no three.js; the grain needs a document or OffscreenCanvas and is skipped without one.
 *
 *   drawPad(ctx, spots.pad, { ready: armReady(t, arms), words: armWords(t, arms, WORDS), lit: padLitAt(last, now), word: padWordAt(w, now), arms });
 *   drawStick(ctx, spots.stick, knob);
 */
import { FLICK_PAD, PAD_ARMS, PAD_STICK_LOOK } from './flick_pad.js';

const grains = new WeakMap(); // ctx -> Map(alpha -> pattern or null): a fixed-hash grain tile, made once per context and alpha

function grainOf(x, alpha) {
  const byAlpha = grains.get(x) ?? new Map();
  grains.set(x, byAlpha);
  if (byAlpha.has(alpha)) return byAlpha.get(alpha);
  let t = null;
  const doc = x.canvas?.ownerDocument;
  if (doc?.createElement) { t = doc.createElement('canvas'); t.width = t.height = 64; }
  else if (typeof OffscreenCanvas !== 'undefined') t = new OffscreenCanvas(64, 64);
  const g = t?.getContext?.('2d');
  if (!g || !x.createPattern) { byAlpha.set(alpha, null); return null; }
  const img = g.createImageData(64, 64);
  for (let i = 0; i < 64 * 64; i++) {
    const h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = Math.round(((h >>> 16) & 255) * alpha);
  }
  g.putImageData(img, 0, 0);
  const p = x.createPattern(t, 'repeat');
  byAlpha.set(alpha, p);
  return p;
}

/** A glass body inside `trace` (a path builder), L its half-size. */
export function drawGlass(x, trace, L, tint, c = FLICK_PAD) {
  const C = c.colors;
  trace();
  const body = x.createLinearGradient(0, -L, 0, L); body.addColorStop(0, tint.top); body.addColorStop(1, tint.bottom);
  x.fillStyle = body; x.fill();
  x.save(); x.clip();
  const gr = grainOf(x, c.grainAlpha); if (gr) { x.fillStyle = gr; x.fillRect(-L, -L, 2 * L, 2 * L); }
  const glare = x.createLinearGradient(-L, -L, L * 0.2, L * 0.2);
  glare.addColorStop(0, 'rgba(255,255,255,0)'); glare.addColorStop(0.42, C.glare); glare.addColorStop(0.55, 'rgba(255,255,255,0.04)'); glare.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = glare; x.fillRect(-L * 1.5, -L * 1.5, 3 * L, 3 * L);
  const shade = x.createLinearGradient(0, 0, 0, L); shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, C.edgeShade);
  x.fillStyle = shade; x.fillRect(-L * 1.5, 0, 3 * L, 1.5 * L);
  x.restore();
  trace(); x.lineWidth = 1; x.strokeStyle = tint.rim; x.stroke();
}

function crossPath(x, L, B, r) {
  const pts = [[-B, -L], [B, -L], [B, -B], [L, -B], [L, B], [B, B], [B, L], [-B, L], [-B, B], [-L, B], [-L, -B], [-B, -B]];
  const outer = new Set([0, 1, 3, 4, 6, 7, 9, 10]), n = pts.length;
  x.beginPath();
  x.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
  for (let i = 0; i < n; i++) { const [px, py] = pts[i], [nx, ny] = pts[(i + 1) % n]; x.arcTo(px, py, (px + nx) / 2, (py + ny) / 2, outer.has(i) ? r : r * 0.6); }
  x.closePath();
}

/** The angle an arm points (radians on screen, y down). */
export const armAngle = (a) => Math.atan2(a.to[1] - a.from[1], a.to[0] - a.from[0]);

/** Where an arm's word sits: past its chevron, along the arm, `armWordAt` px out; one point per line (a two-word word stacks). */
export function armWordSpots(a, word, c = FLICK_PAD) {
  const ang = armAngle(a), ux = Math.cos(ang), uy = Math.sin(ang), lines = String(word).split(' ');
  return lines.map((t, i) => ({ text: t, x: ux * c.armWordAt, y: uy * c.armWordAt + (i - (lines.length - 1) / 2) * c.armLinePx }));
}

/**
 * The pad at `centre`. ready: { arm: truthy } where the arm can act (the rest dim; all dim when none can). lit: { arm, t }
 * the arm that just fired; word: the fired word over the pad (or null); words: { arm: word } drawn inside those arms;
 * labels: every arm's label beside it (a help card); arms: the game's padArms. It draws whatever `words` it is given:
 * pass armWords(...), which leaves out arms that can't act.
 */
export function drawPad(x, centre, { ready = {}, lit = null, word = null, labels = false, words = null, alpha = 1, arms = PAD_ARMS } = {}, c = FLICK_PAD) {
  const C = c.colors, L = c.outerR + 4, B = c.barHalfW, any = arms.some((a) => ready[a.arm]);
  x.save(); x.translate(centre.x, centre.y);
  x.globalAlpha = alpha * (any || lit ? 1 : c.dimAlpha);
  drawGlass(x, () => crossPath(x, L, B, c.cornerPx), L, { top: C.glassTop, bottom: C.glassBottom, rim: C.rim }, c);
  x.lineCap = 'round'; x.lineJoin = 'round';
  const chevron = (tx, ty, ang, size) => { x.beginPath(); x.moveTo(tx - size * Math.cos(ang - 0.8), ty - size * Math.sin(ang - 0.8)); x.lineTo(tx, ty); x.lineTo(tx - size * Math.cos(ang + 0.8), ty - size * Math.sin(ang + 0.8)); x.stroke(); };
  const fired = lit && arms.find((a) => a.arm === lit.arm);
  if (fired) {
    const ang = armAngle(fired), fade = Math.max(0, 1 - lit.t), end = L + c.streakPx, root = B * 0.4;
    const ux = Math.cos(ang), uy = Math.sin(ang), px = -uy, py = ux, w0 = c.streakWidthPx / 2;
    const g = x.createLinearGradient(ux * root, uy * root, ux * end, uy * end); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.35, C.streak); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.save(); x.globalAlpha *= fade; x.fillStyle = g; x.shadowColor = C.glow; x.shadowBlur = c.litGlowPx;
    x.beginPath(); x.moveTo(ux * root + px * w0, uy * root + py * w0); x.lineTo(ux * end, uy * end); x.lineTo(ux * root - px * w0, uy * root - py * w0); x.closePath(); x.fill(); x.restore();
  }
  for (const a of arms) {
    const on = lit?.arm === a.arm, ang = armAngle(a);
    const size = c.chevronPx * (a.glyph === 'diagonal' ? c.diagonalScale : 1) * (on ? c.litScale : 1);
    x.save();
    if (!on && !ready[a.arm] && any) x.globalAlpha *= c.dimAlpha; // this arm has nothing to do
    x.strokeStyle = on ? C.lit : a.glyph === 'diagonal' ? C.diagonal : C.short; x.lineWidth = on ? 3.5 : 2;
    x.shadowColor = on ? C.glow : C.shadow; x.shadowBlur = on ? c.litGlowPx : 2;
    chevron(a.to[0], a.to[1], ang, size);
    if (a.glyph === 'back') { // out and back: a small return tick behind the chevron
      const ux = Math.cos(ang), uy = Math.sin(ang), bx = a.to[0] - ux * (c.backGapPx + size), by = a.to[1] - uy * (c.backGapPx + size);
      chevron(bx, by, ang + Math.PI, size * c.backTickScale);
    }
    x.restore();
    if (words?.[a.arm]) {
      x.save(); x.fillStyle = C.text; x.font = c.armFont; x.shadowColor = C.shadow; x.shadowBlur = 2; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (const s of armWordSpots(a, words[a.arm], c)) x.fillText(s.text, s.x, s.y);
      x.restore();
    }
    if (labels) {
      x.save(); x.fillStyle = C.text; x.font = c.font; x.shadowColor = C.shadow; x.shadowBlur = 3; x.textBaseline = 'middle';
      const ux = Math.cos(ang), uy = Math.sin(ang), d = L + 10;
      x.textAlign = ux > 0.5 ? 'left' : ux < -0.5 ? 'right' : 'center';
      x.fillText(a.label, ux * d, uy * (d + 2)); x.restore();
    }
  }
  if (word) { x.shadowColor = C.shadow; x.shadowBlur = 4; x.fillStyle = C.text; x.font = c.font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(word, 0, -L - 14); }
  x.restore();
}

/** The steering stick at `centre`: a glass disc and a lighter glass knob (knob: {x, y} px from centre while held, or null). */
export function drawStick(x, centre, knob, { label = null, alpha = 1 } = {}, s = PAD_STICK_LOOK, c = FLICK_PAD) {
  const R = s.radiusPx, C = c.colors;
  x.save(); x.translate(centre.x, centre.y); x.globalAlpha = alpha;
  const disc = (r) => () => { x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); };
  drawGlass(x, disc(R), R, { top: C.glassTop, bottom: C.glassBottom, rim: C.rim }, c);
  x.save(); if (knob) x.translate(knob.x, knob.y);
  drawGlass(x, disc(s.knobR), s.knobR, knob ? s.knobHeld : s.knob, c);
  x.restore();
  const label2 = label ?? s.label;
  if (label2) { x.fillStyle = C.text; x.font = c.font; x.textAlign = 'center'; x.shadowColor = C.shadow; x.shadowBlur = 3; x.fillText(label2, 0, R + 16); }
  x.restore();
}
