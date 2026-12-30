// The engine's own stadium and field, standing in the city: hazed, lit by its floodlights after dark, with the glow lamps leave in damp air.
//   const S = farStadium(air, { engine: { buildStadium, buildField }, fieldSpec, renderer }); scene.add(S.group);   // engine: the engine's own builders (a kit never imports the engine)
import * as THREE from 'three';
import { SKYLINE } from './config.js';
import { hazed, SKY_GLSL, HAZE_GLSL } from './sky.js';

/** Soft lights that face the camera. list: [{ x, y, z, r, color: [r, g, b] }]; strength follows the uniform given (air.town.uLamps, uFlood). */
export function glows(list, air, strength) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('iAt', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((q) => [q.x, q.y, q.z, q.r])), 4)); g.setAttribute('iColor', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((q) => q.color)), 3)); g.instanceCount = list.length;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...air.sky, ...air.town, uStrength: strength },
    vertexShader: 'attribute vec4 iAt; attribute vec3 iColor; varying vec2 vQ; varying vec3 vC, vP; void main(){ vQ = position.xy; vC = iColor; vec4 w = modelMatrix * vec4(iAt.xyz, 1.0); vP = w.xyz; vec4 p = viewMatrix * w; p.xy += position.xy * iAt.w; p.z += 14.0; gl_Position = projectionMatrix * p; }',
    fragmentShader: `${SKY_GLSL}\n${HAZE_GLSL}\nuniform float uStrength; varying vec2 vQ; varying vec3 vC, vP; void main(){ float r = length(vQ); if (r > 1.0) discard; float k = exp(-r * r * 160.0) * 4.0 + 0.04 / (r + 0.08) * (1.0 - r) * (1.0 - r); float air = exp(-length(vP - cameraPosition) / uHazeFar); gl_FragColor = vec4(vC * k * uStrength * air, 1.0); }` });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'skyline_glows'; mesh.frustumCulled = false; mesh.renderOrder = 5; return mesh;
}

export function farStadium(air, { engine, fieldSpec, renderer = null, device = 'phone', S = SKYLINE } = {}) {
  if (!engine?.buildStadium || !engine.buildField) throw new Error('skyline: pass engine: { buildStadium, buildField } from the engine\'s index.js');
  const { buildStadium, buildField } = engine, C = S.stadium, group = new THREE.Group(); group.name = 'skyline_stadium'; group.position.set(C.at[0], 0.8, C.at[1]); group.rotation.y = C.turn * Math.PI / 180;
  const field = fieldSpec ? buildField(fieldSpec, { device, renderer }) : null, bowl = buildStadium(C.spec, { field: field?.plan, device }); if (field) group.add(field.group); group.add(bowl.group);
  const r = bowl.plan.back + 40, seen = new Set(), own = []; group.updateMatrixWorld(true);
  // the engine shares its plain stadium materials between stadiums, so these are copies
  group.traverse((o) => { if (!o.isMesh || !o.material.isMeshStandardMaterial) return; const lamp = o.name === 'stadium_lamp_heads', from = o.material; if (o.name === 'stadium_ground') { o.visible = false; return; }
    let m = from; if (!seen.has(from)) { if (/^stadium_[0-9a-f]+$/.test(from.name)) { m = from.clone(); m.name = `far_${from.name}`; own.push(m); } hazed(m, air, { floodlit: { x: C.at[0], z: C.at[1], r } }); seen.add(from); from.userData.far = m; } o.material = from.userData.far; if (lamp) o.material.emissiveIntensity = 0; });
  for (const m of seen) delete m.userData.far;
  const lamp = group.getObjectByName('stadium_lamp_heads')?.material, col = new THREE.Color(C.glow), rgb = [col.r, col.g, col.b];
  const lights = bowl.plan.lights.map((l) => ({ x: l.x, y: l.y, z: l.z, r: 46, color: rgb.map((v) => v * 1.25) })); lights.push({ x: 0, y: 26, z: 0, r: 230, color: rgb.map((v) => v * 0.07) });
  // the video board: a lit picture with no words on it
  for (const b of bowl.boards) { const x = b.canvas?.getContext('2d'); if (!x) continue; const w = b.canvas.width, h = b.canvas.height, sky = x.createLinearGradient(0, 0, w, h); sky.addColorStop(0, '#3f6fb0'); sky.addColorStop(1, '#16305e'); x.fillStyle = sky; x.fillRect(0, 0, w, h); x.fillStyle = '#3f8a48'; x.fillRect(w * 0.22, h * 0.3, w * 0.56, h * 0.7); x.fillStyle = '#e8ecf2'; for (let i = 0; i < 6; i++) x.fillRect(w * (0.28 + i * 0.09), h * 0.3, w * 0.006, h * 0.7); x.fillStyle = '#f0c85a'; x.fillRect(w * 0.03, h * 0.2, w * 0.15, h * 0.28); x.fillStyle = '#e8ecf2'; x.fillRect(w * 0.82, h * 0.2, w * 0.15, h * 0.28); b.texture.needsUpdate = true; }
  const halo = glows(lights, air, air.town.uFlood); group.add(halo);
  return { group, bowl, field, halo, set(L) { if (lamp) lamp.emissiveIntensity = 0.4 + 16 * L.flood; for (const b of bowl.boards) b.mesh.material.color.setScalar(0.25 + 0.95 * L.flood); }, dispose() { group.removeFromParent(); bowl.dispose(); field?.dispose(); halo.geometry.dispose(); halo.material.dispose(); for (const m of own) m.dispose(); } };
}
