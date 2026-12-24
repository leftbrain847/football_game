// The light of the day passing: keyframes of sun, sky, haze and fill, blended by time, so a run can start in the late
// afternoon and end at night. skyAt is pure; createDaySky draws a dome with a glow round the sun and stars after dark, and
// drives the scene's sun, sky fill and fog. The number of lights never changes.
//
//   const day = createDaySky(DAY_LIGHT.dusk, { sun, hemi, scene }); scene.add(day.dome);
//   const now = day.update(t01, camera.position);                 // t01: 0 the start .. 1 the end; now.night: 0..1 for lamps
import * as THREE from 'three';

export const DAY_LIGHT = {
  dome: 480, // m
  // t; sun: [azimuth deg, height deg, colour, strength]; top, low: the sky overhead and at the horizon; fill: [sky, ground, strength]; night: how lit the lamps are
  dusk: [
    { t: 0, sun: [38, 40, '#fff0d2', 2.6], top: '#4a8fce', low: '#f2dcb0', fill: ['#dfe7f2', '#7a5a3a', 1.15], night: 0 },
    { t: 0.35, sun: [62, 22, '#ffd9a0', 2.5], top: '#4f86c4', low: '#f6c88a', fill: ['#e4d9d2', '#7a5434', 1.0], night: 0.1 },
    { t: 0.58, sun: [76, 9, '#ff9f5a', 2.0], top: '#54669c', low: '#f0935a', fill: ['#b9a3b8', '#5e4030', 0.85], night: 0.55 },
    { t: 0.74, sun: [82, 4, '#ff7a4a', 0.8], top: '#2f3a6b', low: '#a8586a', fill: ['#8088b4', '#3a2e34', 0.8], night: 0.9 },
    { t: 1, sun: [-120, 42, '#a9c0ee', 0.75], top: '#141c3c', low: '#34406c', fill: ['#7486ba', '#2c2c3a', 0.85], night: 1 },
  ],
  stars: 320,
};
const mix = (a, b, k) => a + (b - a) * k, _c = new THREE.Color(), _d = new THREE.Color();
const hex = (a, b, k) => `#${_c.set(a).lerp(_d.set(b), k).getHexString()}`;

/** The light at t (0..1): { sun: { azimuth, height, color, strength }, top, low, fill: { sky, ground, strength }, night }. Pure. */
export function skyAt(keys, t) {
  const u = Math.max(keys[0].t, Math.min(keys.at(-1).t, t)); let i = 1; while (i < keys.length - 1 && u > keys[i].t) i++;
  const a = keys[i - 1], b = keys[i], k = (u - a.t) / Math.max(1e-6, b.t - a.t), turn = Math.abs(b.sun[0] - a.sun[0]) > 120; // sun to moon: fade out, jump, fade in
  const side = turn ? (k < 0.5 ? a : b) : null, dip = turn ? Math.abs(1 - 2 * k) : 1;
  return { sun: { azimuth: side ? side.sun[0] : mix(a.sun[0], b.sun[0], k), height: side ? side.sun[1] : mix(a.sun[1], b.sun[1], k), color: side ? side.sun[2] : hex(a.sun[2], b.sun[2], k), strength: mix(a.sun[3], b.sun[3], k) * dip },
    top: hex(a.top, b.top, k), low: hex(a.low, b.low, k), fill: { sky: hex(a.fill[0], b.fill[0], k), ground: hex(a.fill[1], b.fill[1], k), strength: mix(a.fill[2], b.fill[2], k) }, night: mix(a.night, b.night, k) };
}
/** Unit direction toward the sun. */
export function sunDir({ azimuth, height }, out = new THREE.Vector3()) { const a = THREE.MathUtils.degToRad(azimuth), h = THREE.MathUtils.degToRad(height); return out.set(Math.cos(h) * Math.sin(a), Math.sin(h), Math.cos(h) * Math.cos(a)); }

export function createDaySky(keys, { sun, hemi, scene, sunDistance = 90 }, C = DAY_LIGHT) {
  const U = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, dir: { value: new THREE.Vector3(0, 1, 0) }, night: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 top, low, sunCol, dir; uniform float night; varying vec3 vD;
      void main(){ vec3 d = normalize(vD); float h = clamp(d.y, 0.0, 1.0), s = max(0.0, dot(d, dir));
        vec3 c = mix(low, top, pow(h, 0.55)); float cl = sin(d.x * 9.0 + sin(d.z * 7.0) * 1.3) * sin(d.y * 46.0 + d.x * 4.0) ; c += low * 0.06 * smoothstep(0.45, 1.0, cl) * smoothstep(0.03, 0.18, h) * (1.0 - smoothstep(0.3, 0.6, h)) * (1.0 - night * 0.7);
        c += sunCol * (pow(s, 6.0) * 0.16 + pow(s, 60.0) * 0.3 + smoothstep(0.9991, 0.9995, s) * 1.6) * (1.0 - night * 0.55); gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(C.dome, 24, 16), mat); dome.name = 'day_sky'; dome.frustumCulled = false; dome.renderOrder = -10;
  const n = C.stars, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const q = Math.sin(i * 127.1 + 3.7) * 43758.5453, w = Math.sin(i * 311.7 + 1.3) * 24634.6345, a = (q - Math.floor(q)) * Math.PI * 2, y = 0.06 + 0.94 * (w - Math.floor(w)), r = Math.sqrt(1 - y * y); p.set([Math.cos(a) * r * C.dome * 0.95, y * C.dome * 0.95, Math.sin(a) * r * C.dome * 0.95], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#dfe6ff', size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false })); stars.renderOrder = -9; stars.frustumCulled = false; dome.add(stars);
  const dir = new THREE.Vector3();
  return {
    dome,
    update(t, eye = { x: 0, y: 0, z: 0 }, target = eye) {
      const L = skyAt(keys, t); U.top.value.set(L.top); U.low.value.set(L.low); U.sunCol.value.set(L.sun.color); U.night.value = L.night; U.dir.value.copy(sunDir(L.sun, dir)); stars.material.opacity = Math.max(0, (L.night - 0.6) / 0.4) * 0.9; dome.position.set(eye.x, 0, eye.z);
      if (sun) { sun.color.set(L.sun.color); sun.intensity = L.sun.strength; sun.position.set(target.x + dir.x * sunDistance, dir.y * sunDistance, target.z + dir.z * sunDistance); if (sun.target) { sun.target.position.set(target.x, 0, target.z); sun.target.updateMatrixWorld(); } }
      if (hemi) { hemi.color.set(L.fill.sky); hemi.groundColor.set(L.fill.ground); hemi.intensity = L.fill.strength; }
      if (scene?.fog) scene.fog.color.set(L.low); return L;
    },
    dispose() { dome.removeFromParent(); dome.geometry.dispose(); mat.dispose(); sg.dispose(); stars.material.dispose(); },
  };
}
