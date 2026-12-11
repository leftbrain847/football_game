// Brows as lying hair ribbons (browBand, browGeometry, browMaterial).
import * as THREE from 'three';
import { sagAmount } from './skin_sag.js';
import { FACE_RENDER } from './face_config.js';
import { hairTone, smooth, vnoise, rng } from './face_shared.js';

/**
 * The brow's line at rest (m, over FACE_RENDER.at.brow + shift) at t along it (0 head .. 1 the tail's end): the rest rise
 * from the head to the apex, the arch, and the tail's droop past the apex (FACE_RENDER.brow.shape). The skin shader
 * draws the same line (face_skin.js).
 */
export function browLine(t, arch = 0, S = FACE_RENDER.brow.shape) {
  const tc = Math.min(1, Math.max(0, t)), past = Math.max(0, (t - S.apex) / (1 - S.apex));
  return S.rise * Math.sin(Math.min(1, tc / S.apex) * Math.PI / 2) + S.arch * arch * Math.sin(tc * 2.6) - S.droop * past * past;
}

/**
 * The brow band at a rest point (the skin shader draws the same band, FACE_RENDER.brow.shape): m cover 0..1, t along
 * (0 head .. 1 the tail's end), u across (-1 the lower edge .. 1 the upper, at the band's half height h, m), y its line.
 */
export function browBand(x, y, z, v = {}, sag = 0) {
  const B = FACE_RENDER.brow, S = B.shape, bt = (Math.abs(x) - S.x0) / (S.len * (v.brow_length ?? 1)), btc = Math.min(1, Math.max(0, bt));
  const by = FACE_RENDER.at.brow + B.shift - S.lowerAged * sag + browLine(bt, v.brow_arch || 0, S);
  const h = B.height * Math.pow(Math.max(0.05, v.brow_thick ?? 1), S.thickPow) * (1.15 - 0.75 * btc);
  const m = z < 0.12 ? 0 : (1 - smooth(h * S.soft[0], h * S.soft[1], Math.abs(y - by))) * smooth(-0.1, 0.12, bt) * (1 - smooth(0.7, 1, bt));
  return { m, t: btc, u: (y - by) / h, h, y: by };
}

/**
 * Brow hairs (FACE_RENDER.brow.cards): a ribbon per hair, rooted in the brow band of a shaped head (geo: the baked body,
 * frest kept), lying along the skin (each point settled on the skin's local plane, lifted a little) and slanting up and
 * out at the head, sideways along the tail; with age grey, white and long wiry hairs. -> BufferGeometry (position: the
 * hair's centre line, normal: the skin's, color: each hair's, ftan, fuv (x: side -1/1, y: along 0..1), fw (half width,
 * m)); userData.follow: the body vertex each vertex moves with (expressions), userData.hairs: how many.
 */
