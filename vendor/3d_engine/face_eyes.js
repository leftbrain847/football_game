// The eyes' material (eyeMaterial).
import * as THREE from 'three';
import { FACE_RENDER } from './face_config.js';
import { lin } from './face_shared.js';

// ---- eyes -------------------------------------------------------------------------------------------------------------
// The eye texture is painted as seen from the front (flipY off: canvas up is the eye's up, canvas right is +x), on the
// eyeball's planar map (the texture's half width is the ball's radius). The lids' shade, the corners and the tear line
// come from the shader, by where the lids open over each ball (eye_socket.js: the eyeC / eyeUp / eyeLo attributes).
export const eyeRnd = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296; };

/**
 * An eye texture for an iris colour (cached on the assets per look). o: { sclera: a tint the whites are multiplied by
 * (white keeps them as they are), irisSize: a factor on the iris's radius (FACE_RENDER.eye.irisRange; the pupil keeps
 * its size), age: how aged the eyes are (0..1, the face's sag amount: duller, darker iris, yellower whites with
 * vessels, a smaller pupil, an arcus, a heavier socket shade) }.
 */
export function eyeMaterial(assets, iris = '#4a3324', o = {}, size = FACE_RENDER.eye.size) {
  const E0 = FACE_RENDER.eye, [lo, hi, q] = E0.irisRange, sclera = /^#[0-9a-f]{6}$/i.test(o.sclera || '') ? o.sclera.toLowerCase() : '#ffffff';
  const irisK = Math.round(Math.min(hi, Math.max(lo, o.irisSize ?? 1)) / q) * q, age = Math.round(Math.min(1, Math.max(0, o.age || 0)) * 10) / 10;
  const key = `eyes5|${iris}|${sclera}|${irisK.toFixed(3)}|${age}`; let m = assets.materials.get(key); if (m) return m;
  const can = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : (typeof document !== 'undefined' ? document.createElement('canvas') : null);
  let map = null; const E = FACE_RENDER.eye, A = E.aged;
  if (can) {
    can.width = can.height = size; const x = can.getContext('2d'), h = size / 2, px = size / 512, rnd = eyeRnd(key);
    const css = (c, a = 1) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`; // sRGB components
    const srgb = (lc) => lc.clone().convertLinearToSRGB();
    // sclera: off-white, greyer toward the ball's edge; yellower and duller with age
    const tint = lin(sclera), s0 = lin(E.sclera[0]).lerp(lin(A.sclera), age * A.yellow).multiply(tint), s1 = lin(E.sclera[1]).lerp(lin(A.sclera).multiplyScalar(0.8), age * A.yellow).multiply(tint);
    const sr = x.createRadialGradient(h, h, h * 0.25, h, h, h * 1.02); sr.addColorStop(0, css(srgb(s0))); sr.addColorStop(1, css(srgb(s1)));
    x.fillStyle = sr; x.fillRect(0, 0, size, size);
    // the corners redden (more with age), and faint vessels run in from them toward the iris
    const red = lin(E.vessel), redA = E.red + A.red * age;
    for (const sd of [-1, 1]) {
      const g = x.createRadialGradient(h + sd * 0.78 * h, h, 0, h + sd * 0.78 * h, h, 0.45 * h); g.addColorStop(0, css(srgb(red), redA)); g.addColorStop(1, css(srgb(red), 0));
      x.fillStyle = g; x.fillRect(0, 0, size, size);
    }
    const R = h * Math.min(E.iris * irisK, E.irisMax);
    x.lineCap = 'round';
    const vessel = (x0, y0, ang, len, w, a, depth) => {
      let cx = x0, cy = y0; x.strokeStyle = css(srgb(red), a); x.lineWidth = w; x.beginPath(); x.moveTo(cx, cy);
      const n = Math.max(3, Math.round(len / (6 * px)));
      for (let i = 0; i < n; i++) {
        ang += (rnd() - 0.5) * 0.7; cx += Math.cos(ang) * len / n; cy += Math.sin(ang) * len / n;
        if (Math.hypot(cx - h, cy - h) < R * 1.12) break; x.lineTo(cx, cy);
        if (depth < 2 && rnd() < 0.12) { x.stroke(); vessel(cx, cy, ang + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), len * 0.45, w * 0.65, a * 0.8, depth + 1); x.strokeStyle = css(srgb(red), a); x.lineWidth = w; x.beginPath(); x.moveTo(cx, cy); }
      }
      x.stroke();
    };
    const vesA = E.vessels[1] + A.vessels * age;
    for (let i = 0; i < E.vessels[0]; i++) {
      const sd = i % 2 ? 1 : -1, y0 = h + (rnd() - 0.5) * 0.7 * h, x0 = h + sd * (0.82 + rnd() * 0.14) * h;
      vessel(x0, y0, sd > 0 ? Math.PI + (rnd() - 0.5) * 0.6 : (rnd() - 0.5) * 0.6, (0.18 + rnd() * 0.32) * h, (0.6 + rnd() * 1.1) * px, vesA * (0.4 + rnd() * 0.6), 0);
    }
    // with age, a faint yellow thickening each side of the iris (pinguecula)
    if (age > 0) for (const sd of [-1, 1]) {
      const cx = h + sd * (R + 0.09 * h), g = x.createRadialGradient(cx, h, 0, cx, h, 0.09 * h); g.addColorStop(0, `rgba(214,190,128,${A.pinguecula * age})`); g.addColorStop(1, 'rgba(214,190,128,0)');
      x.fillStyle = g; x.fillRect(0, 0, size, size);
    }
    // the limbus: the white greys into the iris's edge
    const lm = x.createRadialGradient(h, h, R * 0.96, h, h, R * 1.16); lm.addColorStop(0, 'rgba(70,62,58,0.4)'); lm.addColorStop(1, 'rgba(70,62,58,0)');
    x.fillStyle = lm; x.beginPath(); x.arc(h, h, R * 1.16, 0, Math.PI * 2); x.fill();
    // iris: with age duller (toward its own grey) and darker
    const c = new THREE.Color(iris), grey = (c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722); c.lerp(new THREE.Color(grey, grey, grey), A.irisDull * age).multiplyScalar(1 - (1 - A.irisDark) * age);
    const dk = c.clone().multiplyScalar(0.4), lt = c.clone().multiplyScalar(1 + (E.ring - 1) * (1 - A.ring * age)).lerp(new THREE.Color('#d9c38a'), 0.04); // linear: a small lerp to gold is already a lot
    const pupil = E.pupil * (1 - (1 - A.pupil) * age), pu = Math.min(0.85, (pupil * E.iris * h) / R), mid = pu + (0.55 - pu) * 0.5;
    const g = x.createRadialGradient(h, h, 0, h, h, R);
    g.addColorStop(0, '#050505'); g.addColorStop(pu, '#060505'); g.addColorStop(Math.min(mid - 0.01, pu + 0.06), css(srgb(lt))); g.addColorStop(mid, css(srgb(c))); g.addColorStop(0.86, css(srgb(dk))); g.addColorStop(0.95, '#15110e'); g.addColorStop(1, 'rgba(21,17,14,0)');
    x.fillStyle = g; x.beginPath(); x.arc(h, h, R, 0, Math.PI * 2); x.fill();
    // fibres: wavy radial strands, light and dark, from the pupil's rim to the edge
    x.save(); x.beginPath(); x.arc(h, h, R * 0.97, 0, Math.PI * 2); x.clip();
    for (let i = 0; i < E.fibres; i++) {
      const a0 = rnd() * Math.PI * 2, r0 = R * (pu + 0.02 + rnd() * 0.1), r1 = R * (0.7 + rnd() * 0.28), wob = (rnd() - 0.5) * 0.12, light = rnd() < 0.5;
      x.strokeStyle = css(srgb(light ? lt : dk), 0.06 + rnd() * 0.16); x.lineWidth = (0.5 + rnd() * 1.1) * px; x.beginPath();
      for (let k = 0; k <= 6; k++) { const t = k / 6, r = r0 + (r1 - r0) * t, a = a0 + wob * Math.sin(t * Math.PI * 2 + i); k ? x.lineTo(h + Math.cos(a) * r, h + Math.sin(a) * r) : x.moveTo(h + Math.cos(a) * r, h + Math.sin(a) * r); }
      x.stroke();
    }
    // crypts: small dark pits in the middle band; the collarette: a pale wavy ring a third of the way out
    for (let i = 0; i < E.crypts; i++) {
      const a = rnd() * Math.PI * 2, r = R * (pu + 0.12 + rnd() * 0.4), w = R * (0.03 + rnd() * 0.05);
      x.fillStyle = css(srgb(dk.clone().multiplyScalar(0.6)), 0.2 + rnd() * 0.25); x.beginPath(); x.ellipse(h + Math.cos(a) * r, h + Math.sin(a) * r, w * 0.6, w * 1.4, a, 0, Math.PI * 2); x.fill();
    }
    x.strokeStyle = css(srgb(lt), 0.22); x.lineWidth = 1.4 * px; x.beginPath();
    for (let k = 0; k <= 96; k++) { const a = (k / 96) * Math.PI * 2, r = R * (pu + (1 - pu) * 0.3) * (1 + 0.05 * Math.sin(a * 17) + 0.03 * Math.sin(a * 7 + 1)); k ? x.lineTo(h + Math.cos(a) * r, h + Math.sin(a) * r) : x.moveTo(h + Math.cos(a) * r, h + Math.sin(a) * r); }
    x.stroke(); x.restore();
    // the limbal ring (a dark rim, fainter with age) and, with age, a grey-white arcus just inside it (top and bottom first)
    const ring = x.createRadialGradient(h, h, R * 0.8, h, h, R); ring.addColorStop(0, 'rgba(10,8,8,0)'); ring.addColorStop(0.8, `rgba(10,8,8,${E.limbal * (1 - 0.5 * age)})`); ring.addColorStop(1, 'rgba(10,8,8,0)');
    x.fillStyle = ring; x.beginPath(); x.arc(h, h, R, 0, Math.PI * 2); x.fill();
    if (age > 0) {
      x.save(); x.translate(h, h); x.scale(1, 1.0); const ar = x.createRadialGradient(0, 0, R * 0.82, 0, 0, R * 0.99); ar.addColorStop(0, 'rgba(190,190,186,0)'); ar.addColorStop(0.7, `rgba(190,190,186,${A.arcus * age})`); ar.addColorStop(1, 'rgba(190,190,186,0)');
      x.fillStyle = ar; x.beginPath(); x.arc(0, 0, R, 0, Math.PI * 2); x.fill(); x.restore();
    }
    // the pupil's soft dark rim, and a small catchlight of the key light (up and to +x)
    const pr = x.createRadialGradient(h, h, R * pu * 0.9, h, h, R * pu * 1.35); pr.addColorStop(0, 'rgba(8,6,5,0.9)'); pr.addColorStop(1, 'rgba(8,6,5,0)');
    x.fillStyle = pr; x.beginPath(); x.arc(h, h, R * pu * 1.35, 0, Math.PI * 2); x.fill();
    const [cx, cy, cr, ca] = E.catchlight; const cl = x.createRadialGradient(h + cx * R, h + cy * R, 0, h + cx * R, h + cy * R, cr * R);
    cl.addColorStop(0, `rgba(255,255,255,${ca})`); cl.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = cl; x.fillRect(0, 0, size, size);
    map = new THREE.CanvasTexture(can); map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.anisotropy = 4;
  }
  const S = E.socket;
  m = new THREE.MeshPhysicalMaterial({ map, roughness: E.roughness, clearcoat: 1, clearcoatRoughness: E.clearcoatRoughness });
  const U = {
    eSock: { value: new THREE.Vector4(S.up + S.agedUp * age, S.band * (1 + S.agedBand * age), S.lo, S.corner + S.agedCorner * age) },
    eSock2: { value: new THREE.Vector4(S.base - S.agedBase * age, S.tear, S.caruncle[1], S.temporal) },
    eCar: { value: lin(S.caruncle[0]) },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 eyeC; attribute vec4 eyeUp; attribute vec4 eyeLo;\nvarying vec3 vEyeP; varying vec4 vEyeC; varying vec4 vEyeUp; varying vec4 vEyeLo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEyeP = position; vEyeC = eyeC; vEyeUp = eyeUp; vEyeLo = eyeLo;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vEyeP; varying vec4 vEyeC; varying vec4 vEyeUp; varying vec4 vEyeLo;
uniform vec4 eSock; uniform vec4 eSock2; uniform vec3 eCar;
float eOn, eShade, eTear;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
    // the socket: shade under the upper lid (the hood), at the lower lid and in the corners; the caruncle; the tear line
    eOn = step(1.5, vEyeC.w); eShade = 1.0; eTear = 0.0;
    if (eOn > 0.5) {
      vec3 ed = vEyeP - vEyeC.xyz; float ex = ed.x, ey = ed.y;
      float yU = vEyeUp.x + vEyeUp.y * ex + vEyeUp.z * ex * ex, yL = vEyeLo.x + vEyeLo.y * ex + vEyeLo.z * ex * ex;
      float eHalf = ex > 0.0 ? vEyeUp.w : vEyeLo.w, ax = clamp(abs(ex) / max(eHalf, 1e-4), 0.0, 1.2);
      float nasal = step(ex * sign(vEyeC.x), 0.0);
      float car = nasal * smoothstep(0.74, 0.97, ax) + (1.0 - nasal) * eSock2.w * smoothstep(0.86, 1.0, ax);
      diffuseColor.rgb = mix(diffuseColor.rgb, eCar, clamp(car, 0.0, 1.0) * eSock2.z);
      float dU = yU - ey, dL = ey - yL;
      eShade *= 1.0 - eSock.x * (1.0 - smoothstep(0.0, eSock.y, dU));
      eShade *= 1.0 - eSock.z * (1.0 - smoothstep(0.0, 0.0012, dL));
      eShade *= 1.0 - eSock.w * smoothstep(0.5, 1.0, ax);
      eShade *= eSock2.x;
      eTear = eSock2.y * exp(-pow((dL - 0.00025) / 0.00014, 2.0)) * (1.0 - smoothstep(0.7, 0.95, ax));
    }`)
      .replace('#include <opaque_fragment>', 'outgoingLight = outgoingLight * eShade + eTear * vec3(0.9, 0.92, 0.95);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'eyes-socket-1';
  m.userData.eyeUniforms = U;
  assets.materials.set(key, m); return m;
}
