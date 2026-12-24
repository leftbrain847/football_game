// The army's GPU side: MeshStandardMaterial and its shadow material patched to pose an instanced man from a pose
// texture, and the soft contact blob under him. One program each, whatever the number of kinds and levels.
//
// Attributes. A vertex: position, normal, aSkin (bone0, bone1, weight0, 1 on the far level), aPaint (baked occlusion,
// tone). A man (instanced): iPos (x, y, z, heading), iAnim (frame A, frame B, mix, scale), iMan (side, shade, hit flash, -).
// uPose: RGBA float, 3 texels a bone (the rows of its 3x4), one row a frame.
// The far level reads one bone and one frame: 3 texels a vertex against 12.

import * as THREE from 'three';
import { ARMY } from './army_data.js';

const POSE = /* glsl */`
attribute vec4 aSkin;
attribute vec4 iPos;
attribute vec4 iAnim;
uniform highp sampler2D uPose;
mat4 armyBone(float bone, float frame) {
  int x = int(bone) * 3, y = int(frame);
  return mat4(texelFetch(uPose, ivec2(x, y), 0), texelFetch(uPose, ivec2(x + 1, y), 0), texelFetch(uPose, ivec2(x + 2, y), 0), vec4(0.0, 0.0, 0.0, 1.0));
}
// rows as columns: multiply as vector * matrix
mat4 armySkin() {
  if (aSkin.w > 0.5) return armyBone(aSkin.x, iAnim.z < 0.5 ? iAnim.x : iAnim.y);
  mat4 a = armyBone(aSkin.x, iAnim.x), b = armyBone(aSkin.x, iAnim.y);
  mat4 m = a + (b - a) * iAnim.z;
  if (aSkin.z < 0.999) {
    a = armyBone(aSkin.y, iAnim.x); b = armyBone(aSkin.y, iAnim.y);
    mat4 n = a + (b - a) * iAnim.z;
    m = m * aSkin.z + n * (1.0 - aSkin.z);
  }
  return m;
}
vec3 armyTurn(vec3 v) {
  float c = cos(iPos.w), s = sin(iPos.w);
  return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s);
}
`;

const PLACE = 'vec3 transformed = armyTurn((vec4(position, 1.0) * armyM).xyz * iAnim.w) + iPos.xyz;';

/** shared: { uPose: { value: DataTexture }, uSides: { value: [Color] } } */
export function armyMaterial(shared, cfg = ARMY) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: cfg.roughness, metalness: cfg.metalness });
  const u = {
    uAo: { value: new THREE.Vector2(cfg.aoColor, cfg.aoIndirect) },
    uFlash: { value: new THREE.Vector2(cfg.hit.mix, cfg.hit.glow) },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
${POSE}
attribute vec2 aPaint;
attribute vec4 iMan;
uniform vec3 uSides[${cfg.maxSides}];
uniform vec2 uAo;
uniform vec2 uFlash;
varying vec3 vArmyColor;
varying vec2 vArmyLight;`)
      .replace('#include <beginnormal_vertex>', `mat4 armyM = armySkin();
vec3 objectNormal = armyTurn(normalize((vec4(normal, 0.0) * armyM).xyz + vec3(0.0, 1e-6, 0.0)));`)
      .replace('#include <begin_vertex>', `${PLACE}
float armyFlash = iMan.z;
vec3 side = uSides[int(iMan.x)] * iMan.y * aPaint.y * mix(1.0, aPaint.x, uAo.x);
vArmyColor = mix(side, vec3(1.0), armyFlash * uFlash.x);
vArmyLight = vec2(mix(1.0, aPaint.x, uAo.y), armyFlash * uFlash.y);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vArmyColor;\nvarying vec2 vArmyLight;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vArmyColor;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(vArmyLight.y);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vArmyLight.x;\nreflectedLight.indirectSpecular *= vArmyLight.x;');
  };
  m.customProgramCacheKey = () => `army_${cfg.maxSides}`;
  return m;
}

export function armyDepthMaterial(shared) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${POSE}`)
      .replace('#include <begin_vertex>', `mat4 armyM = armySkin();\n${PLACE}`);
  };
  m.customProgramCacheKey = () => 'army_depth';
  return m;
}

/** A flat disc of shade: a unit quad on the ground, faded from the middle, no texture. iBlob: x, y, z, radius. */
export function armyBlobMaterial(cfg = ARMY) {
  const m = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: cfg.blob.strength, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 iBlob;\nvarying vec2 vBlob;')
      .replace('#include <begin_vertex>', 'vBlob = position.xz;\nvec3 transformed = position * iBlob.w + iBlob.xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBlob;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat armyR = max(0.0, 1.0 - dot(vBlob, vBlob));\ndiffuseColor.a *= armyR * armyR * (1.6 - 0.6 * armyR);');
  };
  m.customProgramCacheKey = () => 'army_blob';
  return m;
}
