// The air: a sky with clouds lit from where the sun is, stars, and the haze that takes far things into it. One set of uniforms is
// shared by the sky and by everything standing in it, so a tower fades into exactly the sky behind it.
//   const air = createAir(); air.set(daylightAt(18.9)); scene.add(air.dome); hazed(material, air);
import * as THREE from 'three';
import { SKYLINE } from './config.js';

export const SKY_GLSL = /* glsl */`
uniform vec3 uZenith, uMid, uHorizon, uGlow, uSunDir, uSunDisc, uCloudLit, uCloudDark; uniform float uCloud, uStars, uDrift;
float sH(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(sH(i), sH(i + vec2(1, 0)), f.x), mix(sH(i + vec2(0, 1)), sH(i + vec2(1, 1)), f.x), f.y); }
float sF(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * sN(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; } return s; }
vec3 skyClear(vec3 d){
  float h = max(d.y, 0.0); vec3 c = mix(uHorizon, uMid, 1.0 - exp(-h * 11.0)); c = mix(c, uZenith, 1.0 - exp(-h * 2.1));
  float side = max(dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 0.0), near = max(dot(d, uSunDir), 0.0);
  return c + uGlow * (0.75 * pow(side, 4.0) * exp(-h * 11.0) + 0.3 * pow(near, 18.0) + 0.5 * pow(near, 350.0));
}
vec3 skyFull(vec3 d){
  vec3 c = skyClear(d); if (d.y < 0.004) return c;
  if (uStars > 0.01) { vec2 g = vec2(atan(d.x, -d.z), d.y) * 170.0, id = floor(g); float r = sH(id); vec2 o = fract(g) - 0.5 - 0.6 * (vec2(sH(id + 3.1), sH(id + 9.7)) - 0.5); c += uStars * step(0.975, r) * smoothstep(0.09, 0.0, length(o)) * (0.15 + 0.6 * sH(id + 5.5)) * smoothstep(0.08, 0.35, d.y); }
  c += uSunDisc * smoothstep(0.99996, 0.999975, dot(d, uSunDir));
  float up = d.y + 0.045, fade = smoothstep(0.01, 0.09, d.y); vec2 toSun = normalize(uSunDir.xz + 1e-5);
  // a broken deck of low cloud in long rolls, and thin streaks a good deal higher
  vec2 p = d.xz / up * 0.62 + vec2(uDrift, uDrift * 0.3); vec2 q = p * vec2(0.55, 1.5) + 0.7 * vec2(sN(p * 0.7), sN(p * 0.7 + 5.2));
  float cover = sF(q + 2.0), mass = sF(q * 0.33 + 11.0), k = smoothstep(0.50, 0.74, cover * 0.72 + mass * 0.42), lit = sF(q + 2.0 + toSun * vec2(0.55, 1.5) * 0.16);
  float edge = clamp(0.55 + (cover - lit) * 3.4, 0.0, 1.0), thin = 1.0 - k * 0.55;
  vec3 low = mix(uCloudDark, uCloudLit, edge * mix(0.75, 1.0, thin)); low += uGlow * 0.4 * pow(max(dot(d, uSunDir), 0.0), 6.0) * (1.0 - k * 0.7);
  vec2 s = d.xz / up * vec2(0.16, 0.95) + vec2(uDrift * 0.4, 3.0); s += 0.5 * sN(s * 1.3); float streak = smoothstep(0.52, 0.92, sF(s * 1.5)) * 0.5;
  c = mix(c, mix(uCloudLit, c, 0.35), streak * fade * uCloud); return mix(c, mix(low, skyClear(vec3(d.x, 0.02, d.z)), exp(-d.y * 13.0) * 0.8), k * fade * uCloud * 0.92);
}`;

const C3 = (v = [0, 0, 0]) => ({ value: new THREE.Vector3(...v) }), F = (v = 0) => ({ value: v });