export function browGeometry(geo, face) {
  const C = FACE_RENDER.brow.cards, CA = C.aged, v = face.values || {}, ag = sagAmount(face), rnd = rng(((face.seed || 1) * 7 + 3) >>> 0);
  const GR = FACE_RENDER.female.browGroomed, groomed = face.choices?.brows === 'groomed', edge = groomed ? GR.edge : C.edge; // groomed: plucked strays, a cleaner edge
  const P = geo.attributes.position, N = geo.attributes.normal, R = geo.attributes.frest || P, I = geo.index.array, A = FACE_RENDER.at;
  // the skin near the brows, hashed by position (2 mm cells): the local plane under a point
  const cell = 0.002, grid = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let i = 0; i < P.count; i++) {
    const ry = R.getY(i), rz = R.getZ(i); if (ry < A.brow - 0.035 || ry > A.brow + 0.03 || rz < 0.08 || Math.abs(R.getX(i)) > 0.08) continue;
    const k = key(P.getX(i), P.getY(i), P.getZ(i)); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(i);
  }
  const settle = (p, lift) => { // -> [point on the skin's plane + lift, normal, nearest vertex]
    const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell), cz = Math.floor(p[2] / cell); let wsum = 0, best = -1, bd = Infinity; const o = [0, 0, 0], n = [0, 0, 0];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const i of grid.get(`${cx + a},${cy + b},${cz + c}`) || []) {
      const dx = P.getX(i) - p[0], dy = P.getY(i) - p[1], dz = P.getZ(i) - p[2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > 9e-6) continue;
      const w = 1 / (d2 + 1e-8); wsum += w; o[0] += P.getX(i) * w; o[1] += P.getY(i) * w; o[2] += P.getZ(i) * w; n[0] += N.getX(i) * w; n[1] += N.getY(i) * w; n[2] += N.getZ(i) * w;
      if (d2 < bd) { bd = d2; best = i; }
    }
    if (best < 0) return null;
    const nl = Math.hypot(...n) || 1; for (let k = 0; k < 3; k++) { o[k] /= wsum; n[k] /= nl; }
    const h = (p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1] + (p[2] - o[2]) * n[2] - lift;
    return [[p[0] - n[0] * h, p[1] - n[1] * h, p[2] - n[2] * h], n, best];
  };
  const browC = hairTone(new THREE.Color(face.colors?.brow_color || face.colors?.hair_color || '#2a1e16')), greyC = new THREE.Color(CA.greyColor), whiteC = new THREE.Color(CA.whiteColor);
  const greyShare = Math.min(0.85, (CA.grey + 0.1 * (v.hair_grey || 0)) * ag), whiteShare = CA.white * ag, wiryShare = CA.wiry * ag;
  const dens = C.density * Math.pow(Math.min(3, Math.max(0.1, v.brow_thick ?? 1)), C.densityPow) * (1 + CA.density * ag);
  const pos = [], nor = [], col = [], tan = [], uv = [], fw = [], idx = [], follow = [], S = C.segments; let hairs = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (R.getY(a) < A.brow - 0.03 || R.getY(a) > A.brow + 0.025 || R.getZ(a) < 0.1) continue;
    const bands = [a, b, c].map((i) => browBand(R.getX(i), R.getY(i), R.getZ(i), v, ag).m); if (Math.max(...bands) <= 0) continue;
    const e1 = [P.getX(b) - P.getX(a), P.getY(b) - P.getY(a), P.getZ(b) - P.getZ(a)], e2 = [P.getX(c) - P.getX(a), P.getY(c) - P.getY(a), P.getZ(c) - P.getZ(a)];
    const area = 0.5 * Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]);
    const want = area * dens; let n = Math.floor(want); if (rnd() < want - n) n++;
    for (let s = 0; s < n; s++) {
      let r1 = rnd(), r2 = rnd(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; } const r0 = 1 - r1 - r2;
      const lerp3 = (X) => [0, 1, 2].map((k) => X.getComponent(a, k) * r0 + X.getComponent(b, k) * r1 + X.getComponent(c, k) * r2);
      const rp = lerp3(R), bb = browBand(rp[0], rp[1], rp[2], v, ag);
      // a broken edge: the band's top and bottom wander (a noise), the head is densest
      const en = vnoise(rp[0] * 900 + (rp[0] > 0 ? 0 : 50), rp[1] * 900), u = Math.abs(bb.u) * (1 + 0.7 * (groomed ? GR.edgeNoise : 1) * (en - 0.5)) - 0.15 * (1 - smooth(0, 0.3, bb.t));
      const keep = Math.max(0, 1 - smooth(edge[0], edge[1], u)) * (1 - C.tail * smooth(0.3, 1, bb.t)) * smooth(-0.1, 0.12, (Math.abs(rp[0]) - FACE_RENDER.brow.shape.x0) / (FACE_RENDER.brow.shape.len * (v.brow_length ?? 1))) * (1 - smooth(0.72, 1, bb.t));
      if (rp[2] < 0.12 || rnd() > keep) continue;
      const sx = rp[0] > 0 ? 1 : -1, wiry = rnd() < wiryShare;
      const ang = C.angle[0] + (C.angle[1] - C.angle[0]) * smooth(0, 0.45, bb.t) - C.herring * Math.max(-1, Math.min(1, bb.u)) * (0.4 + 0.6 * smooth(0, 0.35, bb.t))
        + (rnd() + rnd() - 1) * (C.jitter + (wiry ? CA.wiryJitter : 0));
      const len = (C.length[0] + (C.length[1] - C.length[0]) * rnd()) * (C.headLen + (1 - C.headLen) * smooth(0, 0.3, bb.t)) * (1 - 0.35 * smooth(0.6, 1, bb.t)) * (wiry ? CA.wiryLen * (0.8 + 0.4 * rnd()) : 1);
      const bend = (rnd() - 0.5) * (wiry ? 3 : 0.8) / len * 0.02; // a gentle curve in the skin's plane (radians per m)
      let st = settle(lerp3(P), C.lift); if (!st) continue;
      // the hair's colour: the brow's, lighter or darker; with age some grey and white ones
      const mot = 1 + 2 * C.mottle[1] * (vnoise(rp[0] * C.mottle[0] + 9, rp[1] * C.mottle[0]) - 0.5) - C.headDark * (1 - smooth(0, 0.35, bb.t));
      const hc = browC.clone().multiplyScalar(mot * (1 + C.vary * (2 * rnd() - 1))); const g = rnd();
      if (g < whiteShare) hc.lerp(whiteC, 0.85 + 0.15 * rnd()); else if (g < whiteShare + greyShare) hc.lerp(greyC, 0.4 + 0.5 * rnd());
      const halfW = C.width * (wiry ? 1.35 : 0.8 + 0.4 * rnd()), base = pos.length / 3;
      let d = [sx * Math.cos(ang), Math.sin(ang), 0]; const pts = [st];
      for (let k = 1; k <= S; k++) {
        const prev = pts[k - 1], pn = prev[1], f = k / S;
        d = [d[0] - pn[0] * (d[0] * pn[0] + d[1] * pn[1] + d[2] * pn[2]), d[1] - pn[1] * (d[0] * pn[0] + d[1] * pn[1] + d[2] * pn[2]), d[2] - pn[2] * (d[0] * pn[0] + d[1] * pn[1] + d[2] * pn[2])];
        const dl = Math.hypot(...d) || 1; d = d.map((x) => x / dl);
        const side = [pn[1] * d[2] - pn[2] * d[1], pn[2] * d[0] - pn[0] * d[2], pn[0] * d[1] - pn[1] * d[0]], bk = bend * (len / S);
        d = [d[0] + side[0] * bk, d[1] + side[1] * bk, d[2] + side[2] * bk];
        const step = len / S, q = [prev[0][0] + d[0] * step, prev[0][1] + d[1] * step, prev[0][2] + d[2] * step];
        const lift = C.lift + C.rise * f + (wiry ? CA.wiryLift * f * f : 0), nx = settle(q, lift);
        pts.push(nx || [q, pn, prev[2]]);
      }
      for (let k = 0; k <= S; k++) {
        const pa = pts[Math.max(0, k - 1)][0], pb = pts[Math.min(S, k + 1)][0], td = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], tl = Math.hypot(...td) || 1;
        for (const sd of [-1, 1]) { pos.push(...pts[k][0]); nor.push(...pts[k][1]); col.push(hc.r, hc.g, hc.b); tan.push(td[0] / tl, td[1] / tl, td[2] / tl); uv.push(sd, k / S); fw.push(halfW); follow.push(pts[k][2]); }
      }
      for (let k = 0; k < S; k++) { const q0 = base + k * 2; idx.push(q0, q0 + 2, q0 + 1, q0 + 1, q0 + 2, q0 + 3); }
      hairs++;
    }
  }
  const g = new THREE.BufferGeometry(), F = (x, n) => new THREE.Float32BufferAttribute(x, n);
  g.setAttribute('position', F(pos, 3)); g.setAttribute('normal', F(nor, 3)); g.setAttribute('color', F(col, 3)); g.setAttribute('ftan', F(tan, 3)); g.setAttribute('fuv', F(uv, 2)); g.setAttribute('fw', F(fw, 1));
  g.setIndex(idx); g.computeBoundingSphere(); g.userData.follow = follow; g.userData.hairs = hairs;
  return g;
}

