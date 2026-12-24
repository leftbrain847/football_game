// The toy-soldier army: hundreds of animated men in a handful of draws. The game keeps the simulation; each frame it
// says where every man is and what he is doing, and this draws them: one instanced mesh per kind and level of detail,
// both sides in the same draws, poses read on the GPU from a texture, plus one draw of contact blobs.
//
//   const data = readArmyData(json, arrayBuffer);                                     // src/army_data.js
//   const army = createArmy(data, { max: 700, sides: ['#2f6fde', '#d8432f'], scale: 1.25 }); scene.add(army.group);
//   army.begin(dt);
//   army.put(slot, kind, side, x, y, z, heading, action, speed, actT);                // action: ARMY_ACTIONS index;
//   army.end(camera, viewportHeight);                                                 //   actT: s into it, or -1
//   (put's last two, optional: a blow's period in s and the share of it at which it lands; the clip is lined up to that)
//
// Positions are the scene's own (leave army.group where it is). `slot` (0 .. max-1) is a man's own number for as long as
// he lives: his clip, step and size hang on it. Heading is radians about +y, 0 facing +z. Nothing is allocated per frame.

import * as THREE from 'three';
import { ARMY, ARMY_ACTIONS, armyHash, armyLevel, armyRestCentres, armyVertices, createArmyClips, fitArmyBudget, poseMatrices } from './army_data.js';
import { armyBlobMaterial, armyDepthMaterial, armyMaterial } from './army_shader.js';

export * from './army_data.js';

const STRIDE = 12, LEVELS = 3, BUCKETS = 256;
const HIT = ARMY_ACTIONS.indexOf('hit'), FALL = ARMY_ACTIONS.indexOf('fall');

// An instanced buffer whose upload covers only the used part, with one range object for good: three's own
// clearUpdateRanges would empty the list and make addUpdateRange allocate every frame.
function instanced(max, stride) {
  const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(max * stride), stride);
  buffer.setUsage(THREE.DynamicDrawUsage);
  buffer.updateRanges.push({ start: 0, count: max * stride });
  buffer.clearUpdateRanges = () => {};
  return buffer;
}
function upload(mesh, buffer, n) {
  mesh.geometry.instanceCount = n; mesh.visible = n > 0;
  if (n > 0) { buffer.updateRanges[0].count = n * buffer.stride; buffer.needsUpdate = true; }
}