export function createAir(S = SKYLINE) {
  const sky = { uZenith: C3(), uMid: C3(), uHorizon: C3(), uGlow: C3(), uSunDir: C3([0, 1, 0]), uSunDisc: C3(), uCloudLit: C3(), uCloudDark: C3(), uCloud: F(1), uStars: F(), uDrift: F() };
  const town = { uHazeFar: F(S.haze.far), uHazeLow: F(S.haze.low), uLit: F(), uLamps: F(), uFlood: F(), uStreet: { value: new THREE.Color(S.lamps.street) } };
  const material = new THREE.ShaderMaterial({ uniforms: sky, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `${SKY_GLSL}\nvarying vec3 vD; void main(){ gl_FragColor = vec4(skyFull(normalize(vD)), 1.0); }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), material); dome.name = 'skyline_sky'; dome.frustumCulled = false; dome.renderOrder = -10;
  return {
    sky, town, dome,
    set(L) {
      sky.uZenith.value.set(...L.zenith); sky.uMid.value.set(...L.mid); sky.uHorizon.value.set(...L.horizon); sky.uGlow.value.set(...L.glow).multiplyScalar(L.glowS); sky.uCloudLit.value.set(...L.cloudLit); sky.uCloudDark.value.set(...L.cloudDark);
      sky.uSunDir.value.set(...L.sun.dir); sky.uSunDisc.value.set(...L.sunColor).multiplyScalar(L.sun.moon || L.sun.el < -0.5 ? 0 : 20); sky.uCloud.value = L.cloud; sky.uStars.value = L.stars; sky.uDrift.value = L.hour * 0.35;
      town.uLit.value = L.lit; town.uLamps.value = L.lamps; town.uFlood.value = L.flood;
    },
    dispose() { dome.removeFromParent(); dome.geometry.dispose(); material.dispose(); },
  };
}

export const HAZE_GLSL = /* glsl */`
uniform float uHazeFar, uHazeLow;
vec3 hazeOver(vec3 c, vec3 at){ vec3 v = at - cameraPosition; float l = length(v), thin = 1.0 / (1.0 + max(at.y, 0.0) / uHazeLow), k = 1.0 - exp(-l / uHazeFar * (0.45 + 0.9 * thin)); return mix(c, skyClear(normalize(vec3(v.x, max(abs(v.y) * 0.15, 0.012 * l), v.z))), k); }`;

/** Give a three standard material this air (chains with a shader patch it already has). floodlit: { x, z, r }: also lit by the stadium's lamps inside r. */
export function hazed(material, air, { key = 'hazed', floodlit = null, pit: at = floodlit } = {}) {
  const before = material.onBeforeCompile, was = material.customProgramCacheKey?.bind(material), pit = { value: new THREE.Vector3(at?.x ?? 0, at?.z ?? 0, at?.r ?? 0) };
  material.onBeforeCompile = (sh, r) => {
    before?.call(material, sh, r); Object.assign(sh.uniforms, air.sky, air.town, { uPit: pit });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAirP;').replace('#include <project_vertex>', `#include <project_vertex>
	{ vec4 ap = vec4(transformed, 1.0);
	#ifdef USE_INSTANCING
		ap = instanceMatrix * ap;
	#endif
	vAirP = (modelMatrix * ap).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAirP; uniform float uLit, uLamps, uFlood; uniform vec3 uStreet, uPit;\n${SKY_GLSL}\n${HAZE_GLSL}`)
      .replace('#include <opaque_fragment>', `${floodlit ? `{ vec2 toMid = uPit.xy - vAirP.xz; float inside = smoothstep(uPit.z, uPit.z * 0.9, length(toMid)); vec3 nw = inverseTransformDirection(normal, viewMatrix);
	float f = 0.55 * max(nw.y, 0.0) + 0.45 * max(dot(nw.xz, normalize(toMid + 1e-4)), 0.0) + 0.08; 
	float out2 = max(dot(nw.xz, -normalize(toMid + 1e-4)), 0.0) * step(abs(nw.y), 0.4) * smoothstep(uPit.z * 0.3, uPit.z * 0.45, length(toMid)); float turnA = atan(toMid.y, toMid.x) * 84.0, fy = fract(vAirP.y / 6.2), gap = step(0.3, fy) * step(fy, 0.86) * step(vAirP.y, 24.0) * smoothstep(0.0, 0.08, abs(fract(turnA) - 0.5) - 0.12);
	if (out2 > 0.2) { outgoingLight *= 1.0 - 0.75 * gap; outgoingLight += uStreet * uLamps * gap * (0.35 + 0.35 * fy); }
	outgoingLight += diffuseColor.rgb * uFlood * (f * inside * vec3(1.55, 1.6, 1.7) + uStreet * 0.10 * exp(-vAirP.y / 14.0)); }` : ''}
	outgoingLight = hazeOver(outgoingLight, vAirP);\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `${was ? was() : ''}|${key}|${floodlit ? 'pit' : ''}`; material.needsUpdate = true; return material;
}