/**
 * The brow hairs' material: each ribbon turned to face the camera and never thinner than FACE_RENDER.brow.cards.minPx
 * pixels (its opacity cut to match, so a hair under a pixel reads as a faint line, not a gap or a sparkle), fading at the
 * tip; hair shading, not skin's: its own colour (no wrap, no fill-light sheen), darker toward the root, the indirect light
 * shaded by the other hairs, and a Kajiya-Kay highlight along the hair (a white lobe and a tinted one).
 */
export function browMaterial() {
  const C = FACE_RENDER.brow.cards;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 0.5,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const U = { fViewH: { value: 640 }, fSpec: { value: new THREE.Vector4(...C.spec) } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec3 ftan; attribute vec2 fuv; attribute float fw; uniform float fViewH; varying vec3 vT; varying vec2 vFuv; varying float vCov;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
  {
    vec3 tV = normalize((modelViewMatrix * vec4(ftan, 0.0)).xyz), sV = cross(tV, normalize(mvPosition.xyz));
    sV = dot(sV, sV) > 1e-8 ? normalize(sV) : vec3(1.0, 0.0, 0.0);
    float px = -mvPosition.z * 2.0 / (projectionMatrix[1][1] * fViewH);   // a pixel's size at this depth (m)
    float hw = fw * (1.0 - 0.55 * fuv.y), dw = max(hw, px * 0.5 * ${C.minPx.toFixed(2)});
    vCov = hw / dw; mvPosition.xyz += sV * dw * fuv.x; gl_Position = projectionMatrix * mvPosition;
    vT = tV; vFuv = fuv;
  }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform vec4 fSpec; varying vec3 vT; varying vec2 vFuv; varying float vCov;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.a *= clamp(vCov * 1.3 * (1.0 - vFuv.x * vFuv.x * 0.7), 0.0, 1.0) * (1.0 - smoothstep(0.75, 1.0, vFuv.y)) * smoothstep(0.0, 0.08, vFuv.y);
  if (diffuseColor.a < 0.004) discard;
  diffuseColor.rgb *= mix(0.65, 1.0, vFuv.y); // the root sits among the other hairs, in their shade`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  // a hair's sheen runs along it (below), not the skin plane's lobe: the surface specular is dropped, the environment's kept faint
  reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectDiffuse *= ${C.ao.toFixed(2)}; reflectedLight.indirectSpecular *= ${(C.ao * C.envSpec).toFixed(3)};
#if NUM_DIR_LIGHTS > 0
  {
    vec3 fTv = normalize(vT), fV = normalize(vViewPosition);
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      vec3 Ld = directionalLights[i].direction, Hh = normalize(Ld + fV), H2 = normalize(Hh + normal * 0.3);
      float t1 = dot(fTv, Hh), t2 = dot(fTv, H2), lit = smoothstep(-0.2, 0.4, dot(normal, Ld));
      reflectedLight.directSpecular += directionalLights[i].color * lit * (pow(sqrt(max(0.0, 1.0 - t1 * t1)), fSpec.y) * fSpec.x
        + pow(sqrt(max(0.0, 1.0 - t2 * t2)), fSpec.w) * fSpec.z * diffuseColor.rgb);
    }
  }
#endif`);
  };
  m.customProgramCacheKey = () => 'face-brow-1';
  m.userData.browUniforms = U;
  return m;
}
