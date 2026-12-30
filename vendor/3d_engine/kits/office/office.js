// The front office: a glass corner high over a city, a column, oak boards, a walnut desk with play sheets, lit by the hour of the day.
//   const office = createOffice({ engine: { buildStadium, buildField }, renderer, device: 'phone', fieldSpec }); scene = office.scene;
//   office.resize(w, h);                       // frames it for the screen (office.camera)
//   office.setTime(new Date());                // or an hour (18.9), or 'dusk'; call it when you like, it redraws only when the light has moved on
//   office.update(dt); renderer.render(office.scene, office.camera);   // or a composer (src/look.js)
//   office.ready;                              // false until the first full picture is up: show a still until then
//   office.hangTv(); office.tvPicture(canvas);  // the television: any canvas or video; call office.tvFrame() right after drawing each new picture
//   office.lean(x, y);                         // -1..1, from a tilt or a finger
import * as THREE from 'three';
import { OFFICE } from './config.js';
import { SKYLINE, CLOCK } from '../skyline/config.js';
import { daylightAt, hourOf, linear } from '../skyline/daylight.js';
import { createSkylineView } from '../skyline/view.js';
import { officeShapes, roomMatrix } from './geometry.js';
import { lightRoomBit } from './bake.js';
import { officeMaterial, glassMaterial, screenMaterial, officeUniforms } from './materials.js';
import { tvShapes, lightTvBit, tvInverse } from './tv.js';
import { drawSheets } from './sheets.js';
import { officeLens, applyLens, eyeAt } from './lens.js';

/** What the hour gives the room: light in through the glass from above and below, the lamps, the sun. Pure. */
export function officeLight(L, C = OFFICE.light) {
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), sky = mix(mix(L.mid, L.horizon, 0.45), L.cloudLit, 0.25 * L.cloud), front = L.sun.moon ? 0 : Math.max(0, L.sun.dir[2] < 0 ? 1 : 0), glow = L.glow.map((v) => v * L.glowS * 0.18), street = linear(SKYLINE.lamps.street), ground = mix(L.horizon, L.up, 0.3).map((v, i) => v * 0.34 + street[i] * L.lamps * 0.035), lamp = linear(C.lamp).map((v) => v * C.lampS * L.room);
  return { sky: sky.map((v, i) => (v + glow[i]) * C.inside), city: ground.map((v) => v * C.inside), lamp, sun: front * L.sunS * C.sun, sunColor: L.sunColor, lampFace: linear(C.lamp).map((v) => v * (0.25 + 9 * L.room)) };
}

