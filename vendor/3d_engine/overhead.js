// Things over people's heads: a marker that fills as someone works out who you are (then flips to an alarm mark), and
// speech bubbles for talk you overhear. Sprites that keep their size on screen within limits, from small canvases with
// system fonts; pooled, redrawn only when what they show changes.
//
//   const marks = createOverheadMarks(); scene.add(marks.group);
//   marks.update([{ id, x, y, z, fill: 0.4, state: 'wary' | 'challenge' | 'alarm' | 'search' | 'sleep' | 'talk' }], camera);
//   const talk = createSpeechBubbles(); scene.add(talk.group);
//   talk.say(id, 'Key is on the jailer.', { seconds: 4 }); talk.update(dt, (id) => headPlace(id) /* {x,y,z} | null */, camera);
import * as THREE from 'three';

export const OVERHEAD = {
  up: 0.42, // m over the head point given
  mark: { px: 96, size: 0.42, hold: 6, /* m: nearer than this it keeps the screen size it has there, so someone at your side never fills the picture */ near: 5, grow: 0.055, max: 1.5, steps: 24, ring: '#1d140d', glyphs: { wary: '?', challenge: '?', alarm: '!', search: '…', sleep: 'z', talk: '"', target: '▼' },
    colors: { wary: '#f2d04a', challenge: '#f08a2c', alarm: '#e23a2a', search: '#e8862e', sleep: '#9fb4d8', talk: '#f4ead2', target: '#e5483a' } },
  bubble: { widest: 0.6, edgeGap: 0.04, /* widest: share of the screen */ max: 3, px: 512, font: 30, line: 38, pad: 20, width: 2.6, near: 6, grow: 0.09, maxScale: 1.7, fade: 0.35, bg: 'rgba(250,244,228,.95)', ink: '#2a1d14', edge: '#8a6a3a', family: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' },
};
const canvasOf = (w, h) => { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
/** A sprite's size at a distance: true to scale near, then growing so it stays readable. */
export const overheadScale = (dist, C = OVERHEAD.mark) => Math.min(C.max ?? C.maxScale, 1 + Math.max(0, dist - C.near) * C.grow);
/** The size a mark is drawn at: overheadScale, but nearer than C.hold it stops growing on screen. Pure. */
export const markScale = (dist, C = OVERHEAD.mark) => (C.hold && dist < C.hold ? overheadScale(C.hold, C) * Math.max(0, dist) / C.hold : overheadScale(dist, C));

export function createOverheadMarks(C = OVERHEAD) {
  const group = new THREE.Group(); group.name = 'overhead_marks'; const M = C.mark, live = new Map(), texs = new Map();
  const texture = (state, step) => {
    const k = `${state}|${step}`; if (texs.has(k)) return texs.get(k); const c = canvasOf(M.px, M.px); if (!c) return null; const x = c.getContext('2d'), r = M.px / 2, col = M.colors[state] ?? M.colors.wary;
    x.beginPath(); x.arc(r, r, r - 6, 0, 7); x.fillStyle = 'rgba(29,20,13,.72)'; x.fill();
    if (state !== 'sleep' && state !== 'talk') { x.save(); x.beginPath(); x.arc(r, r, r - 10, 0, 7); x.clip(); const h = (M.px - 20) * (step / M.steps); x.fillStyle = col; x.fillRect(0, M.px - 10 - h, M.px, h); x.restore(); }
    x.beginPath(); x.arc(r, r, r - 6, 0, 7); x.lineWidth = 5; x.strokeStyle = col; x.stroke();
    x.font = `800 ${M.px * 0.6}px ${C.bubble.family}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 7; x.strokeStyle = M.ring; x.lineJoin = 'round'; const g = M.glyphs[state] ?? '?'; x.strokeText(g, r, r + 3); x.fillStyle = '#fff8e6'; x.fillText(g, r, r + 3);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texs.set(k, t); return t;
  };
  const v = new THREE.Vector3(); let clock = 0;
  return {
    group, get shown() { return live.size; },
    update(list, camera, dt = 1 / 60) {
      clock += dt; const seen = new Set();
      for (const m of list) {
        seen.add(m.id); let s = live.get(m.id); if (!s) { s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false })); s.renderOrder = 20; group.add(s); live.set(m.id, s); s.userData.pop = clock; s.userData.state = m.state; }
        if (s.userData.state !== m.state) { s.userData.state = m.state; s.userData.pop = clock; }
        const key = `${m.state}|${m.fill == null ? M.steps : Math.round(Math.min(1, m.fill) * M.steps)}`; if (s.userData.key !== key) { s.userData.key = key; const [st, n] = key.split('|'); s.material.map = texture(st, +n); s.material.needsUpdate = true; }
        s.position.set(m.x, m.y + C.up, m.z); const pop = 1 + 0.5 * Math.max(0, 1 - (clock - s.userData.pop) / 0.25); // a small bounce when it appears or changes
        s.scale.setScalar(M.size * markScale(v.copy(s.position).distanceTo(camera.position), M) * pop);
      }
      for (const [id, s] of live) if (!seen.has(id)) { group.remove(s); s.material.dispose(); live.delete(id); }
    },
    dispose() { group.removeFromParent(); for (const s of live.values()) s.material.dispose(); for (const t of texs.values()) t?.dispose(); live.clear(); texs.clear(); },
  };
}

/** Break text into lines no wider than max (measure: a string's width). Pure. */
export function wrapWords(text, max, measure) {
  const out = []; let line = '';
  for (const w of String(text).split(/\s+/)) { const t = line ? `${line} ${w}` : w; if (line && measure(t) > max) { out.push(line); line = w; } else line = t; }
  if (line) out.push(line); return out;
}

/** Where along a bubble (0..1) its speaker sits, so a bubble half as wide as `half` (screen units, -1..1) stays on screen. Pure. */
export function keepOnScreen(x, half, gap = 0.04) { const c = Math.max(-1 + gap + half, Math.min(1 - gap - half, x)); return Math.max(-0.5, Math.min(1.5, 0.5 + (x - c) / (2 * half))); } // past 0 or 1 the speaker is at the very edge: the bubble stays whole and he is just outside it

export function createSpeechBubbles(C = OVERHEAD) {
  const group = new THREE.Group(); group.name = 'speech_bubbles'; const B = C.bubble, live = new Map(), v = new THREE.Vector3();
  function draw(text) {
    const probe = canvasOf(8, 8); if (!probe) return { tex: null, w: 1, h: 0.4 };
    const m = probe.getContext('2d'); m.font = `600 ${B.font}px ${B.family}`; const lines = wrapWords(text, B.px - 2 * B.pad, (t) => m.measureText(t).width), tw = Math.max(...lines.map((l) => m.measureText(l).width));
    const w = Math.ceil(tw + 2 * B.pad), h = Math.ceil(lines.length * B.line + 1.4 * B.pad), c = canvasOf(w, h + 18), x = c.getContext('2d');
    x.fillStyle = B.bg; x.strokeStyle = B.edge; x.lineWidth = 3; x.beginPath(); const r = 16, q = 2; x.moveTo(q + r, q); x.arcTo(w - q, q, w - q, h - q, r); x.arcTo(w - q, h - q, q, h - q, r); x.lineTo(w / 2 + 14, h - q); x.lineTo(w / 2, h + 14); x.lineTo(w / 2 - 14, h - q); x.arcTo(q, h - q, q, q, r); x.arcTo(q, q, w - q, q, r); x.closePath(); x.fill(); x.stroke();
    x.font = `600 ${B.font}px ${B.family}`; x.fillStyle = B.ink; x.textBaseline = 'middle'; lines.forEach((l, i) => x.fillText(l, B.pad, B.pad * 0.7 + B.line * (i + 0.5)));
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return { tex, w: (w / B.px) * B.width, h: ((h + 18) / B.px) * B.width };
  }
  const drop = (id) => { const b = live.get(id); if (!b) return; group.remove(b.s); b.s.material.map?.dispose(); b.s.material.dispose(); live.delete(id); };
  return {
    group, get live() { return [...live.keys()]; },
    say(id, text, { seconds = 4 } = {}) {
      drop(id); while (live.size >= B.max) drop(live.keys().next().value);
      const d = draw(text), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: d.tex, transparent: true, depthTest: false, depthWrite: false })); s.center.set(0.5, 0); s.renderOrder = 21; group.add(s); live.set(id, { s, t: 0, seconds, w: d.w, h: d.h, text });
    },
    /** at(id) -> { x, y, z } of the speaker's head, or null when he can't be heard any more. */
    update(dt, at, camera) {
      for (const [id, b] of live) {
        b.t += dt; const p = at(id); if (!p || b.t >= b.seconds) { drop(id); continue; }
        b.s.position.set(p.x, p.y + C.up, p.z); const far = v.copy(b.s.position).distanceTo(camera.position), wide = 2 * far * Math.tan(((camera.fov ?? 50) * Math.PI) / 360) * (camera.aspect ?? 1), k = Math.min(overheadScale(far, B), (B.widest * wide) / b.w); b.s.scale.set(b.w * k, b.h * k, 1);
        const x = v.project(camera).x, half = (b.w * k) / wide; b.s.center.set(v.z < 1 && Math.abs(x) < 1.3 ? keepOnScreen(x, half, B.edgeGap) : 0.5, 0);
        b.s.material.opacity = Math.min(1, b.t / B.fade, (b.seconds - b.t) / B.fade);
      }
    },
    clear() { for (const id of [...live.keys()]) drop(id); },
    dispose() { for (const id of [...live.keys()]) drop(id); group.removeFromParent(); },
  };
}
