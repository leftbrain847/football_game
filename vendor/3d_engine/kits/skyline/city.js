// The city in three: every box of the plan in one draw, its windows, piers and panes worked out in the shader and averaged over each
// pixel, so a tower three kilometres off keeps its true tone and doesn't crawl. Streets, lamps and traffic are one more draw.
//   const city = buildCity(planCity(), air); scene.add(city.group);
import * as THREE from 'three';
import { SKYLINE } from './config.js';
import { styleIndex } from './city_plan.js';
import { hazed } from './sky.js';

const vec = (hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
const num = (v) => Number(v).toFixed(4);

const FACADE = (S) => /* glsl */`
varying vec3 vBoxP, vBoxN, vWall, vGlass; varying vec4 vInfo; varying vec3 vBoxS;
float cH(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float cI(float x, float duty){ return floor(x) * duty + min(fract(x), duty); }
/* share of a pixel (w cells wide) covered by the open part of each cell, centred */
float cPulse(float x, float w, float duty){ x += duty * 0.5 - 0.5; w = max(w, 1e-4); return clamp((cI(x + w * 0.5, duty) - cI(x - w * 0.5, duty)) / w, 0.0, 1.0); }
vec4 cStyle(float s){ ${Object.values(S.facades).map((f, i) => `if (s < ${i}.5) return vec4(${num(f.bay)}, ${num(f.floor)}, ${num(f.win[0])}, ${num(f.win[1])});`).join(' ')} return vec4(1.0); }
float cShine(float s){ ${Object.values(S.facades).map((f, i) => `if (s < ${i}.5) return ${num(f.shine)};`).join(' ')} return 0.0; }
vec3 cLamp(float r){ return r < 0.35 ? ${vec(S.lamps.window[0])} : r < 0.68 ? ${vec(S.lamps.window[1])} : r < 0.9 ? ${vec(S.lamps.window[2])} : ${vec(S.lamps.window[3])}; }
`;
// runs where three reads the colour map: sets the wall and glass, how rough each is, and keeps the light from the windows for later
const FACADE_MAIN = /* glsl */`
vec3 cityGlow = vec3(0.0); float cityRough = 0.88, cityMetal = 0.0; vec2 cityTilt = vec2(0.0);
{
  float style = vInfo.x, seed = vInfo.y; vec3 an = abs(vBoxN); float street = mix(0.3, 1.0, smoothstep(0.0, 42.0, vAirP.y));
  if (an.y > 0.5) { // a roof: gravel, patches, a parapet's edge
    vec2 q = vBoxP.xz, e = vBoxS.xz * 0.5 - abs(q); float edge = min(e.x, e.y), g = sN(q * 0.35 + seed) * 0.5 + sN(q * 1.7 + seed) * 0.25, tone = cH(vec3(seed, 3.0, 1.0));
    diffuseColor.rgb = mix(vec3(0.10, 0.10, 0.105), vec3(0.36, 0.35, 0.33), tone * 0.75 + g * 0.35) * (0.8 + 0.4 * g); diffuseColor.rgb = mix(vWall * 1.1, diffuseColor.rgb, smoothstep(0.5, 0.9, edge)); diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.7, 3.2, edge));
  } else {
    vec4 st = cStyle(style); float wide = an.x > 0.5 ? vBoxS.z : vBoxS.x, u = an.x > 0.5 ? vBoxP.z : vBoxP.x; float bays = max(1.0, floor(wide / st.x + 0.5)), bay = wide / bays;
    vec2 q = vec2((u / wide + 0.5) * bays, vBoxP.y / st.y), w = fwidth(q); vec2 id = floor(q); float face = an.x > 0.5 ? (vBoxN.x > 0.0 ? 1.0 : 2.0) : (vBoxN.z > 0.0 ? 3.0 : 4.0);
    float open = st.z > 0.0 ? cPulse(q.x, w.x, st.z) * cPulse(q.y, w.y, st.w) : 0.0, far = smoothstep(0.45, 1.3, max(w.x, w.y)), top = smoothstep(0.0, 1.2, vBoxS.y - vBoxP.y); open *= top;
    float stain = 0.86 + 0.28 * sN(vec2(u * 0.09 + seed, vBoxP.y * 0.05)), course = style > 0.5 && style < 3.5 ? 1.0 - 0.12 * cPulse(q.y + 0.5, w.y, 0.12) : 1.0;
    vec3 pane = vGlass * (0.8 + 0.4 * mix(cH(vec3(id, seed + face)), 0.5, far)); diffuseColor.rgb = mix(vWall * stain * course, pane, open);
    float mirror = cShine(style) * open; cityRough = mix(0.86, 0.12, open); cityMetal = mirror; cityTilt = (vec2(cH(vec3(id, seed + 7.0)), cH(vec3(id, seed + 13.0))) - 0.5) * 0.05 * (1.0 - far) * open;
    // who is still at work: whole floors, runs of offices, single rooms; far off, their average
    float storey = cH(vec3(id.y, seed, 5.0)), run = cH(vec3(floor(id.x / 3.0) + face * 31.0, id.y, seed)), room = cH(vec3(id.x + face * 57.0, id.y, seed + 2.0)), p = uLit * vInfo.z * (style < 0.5 || (style > 1.5 && style < 2.5) ? 1.0 : 0.85);
    // rooms blur away first, then runs, then whole floors: each fades to its own average as it drops under a pixel
    float fRoom = smoothstep(0.45, 1.2, max(w.x, w.y)), fRun = smoothstep(0.45, 1.2, max(w.x / 3.0, w.y)), fFloor = smoothstep(0.6, 1.8, w.y), strength = mix(0.3 + 1.2 * cH(vec3(floor(id.x / 2.0), id.y, seed + 9.0)), 0.9, fRoom) * mix(0.65 + 0.7 * smoothstep(0.1, 0.9, fract(q.y)), 1.0, fFloor);
    float patch2 = 0.45 + 1.1 * sN(vec2(u * 0.045 + seed, vBoxP.y * 0.03 + face)); float pS = p * 0.26 * patch2, pR = p * 0.5 * patch2, pM = p * 0.4 * patch2; float a1 = mix(step(storey, pS), pS, fFloor), a2 = mix(step(run, pR), pR, fRun), a3 = mix(step(room, pM), pM, fRoom);
    float lum = (1.0 - (1.0 - a1) * (1.0 - a2) * (1.0 - a3)) * strength; vec3 lamp = mix(cLamp(cH(vec3(floor(id.x / 3.0), id.y, seed + 4.0))), mix(cLamp(cH(vec3(seed, 1.0, 1.0))), cLamp(0.5), 0.5), fRun);
    cityGlow = lamp * lum * open * (0.35 + 0.65 * smoothstep(0.0, 0.35, uLit)) * 1.25; diffuseColor.rgb *= 1.0 - 0.6 * open * clamp(lum, 0.0, 1.0) * smoothstep(0.1, 0.4, uLit);
    if (vAirP.y < 5.5 && style < 3.5) cityGlow += cLamp(0.5) * uLamps * 0.8 * cPulse(u / 7.0, fwidth(u) / 7.0, 0.7) * smoothstep(5.5, 4.0, vAirP.y); // shop fronts
  }
  cityGlow += diffuseColor.rgb * uStreet * uLamps * 0.42 * exp(-vAirP.y / 13.0); diffuseColor.rgb *= street;
}`;

function facadeMaterial(air, S) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 }); m.name = 'skyline_facades';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iInfo; attribute vec3 iWall, iGlass; varying vec3 vBoxP, vBoxN, vWall, vGlass, vBoxS; varying vec4 vInfo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoxS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vBoxP = position * vBoxS; vBoxN = normal; vInfo = iInfo; vWall = iWall; vGlass = iGlass;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${FACADE(S)}\nvoid main() {`).replace('#include <map_fragment>', FACADE_MAIN)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cityRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = cityMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + cityTilt.x * normalize(cross(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) + 1e-4) + cityTilt.y * (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = cityGlow;');
  };
  m.customProgramCacheKey = () => 'skyline_facades'; return hazed(m, air);
}

const STREETS = (S) => /* glsl */`
uniform mat3 uGrid; const vec2 BLOCK = vec2(${num(S.city.block[0])}, ${num(S.city.block[1])}); const float ROAD = ${num(S.city.street)};
float gB(float x, float a, float b, float w){ return clamp((min(x + w * 0.5, b) - max(x - w * 0.5, a)) / max(w, 1e-4), 0.0, 1.0); }
float gH(vec2 p){ return sH(p + 91.7); }
`;
const STREETS_MAIN = /* glsl */`
vec3 cityGlow = vec3(0.0);
{
  vec2 g = (uGrid * vec3(vAirP.xz, 1.0)).xy, cell = g / BLOCK, id = floor(cell), f = (fract(cell) - 0.5) * BLOCK, w = fwidth(g) + 1e-3; float px = max(w.x, w.y);
  vec2 e = BLOCK * 0.5 - abs(f); // to the middle of the street on each axis
  float alongZ = 1.0 - smoothstep(ROAD * 0.5 - w.x, ROAD * 0.5 + w.x, e.x), alongX = 1.0 - smoothstep(ROAD * 0.5 - w.y, ROAD * 0.5 + w.y, e.y), road = max(alongZ, alongX);
  float carriage = max(1.0 - smoothstep(6.4 - w.x, 6.4 + w.x, e.x), 1.0 - smoothstep(6.4 - w.y, 6.4 + w.y, e.y)), cross2 = alongX * alongZ;
  float grain = sN(g * 0.8) * 0.5 + sN(g * 0.13) * 0.5; vec3 yard = mix(vec3(0.10, 0.10, 0.10), vec3(0.19, 0.18, 0.165), sN(g * 0.06 + 4.0)); float green = step(0.72, gH(id)) * 0.8 + 0.2 * step(0.55, sN(g * 0.03));
  yard = mix(yard, mix(vec3(0.035, 0.055, 0.02), vec3(0.07, 0.10, 0.035), sN(g * 0.3)), green);
  vec3 c = mix(yard, vec3(0.24, 0.235, 0.225), road); c = mix(c, vec3(0.055, 0.056, 0.06), carriage); float lane = max(gB(e.x, 0.0, 0.16, w.x) * alongZ, gB(e.y, 0.0, 0.16, w.y) * alongX) * (1.0 - cross2); c = mix(c, vec3(0.5, 0.42, 0.2), lane * 0.7); c *= 0.82 + 0.36 * grain;
  // the stadium's own ground: car parks, rows of cars, drives
  vec2 s = vAirP.xz - uPit.xy; float r = length(s), lot = 1.0 - smoothstep(uPit.z - 4.0, uPit.z, r); mat2 T = mat2(cos(uPit3), -sin(uPit3), sin(uPit3), cos(uPit3)); vec2 k = T * s, kw = fwidth(k) + 1e-3;
  float row = k.y / 16.0, car = gB(abs(fract(row) - 0.5) * 16.0, 3.4, 7.8, kw.y), bay = k.x / 2.7, there = step(0.22, sH(vec2(floor(bay), floor(row * 2.0)))) * gB(fract(bay) * 2.7, 0.35, 2.3, kw.x); float drive = max(gB(abs(fract(k.x / 74.0) - 0.5) * 74.0, 33.0, 37.0, kw.x), 1.0 - smoothstep(126.0, 130.0, r));
  float hue = sH(vec2(floor(bay), floor(row * 2.0) + 40.0)); vec3 paint = hue < 0.3 ? vec3(0.42) : hue < 0.55 ? vec3(0.03) : hue < 0.75 ? vec3(0.17, 0.18, 0.19) : hue < 0.87 ? vec3(0.24, 0.03, 0.03) : vec3(0.04, 0.08, 0.2);
  vec3 park = vec3(0.085, 0.086, 0.09) * (0.8 + 0.4 * grain); park = mix(park, paint, car * there * (1.0 - drive)); c = mix(c, park, lot); road *= 1.0 - lot; carriage *= 1.0 - lot; diffuseColor.rgb = c;
  // night: a lamp every 28 m on both kerbs, and traffic: white coming, red going
  vec2 step28 = vec2(28.0); vec2 lz = vec2(e.x - 7.2, (fract(g.y / 28.0) - 0.5) * 28.0), lx = vec2(e.y - 7.2, (fract(g.x / 28.0) - 0.5) * 28.0); float pool = exp(-dot(lz, lz) / 70.0) * alongZ + exp(-dot(lx, lx) / 70.0) * alongX, bulb = exp(-dot(lz, lz) / (0.5 + px * px)) * alongZ + exp(-dot(lx, lx) / (0.5 + px * px)) * alongX;
  float blur = smoothstep(5.0, 16.0, px); pool = mix(pool, 0.3 * road, blur); bulb = mix(bulb * 0.5 / (0.5 + px * px), 0.0035 * road, blur); vec2 pk = vec2((fract(k.x / 37.0) - 0.5) * 37.0, (fract(k.y / 32.0) - 0.5) * 32.0); float parkPool = (0.25 + 0.6 * exp(-dot(pk, pk) / 190.0)) * lot;
  cityGlow += uStreet * uLamps * (c * (pool * 2.6 + 0.4 * road + parkPool * 1.7) + bulb * 9.0 * (1.0 - lot) + exp(-dot(pk, pk) / (0.6 + px * px)) * lot * 5.0 * 0.6 / (0.6 + px * px));
  for (int i = 0; i < 2; i++) { float across = i == 0 ? f.x - sign(f.x) * BLOCK.x * 0.5 : f.y - sign(f.y) * BLOCK.y * 0.5, along = i == 0 ? g.y : g.x, on = (i == 0 ? alongZ * (1.0 - alongX) : alongX * (1.0 - alongZ)) * (1.0 - lot); float side = sign(across), ln = abs(abs(across) - 3.0), street = i == 0 ? floor(g.x / BLOCK.x + 0.5) : floor(g.y / BLOCK.y + 0.5) + 300.0;
    float n = along / 11.0 + sH(vec2(street, side)) * 9.0, h = sH(vec2(floor(n), street + side * 0.37)), d = (fract(n) - 0.5) * 11.0, busy = step(h, 0.42), a = 0.35 + px * px * 0.5; float light = exp(-(ln * ln * 0.7 + d * d * 0.35) / a) * 0.35 / a;
    vec3 away = i == 0 ? vec3(0.0, 0.0, side) : vec3(side, 0.0, 0.0); cityGlow += on * mix(busy, 0.42, smoothstep(3.0, 9.0, px)) * (1.0 - smoothstep(9.0, 26.0, px)) * uLamps * light * (side > 0.0 ? vec3(8.0, 7.4, 6.4) : vec3(4.6, 0.35, 0.18)); }
  // by day the cars are paint on the road
  for (int i = 0; i < 2; i++) { float across = i == 0 ? f.x - sign(f.x) * BLOCK.x * 0.5 : f.y - sign(f.y) * BLOCK.y * 0.5, along = i == 0 ? g.y : g.x, on = (i == 0 ? alongZ * (1.0 - alongX) : alongX * (1.0 - alongZ)) * (1.0 - lot); float side = sign(across), street = i == 0 ? floor(g.x / BLOCK.x + 0.5) : floor(g.y / BLOCK.y + 0.5) + 300.0;
    float n = along / 11.0 + sH(vec2(street, side)) * 9.0, h = sH(vec2(floor(n), street + side * 0.37)); float body = gB(abs(across), 2.0, 3.9, px) * gB(fract(n) * 11.0, 3.2, 7.6, px) * step(h, 0.42) * on; diffuseColor.rgb = mix(diffuseColor.rgb, h < 0.14 ? vec3(0.45) : h < 0.28 ? vec3(0.03) : vec3(0.2, 0.05, 0.04), body * 0.9); }
}`;

function streetMaterial(air, plan, S) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.93 }); m.name = 'skyline_streets'; const c = Math.cos(plan.turn), s = Math.sin(plan.turn), grid = { value: new THREE.Matrix3().set(c, -s, 0, s, c, 0, 0, 0, 1) }, turn = { value: S.stadium.turn * Math.PI / 180 };
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, { uGrid: grid, uPit3: turn }); sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform float uPit3;\n${STREETS(S)}\nvoid main() {`).replace('#include <map_fragment>', STREETS_MAIN).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = cityGlow;'); };
  m.customProgramCacheKey = () => 'skyline_streets'; return hazed(m, air, { pit: { x: S.stadium.at[0], z: S.stadium.at[1], r: S.stadium.clear - 12 } });
}