export function createOffice({ engine, renderer, device = 'phone', fieldSpec = null, passes, C = OFFICE, view = createSkylineView({ engine, renderer, device, fieldSpec, passes }), perFrame = 1 } = {}) {
  renderer.shadowMap.enabled = true; // the sun through the posts; its map is drawn once per change of light
  const scene = new THREE.Scene(), room = new THREE.Group(), camera = new THREE.PerspectiveCamera(), U = officeUniforms(), M = roomMatrix(C), shapes = officeShapes(C); room.name = 'office_room'; M.decompose(room.position, room.quaternion, room.scale); scene.add(room);
  for (const g of Object.values(shapes.parts)) g.setAttribute('aTv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); // nothing from the television until it hangs
  let baking = lightRoomBit(shapes, C); room.visible = false; U.uDesk.value.copy(shapes.desk.matrix).premultiply(M).invert(); U.uRoom.value.copy(M).invert();
  const sheets = drawSheets(C.sheets), P = C.paint, mats = {
    floor: officeMaterial('floor', U, { roughness: C.floor.rough }, { body: 'floor', cfg: C.floor, mirror: true }), grille: officeMaterial('grille', U, { roughness: 0.45, metalness: 0.6 }, { body: 'grille' }),
    ceiling: officeMaterial('ceiling', U, { color: P.ceiling, roughness: 0.95 }, { body: 'paint' }), pocket: officeMaterial('pocket', U, { color: '#3a3a3a', roughness: 1 }), pocketside: officeMaterial('pocketside', U, { color: '#8a8883', roughness: 1, side: THREE.DoubleSide }), wall: officeMaterial('wall', U, { color: P.wall, roughness: 0.92 }, { body: 'paint' }),
    frame: officeMaterial('frame', U, { color: P.frame, roughness: 0.42, metalness: 0.35 }), column: officeMaterial('column', U, { color: P.column, roughness: 0.88 }, { body: 'paint' }), metal: officeMaterial('metal', U, { color: '#55565a', roughness: 0.4, metalness: 0.8 }), trim: officeMaterial('trim', U, { color: '#e9e7e2', roughness: 0.5 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xffffff }), walnut: officeMaterial('walnut', U, { roughness: 0.34 }, { body: 'walnut', cfg: C.desk }), steel: officeMaterial('steel', U, { color: C.desk.metal, roughness: 0.42, metalness: 0.5 }), paper: officeMaterial('paper', U, { map: sheets, roughness: 0.9, side: THREE.DoubleSide }) }; mats.walnutside = mats.walnut;
  const mesh = {}; for (const [k, g] of Object.entries(shapes.parts)) { const m = mesh[k] = new THREE.Mesh(g, mats[k]); m.name = `office_${k}`; m.receiveShadow = !['lamp', 'trim', 'pocket'].includes(k); m.castShadow = ['frame', 'column', 'walnut', 'walnutside', 'steel', 'ceiling'].includes(k); room.add(m); }
  const panes = {}; for (const side of ['left', 'right']) { const m = panes[side] = new THREE.Mesh(shapes.glass[side], glassMaterial(U, side, C)); m.name = `office_glass_${side}`; m.renderOrder = 10; room.add(m); }
  const outside = view.backdrop(); scene.add(outside);
  const sun = new THREE.DirectionalLight(0xffffff, 0); scene.add(sun, sun.target); sun.target.position.set(0, 0.5, -3); sun.castShadow = true; sun.shadow.mapSize.setScalar(C.light.shadow[device]); Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 5, bottom: -5, near: 1, far: 40 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2.5; sun.shadow.autoUpdate = false;

  // kept reflections: the room seen in the floor and in each pane, from the eye's middle place
  const px = C.light.mirror[device], pic = (mips) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter }), floorPic = pic(true), leftPic = pic(false), rightPic = pic(false), mirrorCam = new THREE.PerspectiveCamera(), home = new THREE.PerspectiveCamera(), flip = new THREE.Matrix4().makeScale(-1, 1, 1); mirrorCam.matrixAutoUpdate = mirrorCam.matrixWorldAutoUpdate = false;
  const cube = new THREE.WebGLCubeRenderTarget(C.light.env, { type: THREE.HalfFloatType }), cubeCam = new THREE.CubeCamera(0.05, 40, cube), pmrem = new THREE.PMREMGenerator(renderer); let env = null;
  const reflect = (n, p) => { const d = 2 * n.dot(p); return new THREE.Matrix4().set(1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.z, d * n.x, -2 * n.y * n.x, 1 - 2 * n.y * n.y, -2 * n.y * n.z, d * n.y, -2 * n.z * n.x, -2 * n.z * n.y, 1 - 2 * n.z * n.z, d * n.z, 0, 0, 0, 1); };
  const shoot = (target, n, p, hide) => {
    const e = home.projectionMatrix.elements, was = hide.map((m) => m.visible); mirrorCam.projectionMatrix.copy(home.projectionMatrix); mirrorCam.projectionMatrix.elements[8] = -e[8]; mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
    mirrorCam.matrixWorldInverse.copy(flip).multiply(home.matrixWorldInverse).multiply(reflect(n, p)); mirrorCam.matrixWorld.copy(mirrorCam.matrixWorldInverse).invert(); for (const m of hide) m.visible = false; renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, mirrorCam); hide.forEach((m, i) => { m.visible = was[i]; });
  };
  const corner = new THREE.Vector3(0, 0, C.corner), nl = new THREE.Vector3(1, 0, 0).transformDirection(M), nr = new THREE.Vector3(0, 0, 1).transformDirection(M);
  const settle = () => { // everything that hangs on the light, once the new view is up
    const L = view.current, E = officeLight(L, C.light), was = { t: renderer.getRenderTarget(), tone: renderer.toneMapping, auto: renderer.autoClear, on: renderer.shadowMap.enabled, own: renderer.shadowMap.autoUpdate }; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true; renderer.shadowMap.enabled = renderer.shadowMap.autoUpdate = true;
    U.uSkyE.value.set(...E.sky); U.uCityE.value.set(...E.city); U.uLampE.value.set(...E.lamp); mats.lamp.color.setRGB(...E.lampFace); sun.color.setRGB(...E.sunColor); sun.intensity = E.sun; sun.position.set(...L.sun.dir).multiplyScalar(18).add(sun.target.position); sun.shadow.needsUpdate = true;
    const tvOn = U.uTvOn.value; U.uTvOn.value = 0; // its picture moves, so it is never part of a kept one: the shaders look it up
    U.uShine.value = 0; for (const p of Object.values(panes)) p.visible = false; // the first look round has nothing polished in it yet
    cubeCam.position.set(0.3, 1.2, -2.6); cubeCam.updateMatrixWorld(true); cubeCam.update(renderer, scene); const old = env; env = pmrem.fromCubemap(cube.texture); scene.environment = env.texture; old?.dispose(); U.uShine.value = 1;
    shoot(floorPic, new THREE.Vector3(0, 1, 0), new THREE.Vector3(), [mesh.floor, mesh.grille]); U.uFloorPic.value = floorPic.texture; U.uFloorAt.value.multiplyMatrices(home.projectionMatrix, home.matrixWorldInverse);
    const frames = [outside, mesh.frame, mesh.pocket, mesh.pocketside]; shoot(leftPic, nl, corner, frames); shoot(rightPic, nr, corner, frames); U.uLeftPic.value = leftPic.texture; U.uRightPic.value = rightPic.texture; for (const p of Object.values(panes)) p.visible = true; U.uTvOn.value = tvOn;
    renderer.setRenderTarget(was.t); renderer.toneMapping = was.tone; renderer.autoClear = was.auto; renderer.shadowMap.enabled = was.on; renderer.shadowMap.autoUpdate = was.own;
  };

  const bake = (ms) => { if (!baking) return true; const end = performance.now() + ms; while (performance.now() < end) if (baking.next().done) { baking = null; room.visible = true; return true; } return false; };
  // the television: built and lit the first time it is asked for
  let set = null, setBaking = null, picture = null, frameAt = -1e9; const setMats = () => ({ body: officeMaterial('tvbody', U, { color: C.tv.body, roughness: 0.38, metalness: 0.2 }), pole: officeMaterial('tvpole', U, { color: '#2a2c30', roughness: 0.36, metalness: 0.75 }), screen: screenMaterial(U) });
  const glow = () => { U.uTvOn.value = set?.group.visible && picture ? C.tv.bright : 0; U.uTvLight.value = C.tv.light; };
  const hangSet = (ms) => { if (!setBaking) return false; const end = performance.now() + ms; while (performance.now() < end) if (setBaking.next().done) { setBaking = null; set.group.visible = set.want; glow(); return true; } return false; };
  const refit = () => { if (ready && !busy) settle(); }; // the set throws shade and stands in the kept reflections
  let t = 0, hour = null, busy = false, ready = false; const lean = [0, 0], want = [0, 0], still = { on: false };
  const api = {
    scene, camera, view, room, parts: mesh, uniforms: U, get ready() { return ready; }, get hour() { return hour; }, get light() { return view.current; },
    stats: { get tris() { return Object.values(shapes.parts).reduce((s, g) => s + g.index.count / 3, 0) + 4 + (api.tv ? set.group.children.reduce((s, m) => s + m.geometry.index.count / 3, 0) : 0); }, get draws() { return Object.keys(mesh).length + 3 + (api.tv ? 3 : 0); } },
    resize(w, h) { const L = officeLens(w, h, C.lens), G = Math.max(w, h); applyLens(camera, L, w, h); applyLens(home, L, w, h); home.position.set(...C.eye); home.updateMatrixWorld(true); for (const r of [floorPic, leftPic, rightPic]) r.setSize(Math.round(px * w / G), Math.round(px * h / G)); view.frame({ left: L.left, right: L.right, down: Math.min(L.down, SKYLINE.view.down), up: Math.min(L.up, SKYLINE.view.up) }); if (hour !== null) { view.light(daylightAt(hour)); busy = true; } },
    /** A Date, an hour or a name. Small moves of the clock change nothing; force redraws anyway. */
    setTime(when, force = false) { const L = daylightAt(when instanceof Date ? hourOf(when) : when); if (!force && hour !== null) { const d = Math.abs(L.hour - hour); if (Math.min(d, 24 - d) < CLOCK.step) return false; } hour = L.hour; view.light(L); busy = true; return true; },
    lean(x, y) { want[0] = Math.max(-1, Math.min(1, x)); want[1] = Math.max(-1, Math.min(1, y)); },
    /** Hang the television (or take it down). It appears once its light is worked out, a few frames later. */
    hangTv(on = true) {
      if (on && !set) { const s = tvShapes(C), m = setMats(), group = new THREE.Group(); group.name = 'office_tv'; group.visible = false; for (const [k, g] of [...Object.entries(s.parts), ['screen', s.screen]]) { const q = new THREE.Mesh(g, m[k]); q.name = `office_tv_${k}`; q.castShadow = k !== 'screen'; q.receiveShadow = true; group.add(q); } room.add(group); U.uTvAt.value.copy(tvInverse(s, C)); set = { shapes: s, mats: m, group, want: true }; setBaking = lightTvBit(s, shapes, C); return; }
      if (!set || set.want === on) return; set.want = on; if (setBaking) return; set.group.visible = on; glow(); refit();
    },
    get tv() { return !!set?.group.visible; },
    /** What it shows: a canvas, a video, an ImageBitmap; null for a dark screen. 16:9; 512 x 288 is plenty on a phone. */
    tvPicture(source) { picture?.dispose(); picture = null; if (source) { picture = new THREE.Texture(source); picture.colorSpace = THREE.SRGBColorSpace; picture.generateMipmaps = true; picture.minFilter = THREE.LinearMipmapLinearFilter; picture.anisotropy = 8; picture.name = 'office_tv_picture'; frameAt = -1e9; } U.uTv.value = picture; glow(); if (picture) api.tvFrame(true); },
    /** The source has a new picture: take it now. Call it straight after drawing (a WebGL canvas is empty once the frame has gone out). Skips frames over OFFICE.tv.fps. */
    tvFrame(now = false) { const at = performance.now(); if (!picture || (!now && at - frameAt < 1000 / C.tv.fps - 4)) return false; const s = picture.image, w = s.videoWidth ?? s.width, h = s.videoHeight ?? s.height; if (!w || !h || (s.readyState !== undefined && s.readyState < 2)) return false; if (picture.userData.w !== w || picture.userData.h !== h) { if (picture.userData.w) picture.dispose(); picture.userData.w = w; picture.userData.h = h; } frameAt = at; picture.needsUpdate = true; renderer.initTexture(picture); return true; },
    /** still(true) stops the drift, for people who ask for less motion. */
    still(on) { still.on = on; },
    /** Draw everything that is waiting now (a still, a test), not a little each frame. */
    finish() { if (!busy) { if (hangSet(Infinity)) refit(); return; } bake(Infinity); view.step(1e3); settle(); busy = false; ready = true; if (hangSet(Infinity)) settle(); },
    update(dt) { if (busy && bake(C.light.sliceMs) && view.step(perFrame)) { settle(); busy = false; ready = true; } else if (!busy && hangSet(C.light.sliceMs)) refit(); if (!still.on) t += dt; const k = 1 - Math.exp(-dt * 4); lean[0] += (want[0] - lean[0]) * k; lean[1] += (want[1] - lean[1]) * k; camera.position.set(...(still.on ? C.eye : eyeAt(t, lean, C))); camera.updateMatrixWorld(); view.update(t); },
    dispose() { for (const g of [...Object.values(shapes.parts), ...Object.values(shapes.glass)]) g.dispose(); for (const m of new Set(Object.values(mats))) m.dispose(); for (const p of Object.values(panes)) p.material.dispose(); sheets?.dispose(); picture?.dispose(); if (set) { for (const g of [...Object.values(set.shapes.parts), set.shapes.screen]) g.dispose(); for (const m of Object.values(set.mats)) m.dispose(); } for (const r of [floorPic, leftPic, rightPic, cube]) r.dispose(); env?.dispose(); pmrem.dispose(); sun.shadow.map?.dispose(); view.dispose(); scene.clear(); },
  };
  return api;
}