export function createArmy(data, o = {}) {
  const cfg = { ...ARMY, ...o.cfg }, max = o.max ?? cfg.max, scale = o.scale ?? 1;
  cfg.trisBudget = o.trisBudget ?? cfg.trisBudget;
  const nK = data.kinds.length, B = data.bones.length;
  const matrices = poseMatrices(data), rest = armyRestCentres(data, matrices), nC = data.clips.length;
  const pose = new THREE.DataTexture(matrices, B * 3, data.frames, THREE.RGBAFormat, THREE.FloatType);
  pose.needsUpdate = true;
  const sides = Array.from({ length: cfg.maxSides }, (_, i) => new THREE.Color(o.sides?.[i] ?? '#888888'));
  const shared = { uPose: { value: pose }, uSides: { value: sides } };
  const material = armyMaterial(shared, cfg), depth = armyDepthMaterial(shared), blobMaterial = armyBlobMaterial(cfg);
  const group = new THREE.Group(); group.name = 'army';

  const meshes = [], buffers = [], lodTris = new Int32Array(nK * LEVELS);
  data.kinds.forEach((kind, k) => kind.lods.forEach((lod, level) => {
    const v = armyVertices(lod, data.unit, level === 2), g = new THREE.InstancedBufferGeometry(), buffer = instanced(max, STRIDE);
    g.setIndex(new THREE.BufferAttribute(lod.index.slice(), 1));
    g.setAttribute('position', new THREE.BufferAttribute(v.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(v.normal, 3, true));
    g.setAttribute('aSkin', new THREE.BufferAttribute(v.skin, 4));
    g.setAttribute('aPaint', new THREE.BufferAttribute(v.paint, 2, true));
    ['iPos', 'iAnim', 'iMan'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
    g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, material);
    mesh.name = `army_${kind.name}_${level}`; mesh.frustumCulled = false; mesh.visible = false; // culled a man at a time, below
    mesh.customDepthMaterial = depth; mesh.castShadow = cfg.castShadow[level]; mesh.receiveShadow = true;
    meshes.push(mesh); buffers.push(buffer); lodTris[k * LEVELS + level] = lod.tris; group.add(mesh);
  }));

  const quad = new THREE.InstancedBufferGeometry(), blobs = instanced(max, 4);
  quad.setIndex([0, 2, 1, 1, 2, 3]);
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1], 3));
  quad.setAttribute('iBlob', new THREE.InterleavedBufferAttribute(blobs, 4, 0));
  quad.instanceCount = 0;
  const blob = new THREE.Mesh(quad, blobMaterial);
  blob.name = 'army_blobs'; blob.frustumCulled = false; blob.visible = false; blob.renderOrder = -1;
  group.add(blob);

  const clips = createArmyClips(data, max, cfg);
  // this frame's men, by the order they were put
  const slots = new Uint16Array(max), kinds = new Uint8Array(max), side = new Uint8Array(max), action = new Uint8Array(max);
  const at = new Float32Array(max * 4);
  // the men in view
  const seen = new Uint16Array(max), level = new Uint8Array(max), order = new Uint16Array(max), bucket = new Uint8Array(max), bins = new Int32Array(BUCKETS);
  const wanted = new Int8Array(max).fill(-1); // by slot: the level asked for last frame (the hold band)
  const counts = new Int32Array(nK * LEVELS);
  const size = new Float32Array(max), shade = new Float32Array(max);
  for (let s = 0; s < max; s++) { size[s] = scale * (1 + cfg.vary.height * (armyHash(s, 3) * 2 - 1)); shade[s] = 1 + cfg.vary.shade * (armyHash(s, 4) * 2 - 1); }
  const view = new THREE.Matrix4(), planes = new Float64Array(24); // the frustum: 6 x (normal, constant)
  const stats = { units: 0, drawn: 0, culled: 0, levels: [0, 0, 0], tris: 0, draws: 0 };
  const trisOf = (i, l) => lodTris[kinds[seen[i]] * LEVELS + l];
  let n = 0;

  // three's Frustum boxes numbers on the heap every time it is set; these are its planes in a typed array
  function setPlanes(m) {
    for (let p = 0; p < 6; p++) {
      const row = p >> 1, sign = p & 1 ? -1 : 1;
      const a = m[3] + sign * m[row], b = m[7] + sign * m[4 + row], c = m[11] + sign * m[8 + row], d = m[15] + sign * m[12 + row];
      const len = Math.sqrt(a * a + b * b + c * c) || 1;
      planes[p * 4] = a / len; planes[p * 4 + 1] = b / len; planes[p * 4 + 2] = c / len; planes[p * 4 + 3] = d / len;
    }
  }
  function inView(x, y, z, r) {
    for (let p = 0; p < 24; p += 4) if (planes[p] * x + planes[p + 1] * y + planes[p + 2] * z + planes[p + 3] < -r) return false;
    return true;
  }

  function end(camera, viewportHeight) {
    camera.updateMatrixWorld();
    setPlanes(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements);
    const e = camera.matrixWorld.elements, ortho = camera.isOrthographicCamera === true;
    // pixels a metre at 1 m (perspective) or anywhere (orthographic)
    const pxm = viewportHeight * camera.projectionMatrix.elements[5] / 2;
    let v = 0;
    bins.fill(0);
    for (let i = 0; i < n; i++) {
      const kind = data.kinds[kinds[i]], h = kind.height * scale, x = at[i * 4], y = at[i * 4 + 1], z = at[i * 4 + 2];
      if (!inView(x, y + h / 2, z, h + cfg.cullMargin)) continue;
      const dx = x - e[12], dy = y + h / 2 - e[13], dz = z - e[14];
      const px = ortho ? h * pxm : h * pxm / Math.max(0.01, Math.sqrt(dx * dx + dy * dy + dz * dz));
      const s = slots[i], l = armyLevel(px, wanted[s], cfg);
      wanted[s] = l;
      seen[v] = i; level[v] = l;
      bins[bucket[v] = Math.min(BUCKETS - 1, px | 0)]++; v++;
    }
    // smallest on screen (farthest) first, by counting
    for (let b = 0, sum = 0; b < BUCKETS; b++) { const c = bins[b]; bins[b] = sum; sum += c; }
    for (let i = 0; i < v; i++) order[bins[bucket[i]]++] = i;
    stats.tris = fitArmyBudget(level, order, v, trisOf, cfg.trisBudget);

    counts.fill(0); stats.levels[0] = stats.levels[1] = stats.levels[2] = 0;
    for (let j = 0; j < v; j++) {
      const i = seen[j], s = slots[i], k = kinds[i], l = level[j], mesh = k * LEVELS + l;
      const a = buffers[mesh].array, p = counts[mesh]++ * STRIDE;
      a[p] = at[i * 4]; a[p + 1] = at[i * 4 + 1]; a[p + 2] = at[i * 4 + 2]; a[p + 3] = at[i * 4 + 3];
      a[p + 4] = clips.frameA[s]; a[p + 5] = clips.frameB[s]; a[p + 6] = clips.mix[s]; a[p + 7] = size[s];
      a[p + 8] = side[i]; a[p + 9] = shade[s];
      a[p + 10] = action[i] === HIT ? Math.max(0, 1 - clips.clock[s] / cfg.hit.seconds) : 0;
      const b = blobs.array, q = j * 4;
      let bx = at[i * 4], bz = at[i * 4 + 2], r = data.kinds[k].radius * size[s] * cfg.blob.radius;
      if (action[i] === FALL) { // the shade follows him down
        const c = data.clips[clips.clip[s]], u = Math.min(1, clips.clock[s] * data.fps / Math.max(1, c.frames - 1)), o = (k * nC + c.id) * 2;
        const x = rest[o] * size[s] * u, z = rest[o + 1] * size[s] * u, cos = Math.cos(at[i * 4 + 3]), sin = Math.sin(at[i * 4 + 3]);
        bx += x * cos + z * sin; bz += z * cos - x * sin; r *= 1 + (cfg.blob.fallen - 1) * u;
      }
      b[q] = bx; b[q + 1] = at[i * 4 + 1] + cfg.blob.lift; b[q + 2] = bz; b[q + 3] = r;
      stats.levels[l]++;
    }
    stats.draws = 0;
    for (let m = 0; m < meshes.length; m++) { upload(meshes[m], buffers[m], counts[m]); if (counts[m]) stats.draws++; }
    upload(blob, blobs, v); if (v) stats.draws++;
    stats.units = n; stats.drawn = v; stats.culled = n - v;
  }

  return {
    group, material, depthMaterial: depth, clips,
    /** This army's own knobs (a copy of ARMY): levels and budget can be changed while it runs. */
    cfg,
    begin(dt) { n = 0; clips.begin(dt); },
    put(slot, kind, sideIndex, x, y, z, heading, act, speed, actT, period = 0, blowAt = 0.5) {
      if (n >= max || slot >= max || slot < 0) return;
      const g = clips.given; g[0] = speed; g[1] = actT; g[2] = period; g[3] = blowAt; clips.play(slot, kind, act); // no fractions passed on (src/army_data.js)
      slots[n] = slot; kinds[n] = kind; side[n] = sideIndex; action[n] = act;
      at[n * 4] = x; at[n * 4 + 1] = y; at[n * 4 + 2] = z; at[n * 4 + 3] = heading;
      n++;
    },
    end,
    setSide(i, colour) { sides[i].set(colour); },
    /** The last end()'s numbers (one object, reused). tris: the men only, no blobs or shadows. */
    stats: () => stats,
    /**
     * Every mesh, switched on with one man of no size, so a compile or a first render behind a title screen makes the
     * shaders (shadow ones too, if that render has shadows) and sends the meshes up. The next end() puts them right.
     */
    prime() {
      const all = [...meshes, blob], arrays = [...buffers, blobs];
      all.forEach((mesh, i) => { arrays[i].array.fill(0, 0, arrays[i].stride); upload(mesh, arrays[i], 1); });
      return all;
    },
    dispose() {
      for (const m of [...meshes, blob]) { m.geometry.dispose(); group.remove(m); }
      material.dispose(); depth.dispose(); blobMaterial.dispose(); pose.dispose(); group.removeFromParent();
    },
  };
}