export function buildCity(plan, air, S = SKYLINE) {
  const group = new THREE.Group(); group.name = 'skyline_city';
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), keep = []; for (let i = 0; i < box.index.count; i += 6) if (box.attributes.normal.getY(box.index.getX(i)) > -0.5) for (let k = 0; k < 6; k++) keep.push(box.index.getX(i + k)); box.setIndex(keep); // no undersides
  const n = plan.boxes.length, info = new Float32Array(n * 4), wall = new Float32Array(n * 3), glass = new Float32Array(n * 3), towers = new THREE.InstancedMesh(box, facadeMaterial(air, S), n), M = new THREE.Matrix4();
  plan.boxes.forEach((b, i) => { M.makeScale(b.w, b.h, b.d).setPosition(b.x, b.y, b.z); towers.setMatrixAt(i, M); info.set([styleIndex(b.style), b.seed, b.lit, 0], i * 4); wall.set(b.color, i * 3); glass.set(b.glass, i * 3); });
  box.setAttribute('iInfo', new THREE.InstancedBufferAttribute(info, 4)); box.setAttribute('iWall', new THREE.InstancedBufferAttribute(wall, 3)); box.setAttribute('iGlass', new THREE.InstancedBufferAttribute(glass, 3));
  towers.name = 'skyline_towers'; towers.rotation.y = plan.turn; towers.castShadow = towers.receiveShadow = true; towers.frustumCulled = false; group.add(towers);
  const far = S.city.reach * 6, streets = new THREE.Mesh(new THREE.PlaneGeometry(far * 2, far * 2).rotateX(-Math.PI / 2), streetMaterial(air, plan, S)); streets.name = 'skyline_streets'; streets.receiveShadow = true; group.add(streets);
  return { group, plan, towers, streets, tris: n * 10 + 2, dispose() { group.removeFromParent(); for (const m of [towers, streets]) { m.geometry.dispose(); m.material.dispose(); } towers.dispose(); } };
}
