// What the office is made of: oak boards, walnut, plaster, metal, paper, each a three standard material lit by the light worked out ahead
// (bake.js), with polished things showing a kept reflection of the room and the view.
import * as THREE from 'three';
import { OFFICE } from './config.js';

const vec = (hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
const TV_GLSL = /* glsl */`
uniform sampler2D uTv; uniform mat4 uTvAt; uniform float uTvOn;
/* the television as seen from p along r, blurred */
vec3 tvSeen(vec3 p, vec3 r, float lod, float soft){ vec3 o = (uTvAt * vec4(p, 1.0)).xyz, d = mat3(uTvAt) * r; if (uTvOn <= 0.0 || o.z <= 0.0 || d.z >= -1e-5) return vec3(0.0); vec2 q = o.xy - d.xy * (o.z / d.z) + 0.5, m = smoothstep(vec2(-soft), vec2(soft), q) * smoothstep(vec2(-soft), vec2(soft), 1.0 - q); return textureLod(uTv, clamp(q, 0.0, 1.0), lod).rgb * (m.x * m.y * uTvOn); }
`;
const COMMON = /* glsl */`
${TV_GLSL}varying float vTv;
varying vec4 vLight; varying vec3 vP, vWN; uniform vec3 uSkyE, uCityE, uLampE;
float oH(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float oN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(oH(i), oH(i + vec2(1, 0)), f.x), mix(oH(i + vec2(0, 1)), oH(i + vec2(1, 1)), f.x), f.y); }
float oF(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * oN(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
/* wood along y (metres): growth rings bent by slow noise, pores as short dark lines. Returns tone 0..1 and pore depth */
vec2 wood(vec2 p, float id, float px){ vec2 q = p + vec2(id * 13.7, id * 41.3); float bend = oF(vec2(q.x * 5.0, q.y * 0.55)) * 1.6, ring = sin((q.x * 24.0 + bend * 9.0) * 3.0) * 0.5 + 0.5; ring = mix(ring, 0.5, smoothstep(0.004, 0.02, px));
  float streak = oF(vec2(q.x * 90.0, q.y * 2.2)), pore = smoothstep(0.62, 0.8, oN(vec2(q.x * 900.0, q.y * 26.0))) * (1.0 - smoothstep(0.0006, 0.003, px)); return vec2(clamp(0.25 * ring + 0.75 * streak + 0.12 * (oN(q * 1.1) - 0.5), 0.0, 1.0), pore); }
`;
const BODY = {
  plain: '', paint: '{ float px = length(fwidth(vP)); vec2 q = abs(vWN.y) > 0.6 ? vP.xz : vec2(vP.x + vP.z, vP.y); diffuseColor.rgb *= 0.985 + 0.03 * oN(q * 1.7); }',
  // boards run away from the eye towards the corner; each has its own tone, a hair of a gap and eased edges
  floor: (C) => `{ vec2 q = vP.xz, w = fwidth(q) + 1e-5; float n = floor(q.x / ${C.board.toFixed(3)}), along = q.y / ${C.length.toFixed(3)} + oH(vec2(n, 3.0)) * 7.0, id = oH(vec2(n, floor(along))), px = max(w.x, w.y); vec2 g = wood(q, id * 9.0 + n, px);
    vec3 c = mix(${vec(C.oak[0])}, ${vec(C.oak[1])}, clamp(g.x * 0.9 + (id - 0.5) * 0.45 + 0.05, 0.0, 1.0)); c *= 0.9 + 0.2 * id; c *= 1.0 - 0.35 * g.y;
    float ex = (0.5 - abs(fract(q.x / ${C.board.toFixed(3)}) - 0.5)) * ${C.board.toFixed(3)}, ey = (0.5 - abs(fract(along) - 0.5)) * ${C.length.toFixed(3)}; float gap = max(clamp((0.0012 - ex) / w.x + 0.5, 0.0, 1.0) * min(1.0, 0.0024 / w.x), clamp((0.0012 - ey) / w.y + 0.5, 0.0, 1.0) * min(1.0, 0.0024 / w.y)); c *= 1.0 - 0.75 * gap; diffuseColor.rgb = c;
    oRough = 0.8 + 0.4 * g.x + 0.5 * gap; float side = (fract(q.x / ${C.board.toFixed(3)}) - 0.5) * 2.0; oTilt = vec3((id - 0.5) * 0.008 + 0.02 * side * pow(abs(side), 24.0) * (1.0 - smoothstep(0.004, 0.02, w.x)), 0.0, (oH(vec2(id, 4.0)) - 0.5) * 0.004); }`,
  walnut: (C) => `{ vec2 q = (uDesk * vec4(vP, 1.0)).zx; float px = max(length(dFdx(q)), length(dFdy(q))); vec2 g = wood(q * vec2(0.8, 0.8), floor((q.x + 3.0) / 0.187) * 1.7, px); diffuseColor.rgb = mix(${vec(C.walnut[0])}, ${vec(C.walnut[1])}, smoothstep(0.05, 0.95, g.x)) * (1.0 - 0.4 * g.y); oRough = 0.85 + 0.35 * g.x; }`,
  grille: '{ vec2 q = vP.xz; float u = vR.z < vR.x ? vR.x : vR.z, w = fwidth(u) + 1e-5, f = abs(fract(u / 0.012) - 0.5) * 0.012; float bar = mix(clamp((0.0032 - f) / w + 0.5, 0.0, 1.0), 0.53, smoothstep(0.004, 0.012, w)); diffuseColor.rgb = mix(vec3(0.006), vec3(0.52), bar); oRough = 1.0; }',
};

/** The light of the moment and the kept reflections, shared by every material. */
export function officeUniforms() { const v = () => ({ value: new THREE.Vector3() }), m = () => ({ value: new THREE.Matrix4() }), t = () => ({ value: null }); return { uSkyE: v(), uCityE: v(), uLampE: v(), uShine: { value: 1 }, uFloorPic: t(), uFloorAt: m(), uLeftPic: t(), uRightPic: t(), uDesk: m(), uRoom: m(), uTv: t(), uTvAt: m(), uTvOn: { value: 0 }, uTvLight: { value: 0 } }; }

export function officeMaterial(kind, U, o = {}, { body = 'plain', cfg = null, mirror = false } = {}) {
  const m = new THREE.MeshStandardMaterial(o), code = typeof BODY[body] === 'function' ? BODY[body](cfg) : BODY[body]; m.name = `office_${kind}`;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aLight; attribute float aTv; varying float vTv; varying vec4 vLight; varying vec3 vP, vWN, vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = aLight; vTv = aTv; vR = position; vP = (modelMatrix * vec4(position, 1.0)).xyz; vWN = mat3(modelMatrix) * normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}\nvarying vec3 vR; uniform mat4 uDesk, uFloorAt; uniform float uShine, uTvLight; uniform sampler2D uFloorPic;`)
      .replace('#include <map_fragment>', `#include <map_fragment>\nfloat oRough = 1.0; vec3 oTilt = vec3(0.0);\n${code}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * oRough, 0.03, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(oTilt, 0.0)).xyz);')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
	irradiance += PI * (uSkyE * vLight.x + uCityE * vLight.y + uLampE * vLight.z);
	if (uTvOn > 0.0) irradiance += PI * vTv * uTvOn * uTvLight * textureLod(uTv, vec2(0.5), 16.0).rgb; // the picture's mean colour lights the room
	#ifdef USE_ENVMAP
		iblIrradiance = vec3(0.0); radiance *= uShine * smoothstep(0.0, 0.5, vLight.w) ${mirror ? '* 0.0' : ''};
	#endif`)
      .replace('#include <opaque_fragment>', `${mirror ? `{ // varnish over oak: the kept picture of what stands above it, softer the further it had to come
	vec4 c = uFloorAt * vec4(vP + vec3(oTilt.x, 0.0, oTilt.z) * 6.0, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5; uv.x = 1.0 - uv.x; vec3 V = normalize(cameraPosition - vP); float fres = 0.035 + 0.965 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0); vec3 pic = vec3(0.0); float sum = 0.0;
	for (int i = -3; i <= 3; i++) { float k = exp(-float(i * i) * 0.18); vec2 at = uv + vec2(float(i) * 0.0016, float(i) * 0.011) * oRough; pic += k * textureLod(uFloorPic, at, 2.6).rgb; sum += k; } pic += sum * tvSeen(vP, reflect(-V, normalize(vec3(oTilt.x, 1.0, oTilt.z))), 3.2, 0.05); outgoingLight += pic / sum * fres * ${(cfg.coat).toFixed(3)} * uShine; }` : body === 'walnut' ? `{ vec3 V = normalize(cameraPosition - vP), n = inverseTransformDirection(normal, viewMatrix); outgoingLight += tvSeen(vP, reflect(-V, n), 4.0, 0.09) * (0.04 + 0.96 * pow(1.0 - clamp(dot(V, n), 0.0, 1.0), 5.0)); }` : ''}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `office_${body}_${mirror}`; return m;
}

/** Window glass: nothing of its own but a kept reflection of the lit room, stronger at a glance. */
export function glassMaterial(U, side, C = OFFICE) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, uniforms: { uPic: side === 'left' ? U.uLeftPic : U.uRightPic, uFloorAt: U.uFloorAt, uTv: U.uTv, uTvAt: U.uTvAt, uTvOn: U.uTvOn, uK: { value: C.glass.mirror } },
    vertexShader: 'varying vec3 vP, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `${TV_GLSL}` + 'uniform sampler2D uPic; uniform mat4 uFloorAt; uniform float uK; varying vec3 vP, vN; void main(){ vec4 c = uFloorAt * vec4(vP, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5; uv.x = 1.0 - uv.x; float a = abs(dot(normalize(cameraPosition - vP), normalize(vN))), f = 0.075 + 0.925 * pow(1.0 - a, 5.0); vec3 r = 0.6 * texture2D(uPic, uv).rgb + 0.4 * texture2D(uPic, uv + vec2(0.0035, 0.0012)).rgb; r += tvSeen(vP, reflect(normalize(vP - cameraPosition), normalize(vN)), 2.0, 0.02); r = r / (1.0 + 0.45 * max(r.r, max(r.g, r.b))); gl_FragColor = vec4(r * f * uK, 0.93 - f * 0.8);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
}

/** The set's screen: its picture on black glass that still catches the room. */
export function screenMaterial(U) {
  const m = officeMaterial('screen', U, { color: '#050506', roughness: 0.16 }), before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { before(sh, r); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPic;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPic = uv;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPic;').replace('#include <emissivemap_fragment>', 'if (uTvOn > 0.0) totalEmissiveRadiance = texture2D(uTv, vPic).rgb * uTvOn;'); };
  m.customProgramCacheKey = () => 'office_screen'; return m;
}
