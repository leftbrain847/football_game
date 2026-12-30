// Three pages of made-up plays, drawn at load: marks for the offence and defence, routes, a title rule and a margin of notes in no real hand.
import * as THREE from 'three';
import { OFFICE } from './config.js';
import { rng } from '../skyline/city_plan.js';

export const PLAYS = [ // routes from a line of scrimmage, in yards: [start x, start back, [bends dx, dy], dashed]
  [[-20, 0, [[0, 9], [9, 15]]], [-8, 0, [[0, 5], [-7, 9]]], [9, 1, [[0, 12]]], [20, 0, [[0, 6], [-9, 6]]], [1.5, 6, [[6, 4], [11, -1]], 1]],
  [[-21, 0, [[0, 14]]], [-15, 1, [[0, 6], [8, 10]]], [8, 0, [[3, 2], [12, 3]]], [21, 0, [[0, 10], [-3, 8]]], [-2, 6, [[-8, 4]], 1]],
  [[-20, 0, [[0, 4], [12, 6]]], [16, 1, [[0, 11], [6, 15]]], [21, 0, [[0, 3], [-10, 5]]], [-8, 0, [[0, 13]]], [2, 6, [[0, -4], [4, -11]], 1]]];

export function drawSheets(C = OFFICE.sheets) {
  if (typeof document === 'undefined') return null; const S = C.px, W = S, H = Math.round(S * C.size[1] / C.size[0]), cv = document.createElement('canvas'); cv.width = W * 3; cv.height = H; const x = cv.getContext('2d'), R = rng(5);
  PLAYS.forEach((play, n) => {
    x.save(); x.translate(n * W, 0); x.beginPath(); x.rect(0, 0, W, H); x.clip(); x.fillStyle = C.paper; x.fillRect(0, 0, W, H);
    const k = W / 50, px = (a) => W * 0.5 + a * k, py = (b) => H * 0.62 - b * k; x.lineCap = x.lineJoin = 'round';
    x.strokeStyle = '#b9b6ae'; x.lineWidth = 1; for (const b of [-10, -5, 5, 10, 15]) { x.beginPath(); x.moveTo(W * 0.05, py(b)); x.lineTo(W * 0.95, py(b)); x.stroke(); } x.strokeStyle = '#6f7a88'; x.lineWidth = 2; x.beginPath(); x.moveTo(W * 0.05, py(0.9)); x.lineTo(W * 0.95, py(0.9)); x.stroke();
    x.fillStyle = C.ink; x.fillRect(W * 0.05, H * 0.05, W * 0.22, H * 0.028); x.strokeStyle = '#8a8f98'; x.lineWidth = 2; for (let i = 0; i < 3; i++) { let u = W * 0.62; const v = H * (0.055 + i * 0.026); while (u < W * 0.94) { const l = W * (0.015 + R() * 0.04); x.beginPath(); x.moveTo(u, v); x.lineTo(u + l, v + (R() - 0.5) * 2); x.stroke(); u += l + W * 0.012; } }
    const ring = (a, b) => { x.strokeStyle = C.ink; x.lineWidth = W / 95; x.beginPath(); x.ellipse(px(a) + R() - 0.5, py(b) + R() - 0.5, k * 1.2, k * (1.1 + R() * 0.1), R(), 0, 6.4); x.stroke(); }, cross = (a, b) => { x.strokeStyle = C.rival; x.lineWidth = W / 90; const s = k * 1.05; for (const q of [-1, 1]) { x.beginPath(); x.moveTo(px(a) - s, py(b) - s * q + R() * 2); x.lineTo(px(a) + s, py(b) + s * q + R() * 2); x.stroke(); } };
    for (let i = -2; i <= 2; i++) ring(i * 2.7, -0.5); ring(0, -4.5); for (const [a, b] of play) ring(a, -0.5 - b); for (const a of [-5.5, -1.8, 1.8, 5.5]) cross(a, 2.4); for (const [a, b] of [[-6, 6], [0, 6.5], [6, 6], [-20, 6.5], [20, 7], [-9, 13], [10, 14]]) cross(a, b);
    for (const [a, b, bends, dashed] of play) { x.strokeStyle = dashed ? C.rival : C.ink; x.lineWidth = W / 100; x.setLineDash(dashed ? [W / 60, W / 75] : []); let u = px(a), v = py(-0.5 - b) - k * 1.1, pu = u, pv = v; x.beginPath(); x.moveTo(u, v); for (const [da, db] of bends) { pu = u; pv = v; u = px(a + da); v = py(-0.5 - b + db); x.lineTo(u, v); } x.stroke(); x.setLineDash([]); const t = Math.atan2(v - pv, u - pu); x.beginPath(); for (const q of [-0.5, 0.5]) { x.moveTo(u, v); x.lineTo(u - Math.cos(t + q) * k * 1.7, v - Math.sin(t + q) * k * 1.7); } x.stroke(); }
    x.restore();
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.name = 'office_sheets'; return t;
}
