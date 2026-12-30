// The view from a high window. The world outside is drawn once for each change of light, many passes averaged so every edge and window is
// clean, and kept as a picture. What moves with the camera is only which part of it you see, which is right for things half a kilometre off
// and costs one texture read a pixel, so a phone can show a whole city.
//   const view = createSkylineView({ engine: { buildStadium, buildField }, renderer, device: 'phone', fieldSpec });
//   view.frame({ left, right, down, up });      // how far you can see from the eye, as slopes (x / -z, y / -z)
//   view.light(daylightAt(18.9));               // starts a new picture
//   view.step(4);                               // draws up to 4 of its passes; true once the picture is up to date
//   scene.add(view.backdrop()); view.update(t);  // the picture, everywhere behind the scene
import * as THREE from 'three';
import { SKYLINE } from './config.js';
import { createAir, SKY_GLSL } from './sky.js';
import { planCity } from './city_plan.js';
import { buildCity } from './city.js';
import { farStadium, glows } from './stadium_far.js';

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export function createSkylineView({ engine, renderer, device = 'phone', fieldSpec = null, S = SKYLINE, passes = S.view.passes[device], px = S.view.px[device] } = {}) {
  const V = S.view, scene = new THREE.Scene(), air = createAir(S), city = buildCity(planCity(S), air, S), bowl = farStadium(air, { engine, fieldSpec, renderer, device, S }); scene.add(air.dome, city.group, bowl.group);
  const beacon = new THREE.Color(S.lamps.beacon), red = glows(city.plan.beacons.map((b) => ({ ...b, r: 16, color: [beacon.r * 1.1, beacon.g * 1.1, beacon.b * 1.1] })), air, air.town.uLamps); scene.add(red);
  const sun = new THREE.DirectionalLight(0xffffff, 1), sky = new THREE.HemisphereLight(0xffffff, 0x222222, 1), reach = 1000; scene.add(sun, sun.target, sky); sun.castShadow = true; sun.shadow.mapSize.setScalar(V.shadow[device]); sun.shadow.autoUpdate = false;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 10, far: 5200 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 1.2; sun.target.position.set(0, 0, -820);
  const camera = new THREE.PerspectiveCamera(); camera.position.set(0, S.eye, 0); camera.near = 20; camera.far = 24000; camera.updateMatrixWorld(true);
  const pmrem = new THREE.PMREMGenerator(renderer), skyOnly = new THREE.Scene(); let env = null;
  const target = (depth) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const raw = target(true); let front = target(false), back = target(false), done = 0, live = null, shown = false, size = [4, 4], edge = { left: -0.6, right: 0.6, down: V.down, up: V.up };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { t: { value: raw.texture }, k: { value: 1 } }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D t; uniform float k; varying vec2 v; void main(){ gl_FragColor = vec4(min(texture2D(t, v).rgb, vec3(24.0)), k); }' })); quad.frustumCulled = false; const flat = new THREE.Scene(); flat.add(quad); const flatCam = new THREE.Camera();
  const uniforms = { uView: { value: front.texture }, uEdge: { value: new THREE.Vector4(edge.left, edge.right, -edge.down, edge.up) }, uT: { value: 0 }, uTwinkle: { value: 0 }, uGain: { value: 1 }, ...air.sky };

  const quietly = (fn) => { const t = renderer.getRenderTarget(), auto = renderer.autoClear, shadows = renderer.shadowMap.enabled, own = renderer.shadowMap.autoUpdate; renderer.autoClear = true; renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = true; try { fn(); } finally { renderer.setRenderTarget(t); renderer.autoClear = auto; renderer.shadowMap.enabled = shadows; renderer.shadowMap.autoUpdate = own; } };
  const pass = (i) => quietly(() => {
    const n = 0.02, jx = (halton(i + 1, 2) - 0.5) * (edge.right - edge.left) / size[0], jy = (halton(i + 1, 3) - 0.5) * (edge.up + edge.down) / size[1], c = camera.near;
    camera.projectionMatrix.makePerspective((edge.left + jx) * c, (edge.right + jx) * c, (edge.up + jy) * c, (-edge.down + jy) * c, c, camera.far); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    // the sun is not a point: moving it a little each pass softens far shadows
    const d = live.sun.dir, w = live.sun.moon ? 0.02 : n; sun.position.set(d[0] + (halton(i + 1, 5) - 0.5) * w, d[1] + (halton(i + 1, 7) - 0.5) * w, d[2]).normalize().multiplyScalar(2600).add(sun.target.position); sun.shadow.needsUpdate = sun.intensity > 0;
    renderer.setRenderTarget(raw); renderer.clear(); renderer.render(scene, camera);
    renderer.autoClear = false; quad.material.uniforms.k.value = 1 / (i + 1); renderer.setRenderTarget(back); renderer.render(flat, flatCam);
  });

  const backdropMaterial = new THREE.ShaderMaterial({ uniforms, depthWrite: false, side: THREE.DoubleSide, fog: false, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `${SKY_GLSL}\nuniform sampler2D uView; uniform vec4 uEdge; uniform float uT, uTwinkle, uGain; varying vec3 vD;
    vec3 outside(vec3 d){ // behind you, or past the edge of the picture: the bare sky, and a dim ground
      vec3 far = d.y > 0.0 ? skyClear(d) : mix(skyClear(vec3(d.x, 0.0, d.z)), uHorizon * 0.16, smoothstep(0.0, 0.35, -d.y)); if (d.z > -0.05) return far;
      vec2 s = d.xy / -d.z, q = (s - uEdge.xz) / (uEdge.yw - uEdge.xz), in2 = smoothstep(vec2(-0.02), vec2(0.0), q) * smoothstep(vec2(1.02), vec2(1.0), q); return mix(far, texture2D(uView, clamp(q, 0.001, 0.999)).rgb, in2.x * in2.y); }
    void main(){ vec3 d = normalize(vD), c = outside(d); float l = max(c.r, max(c.g, c.b));
      if (uTwinkle > 0.0 && d.y < 0.02) { vec2 g = d.xy / -d.z * 420.0; float n = sN(g + vec2(uT * 1.7, -uT * 1.1)) + sN(g * 1.7 - vec2(uT * 2.3, uT * 1.9)) - 1.0; c *= 1.0 + uTwinkle * n * smoothstep(0.35, 1.4, l); }
      gl_FragColor = vec4(c * uGain, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` });
  const shell = new THREE.SphereGeometry(1, 48, 32);

  const api = {
    scene, air, city, stadium: bowl, uniforms, get texture() { return front.texture; }, get ready() { return shown; }, get current() { return live; }, get environment() { return env; }, get edge() { return edge; },
    stats: { get tris() { return city.tris + bowl.bowl.stats.tris; }, get bytes() { return size[0] * size[1] * (8 * 3 + 4); } },
    /** What the window shows, as slopes from the eye. A change starts the picture again. */
    frame(to) { const m = V.margin, next = { left: to.left * m, right: to.right * m, down: to.down * m, up: to.up * m }; if (['left', 'right', 'down', 'up'].every((k) => Math.abs(next[k] - edge[k]) < 1e-4) && size[0] > 4) return; edge = next; const w = edge.right - edge.left, h = edge.up + edge.down, k = px / Math.max(w, h); size = [Math.round(w * k), Math.round(h * k)]; for (const t of [raw, front, back]) t.setSize(...size); shown = false; done = 0; uniforms.uEdge.value.set(edge.left, edge.right, -edge.down, edge.up); },
    /** A new light (daylightAt): the picture is drawn again by step(). */
    light(L) {
      live = L; done = 0; air.set(L); bowl.set(L); sun.color.setRGB(...L.sunColor); sun.intensity = L.sunS * 1.15; sun.castShadow = L.sunS > 0.05; sky.color.setRGB(...L.up); sky.groundColor.setRGB(...L.horizon).multiplyScalar(0.32); sky.intensity = L.upS * 0.8; uniforms.uTwinkle.value = V.twinkle * L.lamps;
      // what the glass of the towers mirrors: this sky, over a dim ground
      const was = env; skyOnly.add(air.dome); const ground = new THREE.Mesh(new THREE.CircleGeometry(4, 32).rotateX(-Math.PI / 2).translate(0, -0.06, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(...L.horizon).multiplyScalar(0.3) })); skyOnly.add(ground); quietly(() => { env = pmrem.fromScene(skyOnly, 0, 0.01, 10); }); skyOnly.remove(ground); ground.geometry.dispose(); ground.material.dispose(); scene.add(air.dome); scene.environment = env.texture; was?.dispose();
    },
    /** Draw up to n passes of the picture; true when there is nothing left to draw. */
    step(n = 1) {
      if (!live) return false; for (let i = 0; i < n && done < passes; i++) { pass(done); done++; if (done === passes) { [front, back] = [back, front]; uniforms.uView.value = front.texture; shown = true; } } return done >= passes;
    },
    backdrop() { const m = new THREE.Mesh(shell, backdropMaterial); m.name = 'skyline_backdrop'; m.frustumCulled = false; m.renderOrder = -20; return m; },
    update(t) { uniforms.uT.value = t; },
    dispose() { city.dispose(); bowl.dispose(); air.dispose(); red.geometry.dispose(); red.material.dispose(); sun.shadow.map?.dispose(); for (const t of [raw, front, back]) t.dispose(); quad.geometry.dispose(); quad.material.dispose(); shell.dispose(); backdropMaterial.dispose(); env?.dispose(); pmrem.dispose(); },
  };
  return api;
}
