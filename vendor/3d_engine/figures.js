// Figures: rigged people dressed by a kit's outfit, shaped by character specs, in detail levels, for crowds.
//
//   const assets = await loadFigureAssets({ body: 'kits/football/assets/players/body.gltf', skins: { light: url, ... } });
//   const assets = await readFigureAssets({ body: 'players/body.gltf', read, skins: { light: bytes } });   // no request code
//   const team = teamCache();                                       // shared per team: atlas, outfit material, pieces
//   const fig = makeFigure(assets, { spec, skin: 'dark', outfit, team, names, device: 'phone' });
//   scene.add(fig.root);  fig.update(camera.position);              // each frame (or when the camera moves): detail level
//
// The body asset is one skinned glTF (players.py): meshes `body` (full), `body_lod1`, `body_lod2`, `eyes`, on one
// skeleton, plus `<name>.morphs.json/.bin` (a sparse morph set for the character controls it supports). An outfit (a
// kit's recipe; kits/football/outfit.js) gives garments for gear.js, a material recipe, atlas items, prints and rigid
// pieces (a helmet). Geometry is shared by every figure with the same body spec and outfit shape; materials by every
// figure on a team (a figure's own prints ride a cheap clone).
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { parseGltf, dataUriBytes } from './gltf.js';
import { readUrl, textureUrl } from './asset_urls.js';
import { applyCharacter, bakeGeometry, morphWeights } from './characters.js';
import { prepareFaceAssets, bakeFace, faceParts, FACE_RENDER } from './face_render.js';
import { LOAD_MARKS, timed, addSpan } from './load_marks.js';
import { remapIndex } from './face_subdiv.js';
import { denoiseMorphs, rideBones } from './morph_denoise.js';
import { createClothSim } from './cloth.js';
import { HAIR_STRANDS } from './hair_strands.js';
import { applyBodyFat, withFatMorphs } from './body_fat.js';
import { armAbduction, abductArms } from './arm_pose.js';
import { JOINT_SKIN, installJointSkin, centreJoints, jointTransform } from './joint_skin.js';
import { addExpressions, followMorphs, mouthBag, teethMesh, shadeTeeth, expressionWeights, EXPRESSIONS } from './expressions.js';
import {
  GEAR, dequantizeSkinned, readMorphSet, mergeMorphSets, attachMorphs, morphJoints, restJoints, gearContext, garmentShell, mergeShells, coverBody,
  weldMap, comp, loftShell, panelShell, bodyProfile, bodyMeasures, garmentMaterial, outfitFor, textAtlas, blockGlyph, attachToBone, pickLod, paintedShellMaterial, sceneCost,
} from './gear.js';

export const FIGURES = {
  /** Which body mesh each detail level uses, per device. */
  levels: { phone: ['body', 'body_lod1', 'body_lod2'], desktop: ['body', 'body_lod1', 'body_lod2'] },
  /** Rigid pieces' detail per level. */
  pieceDetail: ['near', 'far', 'far'],
  /** Eyes only at the nearest level. */
  eyesUpTo: 0,
  /**
   * Skin shading. The skin textures are small (phone memory), so up close the shader adds what they lack: `sharpen`
   * (an unsharp mask of the colour at the texture's own texel, `texel` px) and pores fixed to the body's rest shape:
   * `pores` (strength), `poreCells` (cells per metre), `pits` (0..1: higher, fewer and smaller pits), `grain` (the fine
   * texture between them), `depth` (bump height in metres at strength 1) and `poreRough` (pores are a touch rougher).
   * `regions` scales them per body region (SKIN_REGIONS): pores (×), size (× the cell), rough (+). All of it fades with
   * distance on its own, so far figures cost the same. tools/closeup_lab.html has a slider for each.
   */
  skin: {
    /** Specular strength: scales F0 (0.04 by default; skin's is ~0.028). farRough: roughness the pores add once they're under a pixel. */
    spec: 0.7, farRough: 0.16,
    roughness: 0.27, normalScale: 0.41, sharpen: 1.26, texel: 512, pores: 0.72, poreCells: 1950, pits: 0.88, grain: 0.5, depth: 0.00055, poreRough: 0.07,
    regions: {
      head: { pores: 1, size: 1, rough: 0 }, neck: { pores: 0.8, size: 1.1, rough: 0 }, torso: { pores: 0.7, size: 1.25, rough: 0.02 },
      arms: { pores: 0.6, size: 1.1, rough: 0.02 }, hands: { pores: 0.5, size: 0.6, rough: 0.04 }, legs: { pores: 0.6, size: 1.2, rough: 0.02 },
      feet: { pores: 0.5, size: 0.8, rough: 0.05 }, joints: { pores: 1.3, size: 0.75, rough: 0.06 },
    },
  },
  /** Which region (SKIN_REGIONS) a bone's skin is in: the first pattern its name matches (anything else: torso). */
  /**
   * MakeHuman's ethnic face blends are its whole-body ethnic targets cut down to the head (tools/football/players.py
   * FACE_MASK: these bones' skin weights). The cut kept each body's height change, so at full strength the head rode
   * up or down on a stretched neck (African +88 mm, Asian -108 mm). levelFaceBlends takes that lift out at load, anchored
   * at the bottom of the head (`anchor` m up from its lowest full-weight vertex), and zeroes their joint moves.
   */
  faceBlends: { targets: ['macro/face-african', 'macro/face-asian', 'macro/face-caucasian'], mask: { Head: 1, Neck1: 0.6, Neck: 0.2 }, anchor: 0.03 },
  skinBones: { head: '^Head$', neck: '^Neck', hands: '(Hand|Finger|Thumb)', arms: '(Arm|Shoulder)$', feet: '(Foot|Toe)', legs: '(UpLeg|Leg)$' },
  /** Bone pairs whose shared skin is a joint (creases, finer skin), and how strongly a 50/50 share counts. */
  skinJoints: [['LeftArm', 'LeftForeArm'], ['RightArm', 'RightForeArm'], ['LeftForeArm', 'LeftHand'], ['RightForeArm', 'RightHand'],
    ['LeftHand', 'LeftFingerBase'], ['RightHand', 'RightFingerBase'], ['LeftFingerBase', 'LeftHandFinger1'], ['RightFingerBase', 'RightHandFinger1'],
    ['LeftHand', 'LThumb'], ['RightHand', 'RThumb'], ['LeftUpLeg', 'LeftLeg'], ['RightUpLeg', 'RightLeg'], ['LeftLeg', 'LeftFoot'], ['RightLeg', 'RightFoot']],
  skinJointGain: 1.4,
  eye: { iris: '#4a3324', sclera: '#e9e4dc', size: 128 },
  /** Bones left out of the body's torso profile (gear.js bodyProfile): the arms. */
  limbs: ['LeftArm', 'LeftForeArm', 'LeftHand', 'LThumb', 'LeftFingerBase', 'LeftHandFinger1', 'RightArm', 'RightForeArm', 'RightHand', 'RThumb', 'RightFingerBase', 'RightHandFinger1'],
  /** A relaxed hand at rest (clips set their own): bone -> [axis (bone space), degrees]. */
  restCurl: { LeftHandFinger1: [[0, 0, 1], 28], RightHandFinger1: [[0, 0, 1], -28], LThumb: [[0, 0, 1], 10], RThumb: [[0, 0, 1], -10] },
};

/**
 * Load the body asset, its morph set and skin textures by URL. o: { body: url of the .gltf, morphs (default: beside
 * it), skins: { tone: url }, normal: url, read: async (url) => ArrayBuffer (for node), textures: false to skip images }.
 * Files are read through three's FileLoader and images through its TextureLoader unless `read` is given (images still
 * load by URL). A game that must bundle no request code calls readFigureAssets instead (this function references
 * src/asset_urls.js; that one does not).
 */
export function loadFigureAssets(o) {
  return readFigureAssets({ ...o, read: o.read || readUrl, texture: o.texture || textureUrl });
}

/**
 * The same assets from bytes the caller supplies, with no request code anywhere on the path. o: {
 *   body: path of the .gltf (its directory is where the buffer and morph set are read from),
 *   read: async (path) => ArrayBuffer (the .gltf, its .bin, the morph set, and skins given as paths),
 *   gltf: an already-parsed glTF ({ scene }) instead of reading `body`; parse: async (bytes, { read, base }) => { scene }
 *     (default: src/gltf.js parseGltf; pass three's GLTFLoader.parseAsync if you prefer it),
 *   morphs: { json, bin } paths (default: <body>.morphs.json / .bin beside it) or { set } (a readMorphSet result),
 *     plus extra: [{ json, bin }, ...] optional sets packed against the same body, merged in (gear.js mergeMorphSets;
 *     e.g. a kit's morphSets.full, every control's targets for a designer, which a game need not download),
 *   skins: { tone: image }, normal: image, where an image is a THREE.Texture, an ImageBitmap / image / canvas, bytes
 *     (ArrayBuffer, typed array, Blob), a data: URL, or a path read through `read`,
 *   texture: async (url) => THREE.Texture for images given as paths (loadFigureAssets sets TextureLoader's),
 *   decode: async (bytes, mime) => ImageBitmap (default createImageBitmap), textures: false to skip images,
 *   denoise: false to keep coarse morph targets as packed (src/morph_denoise.js) }.
 */
export async function readFigureAssets(o) {
  const read = o.read || (() => { throw new Error('readFigureAssets needs read (or gltf and morphs.set)'); });
  const body = o.body || '', base = body.replace(/[^/]*$/, ''), stem = body.replace(/^.*\//, '').replace(/\.gltf$/, '');
  const readSet = (json, bin) => Promise.all([read(json), read(bin)]).then(([mj, mb]) => readMorphSet(JSON.parse(new TextDecoder().decode(mj)), mb));
  const [gltf, own, ...extra] = await Promise.all([
    o.gltf || read(body).then((bytes) => (o.parse || parseGltf)(bytes, { read, base })),
    o.morphs?.set || readSet(o.morphs?.json || `${base}${stem}.morphs.json`, o.morphs?.bin || `${base}${stem}.morphs.bin`),
    ...(o.morphs?.extra || []).map((e) => e.set || readSet(e.json, e.bin)),
  ]);
  const set = extra.length ? mergeMorphSets(own, ...extra) : own;
  const meshes = {}; let skeleton = null;
  gltf.scene.traverse((m) => { if (m.isSkinnedMesh) { meshes[m.name] = m; skeleton ||= m.skeleton; } });
  const unitOf = (n) => set.meshes[n] || set.meshes.body || { unit: [1, 1, 1], offset: [0, 0, 0] };
  for (const [n, m] of Object.entries(meshes)) dequantizeSkinned(m, unitOf(n).unit, unitOf(n).offset);
  if (o.denoise !== false) { rideBones(set, meshes); denoiseMorphs(set, meshes); } // coarse int8 targets (the macros) back to smooth shapes
  for (const [n, m] of Object.entries(meshes)) if (set.meshes[n]) attachMorphs(m.geometry, set, n);
  const image = (src) => textureFrom(src, { read, texture: o.texture, decode: o.decode });
  const skins = {};
  if (o.textures !== false && o.skins) {
    for (const [tone, src] of Object.entries(o.skins)) { const t = await image(src); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; skins[tone] = t; }
  }
  let normal = null;
  if (o.textures !== false && o.normal) { normal = await image(o.normal); normal.flipY = false; }
  levelFaceBlends(set, meshes);
  return prepareSkinRegions(prepareFaceAssets({ gltf, meshes, skeleton, morphs: set, skins, normal, joints: restJoints(Object.values(meshes)[0]), cache: new Map(), materials: new Map() }));
}

/**
 * Take the head's lift out of the ethnic face blends (FIGURES.faceBlends): each vertex loses the anchor's move times
 * the mask weight the build cut it with, so the neck no longer stretches and only the face's shape is left. Meshes
 * without the masked bones (the eyes) ride the head whole. Changes the morph set in place; returns { target: lift }.
 */
export function levelFaceBlends(set, meshes, F = FIGURES.faceBlends) {
  const body = meshes.body, mb = set.meshes.body, out = {};
  if (!body || !mb) return out;
  const maskOf = (mesh) => {
    const names = mesh.skeleton.bones.map((b) => b.name), si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight;
    if (!si || !names.some((n) => n in F.mask)) return null;
    const w = new Float32Array(si.count), get = ['getX', 'getY', 'getZ', 'getW'];
    for (let i = 0; i < si.count; i++) { let t = 0; for (let k = 0; k < 4; k++) t += (F.mask[names[si[get[k]](i)]] || 0) * sw[get[k]](i); w[i] = Math.min(1, t); }
    return w;
  };
  const wb = maskOf(body), pos = body.geometry.attributes.position;
  for (const name of F.targets) {
    const t = mb.targets.get(name); if (!t) continue;
    // the lift: the mean move of the lowest full-weight head vertices (the head's base, where it meets the neck)
    let lo = Infinity; for (let k = 0; k < t.idx.length; k++) if (wb[t.idx[k]] > 0.999) lo = Math.min(lo, pos.getY(t.idx[k]));
    const T = [0, 0, 0]; let n = 0;
    for (let k = 0; k < t.idx.length; k++) { const i = t.idx[k]; if (wb[i] > 0.999 && pos.getY(i) < lo + F.anchor) { for (let a = 0; a < 3; a++) T[a] += t.d[3 * k + a]; n++; } }
    if (!n) continue; for (let a = 0; a < 3; a++) T[a] /= n; T[0] = 0; // keep it on the midline
    for (const [mn, m] of Object.entries(set.meshes)) {
      const tt = m.targets.get(name), mesh = meshes[mn]; if (!tt) continue;
      const w = mesh ? maskOf(mesh) : null;
      for (let k = 0; k < tt.idx.length; k++) { const wi = w ? w[tt.idx[k]] : 1; for (let a = 0; a < 3; a++) tt.d[3 * k + a] -= wi * T[a]; }
    }
    if (set.joints[name]) set.joints[name] = {};
    out[name] = T;
  }
  return out;
}

const MIME = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', avif: 'image/avif' };

/**
 * A texture from whatever the caller has: a THREE.Texture (as is), an ImageBitmap / image / canvas, bytes (ArrayBuffer,
 * typed array, Blob), a data: URL, or a path (o.texture(path) when given, else read through o.read). o: { read,
 * texture, decode: async (bytes, mime) => ImageBitmap }. Bytes decode with createImageBitmap (no request).
 */
export async function textureFrom(src, o = {}) {
  if (src?.isTexture) return src;
  let mime = '';
  if (typeof src === 'string') {
    if (src.startsWith('data:')) { mime = /^data:([^;,]*)/.exec(src)[1]; src = dataUriBytes(src); }
    else if (o.texture) return o.texture(src);
    else { mime = MIME[src.replace(/[?#].*$/, '').replace(/^.*\./, '').toLowerCase()] || ''; if (!o.read) throw new Error(`no read for image ${src}`); src = await o.read(src); }
  }
  if (src instanceof ArrayBuffer || ArrayBuffer.isView(src) || (typeof Blob !== 'undefined' && src instanceof Blob)) {
    const decode = o.decode || ((bytes, type) => createImageBitmap(bytes instanceof Blob ? bytes : new Blob([bytes], { type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    src = await decode(src, mime);
  }
  const t = new THREE.Texture(src); t.needsUpdate = true; return t;
}

/** A GLB (binary glTF) from a glTF's JSON and its one buffer. */
export function glb(json, bin) {
  const pad = (n) => (n + 3) & ~3, js = new TextEncoder().encode(JSON.stringify(json)), jl = pad(js.length), bl = pad(bin.byteLength);
  const out = new ArrayBuffer(12 + 8 + jl + 8 + bl), dv = new DataView(out), u8 = new Uint8Array(out);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.byteLength, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4e4f534a, true); u8.set(js, 20); u8.fill(0x20, 20 + js.length, 20 + jl);
  dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004e4942, true); u8.set(new Uint8Array(bin), 28 + jl);
  return out;
}

/** One shared cache per team (atlas, outfit material, rigid pieces). */
export function teamCache() { return { atlas: null, material: null, pieces: new Map(), names: [] }; }

const specKey = (spec) => JSON.stringify(Object.entries(spec?.values || {}).sort());

/**
 * A body shaped by a spec's morph controls, per detail level: geometry baked on the CPU (shared by every figure with
 * this spec), its joint moves, and its rest joints (for gear). Cached on the assets.
 */
export function bodyFor(assets, spec) {
  const key = `body|${specKey(spec)}`; let b = assets.cache.get(key); if (b) return b;
  const w = withFatMorphs(morphWeights(spec), spec), moves = morphJoints(assets.morphs, w), geos = {};
  for (const [n, m] of Object.entries(assets.meshes)) {
    const src = m.geometry;
    if (!src.userData.sparseMorphs || !w.size) { geos[n] = src; continue; }
    const g = new THREE.BufferGeometry();
    for (const [a, attr] of Object.entries(src.attributes)) g.setAttribute(a, a === 'position' || a === 'normal' ? attr.clone() : attr);
    g.setIndex(src.index); g.userData.sparseMorphs = src.userData.sparseMorphs;
    bakeGeometry(g, w);
    if (/^body/.test(n)) applyBodyFat(g, spec.values || {}, assets.joints, { age: spec.age }); // where the weight goes (src/body_fat.js)
    delete g.userData.sparseMorphs; geos[n] = g;
  }
  // eyes ride the head: move them with the Head joint's move (unless the morph set moves them itself)
  if (geos.eyes && moves.get('Head') && !assets.meshes.eyes?.geometry.userData.sparseMorphs) {
    const g = geos.eyes === assets.meshes.eyes?.geometry ? assets.meshes.eyes.geometry.clone() : geos.eyes; const d = moves.get('Head');
    g.translate(d.x, d.y, d.z); geos.eyes = g;
  }
  const joints = {}; for (const [n, v] of Object.entries(assets.joints)) joints[n] = v.clone().add(moves.get(n) || new THREE.Vector3());
  // a wide trunk holds the arms out (src/arm_pose.js): the swing is baked into the rest skin and the arm's joints
  const arms = geos.body ? armAbduction(geos.body, joints, assets.skeleton) : { Left: 0, Right: 0 };
  if (arms.Left || arms.Right) {
    let am = null;
    for (const n of Object.keys(geos)) {
      if (!/^body/.test(n)) continue;
      if (geos[n] === assets.meshes[n]?.geometry) { const g = geos[n].clone(); delete g.userData.sparseMorphs; geos[n] = g; }
      const m = abductArms(geos[n], joints, assets.skeleton, arms); am ||= m;
    }
    for (const [n, d] of am || []) { (moves.get(n) || moves.set(n, new THREE.Vector3()).get(n)).add(d); joints[n]?.add(d); }
  }
  b = { geos, moves, joints, arms, ctx: gearContext(joints) }; assets.cache.set(key, b); return b;
}

/** The head's box at rest (metres): skin mostly on the Head bone. -> { center: [x, y, z], size: [w, h, d] }. */
export function headFit(geometry, skeleton) {
  const hi = skeleton.bones.findIndex((b) => b.name === 'Head'), P = geometry.attributes.position, si = geometry.attributes.skinIndex, sw = geometry.attributes.skinWeight;
  const box = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (comp(si, i, k) === hi) w += comp(sw, i, k); if (w > 0.6) box.expandByPoint(v.fromBufferAttribute(P, i)); }
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  // the chin: the lowest head skin in front of the face's middle
  let chin = null;
  for (let i = 0; i < P.count; i++) {
    let w = 0; for (let k = 0; k < 4; k++) if (comp(si, i, k) === hi) w += comp(sw, i, k);
    if (w > 0.6 && Math.abs(P.getX(i) - c.x) < 0.02 && P.getZ(i) > c.z + s.z * 0.2 && (!chin || P.getY(i) < chin.y)) chin = v.fromBufferAttribute(P, i).clone();
  }
  return { center: c.toArray(), size: s.toArray(), chin: (chin || new THREE.Vector3(c.x, c.y - s.y * 0.45, c.z + s.z * 0.4)).toArray() };
}

function profileFor(assets, body, boneIndex) {
  body.profile ||= bodyProfile(body.geos.body || Object.values(body.geos)[0], boneIndex, FIGURES.limbs);
  return body.profile;
}

function measuresFor(body, boneIndex) {
  body.measures ||= bodyMeasures(body.geos.body || Object.values(body.geos)[0], body.joints, { boneIndex, arms: FIGURES.limbs });
  return body.measures;
}

/** The head's box at rest for a body spec (headFit of its full body): what rigid pieces are fitted to. Cached on the assets. */
export function fitFor(assets, spec) {
  const key = `fit|${specKey(spec)}`; let f = assets.cache.get(key); if (f) return f;
  const body = bodyFor(assets, spec);
  f = headFit(body.geos.body || Object.values(body.geos)[0], assets.skeleton);
  assets.cache.set(key, f); return f;
}

/** Where gearLevel() keeps an outfit's level in assets.cache (gear_worker.js fills it from a worker). Its own prefix: an outfit key may hold '|', so gearFor's keys can't collide with these. */
export const gearKey = (spec, outfit, level) => `gearL|${level}|${specKey(spec)}|${outfit.key}`;

/**
 * One detail level's gear for a body spec and an outfit shape: { gear, bodyIndex, pins? } for the body mesh `level`
 * (a mesh name such as 'body_lod2'), or null if the body has no such mesh. Cached on the assets under its own key, and
 * gearFor fills every level from here, so the two never disagree. A game that draws only one level builds only that one.
 */
export function gearLevel(assets, spec, outfit, level) {
  const key = gearKey(spec, outfit, level); if (assets.cache.has(key)) return assets.cache.get(key);
  const body = bodyFor(assets, spec), geo = body.geos[level];
  if (!geo) { assets.cache.set(key, null); return null; }
  const boneIndex = Object.fromEntries(assets.skeleton.bones.map((b, i) => [b.name, i]));
  const weld = weldMap(geo);
  // the garments see the body's own extent by height (arms left out), measured on the full mesh
  const ctx = { ...body.ctx, profile: profileFor(assets, body, boneIndex), measures: measuresFor(body, boneIndex) };
  const shells = outfit.garments.map((gm) => (gm.loft ? loftShell(geo, gm, ctx, { boneIndex }) : gm.panel ? panelShell(geo, gm, ctx, { boneIndex }) : garmentShell(geo, gm, ctx, { boneIndex, weld }))).filter((sh) => sh.index.count);
  const out = { gear: mergeShells(shells, { seams: outfit.seams }), bodyIndex: coverBody(geo, outfit.garments, ctx, { boneIndex }) };
  // loose cloth (src/cloth.js): each vertex's pin from its garment (1 rides the skin), by slot, at its rest place
  if (outfit.cloth) {
    const G = out.gear, sl = G.attributes.gslot, gp = G.attributes.gpos, pins = new Float32Array(sl.count).fill(1), q = new THREE.Vector3();
    const bySlot = new Map(outfit.garments.map((gm) => [gm.slot, gm]));
    for (let i = 0; i < sl.count; i++) { const gm = bySlot.get(Math.round(sl.getX(i))); if (gm?.pin) pins[i] = Math.max(0, Math.min(1, gm.pin(q.fromBufferAttribute(gp, i), ctx))); }
    out.pins = pins;
  }
  assets.cache.set(key, out); return out;
}

/** Gear for a body spec and an outfit shape, every detail level: { [mesh]: { gear, bodyIndex }, fit }. Cached on the assets. */
export function gearFor(assets, spec, outfit) {
  const key = `gear|${specKey(spec)}|${outfit.key}`; let g = assets.cache.get(key); if (g) return g;
  g = {};
  for (const n of new Set(Object.values(FIGURES.levels).flat())) { const lv = gearLevel(assets, spec, outfit, n); if (lv) g[n] = lv; }
  g.fit = fitFor(assets, spec);
  assets.cache.set(key, g); return g;
}

function eyeTexture() {
  const E = FIGURES.eye, c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(E.size, E.size) : document.createElement('canvas'); c.width = c.height = E.size;
  const x = c.getContext('2d'), h = E.size / 2; x.fillStyle = E.sclera; x.fillRect(0, 0, E.size, E.size);
  const g = x.createRadialGradient(h, h, 0, h, h, h * 0.5); g.addColorStop(0, '#050505'); g.addColorStop(0.42, '#070605'); g.addColorStop(0.46, E.iris); g.addColorStop(0.92, '#2a1c12'); g.addColorStop(1, E.sclera);
  x.fillStyle = g; x.beginPath(); x.arc(h, h, h * 0.5, 0, Math.PI * 2); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** The body regions the skin tunes separately (FIGURES.skin.regions), in attribute order: skRegA = the first four, skRegB the rest. */
export const SKIN_REGIONS = ['head', 'neck', 'torso', 'arms', 'hands', 'legs', 'feet', 'joints'];

/**
 * Per-vertex skin regions from the rig's own weights (once per body asset; idempotent): skRegA/skRegB hold how much
 * each vertex belongs to each region of SKIN_REGIONS. A bone's region is the first FIGURES.skinBones pattern its name
 * matches; `joints` is where a vertex is shared between the two bones of a FIGURES.skinJoints pair (elbows, knees,
 * knuckles, wrists, ankles), so creases and finer skin sit where the body bends.
 */
export function prepareSkinRegions(assets, B = FIGURES) {
  for (const m of Object.values(assets.meshes || {})) {
    const g = m.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    if (!si || !sw || g.attributes.skRegA || !m.skeleton) continue;
    const names = m.skeleton.bones.map((b) => b.name);
    const region = names.map((n) => { const r = Object.entries(B.skinBones).find(([, re]) => new RegExp(re).test(n)); return r ? SKIN_REGIONS.indexOf(r[0]) : SKIN_REGIONS.indexOf('torso'); });
    const pairs = B.skinJoints.map(([x, y]) => [names.indexOf(x), names.indexOf(y)]).filter(([x, y]) => x >= 0 && y >= 0);
    const n = si.count, A = new Float32Array(n * 4), Bb = new Float32Array(n * 4), w = new Float32Array(names.length), r = new Float32Array(8);
    for (let i = 0; i < n; i++) {
      w.fill(0); r.fill(0);
      const I = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)], W = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];
      for (let k = 0; k < 4; k++) if (W[k] > 0) { w[I[k]] += W[k]; r[region[I[k]]] += W[k]; }
      let j = 0; for (const [x, y] of pairs) j = Math.max(j, Math.min(1, 2 * Math.min(w[x], w[y]) * B.skinJointGain));
      r[7] = j;
      A.set(r.subarray(0, 4), i * 4); Bb.set(r.subarray(4, 8), i * 4);
    }
    g.setAttribute('skRegA', new THREE.BufferAttribute(A, 4)); g.setAttribute('skRegB', new THREE.BufferAttribute(Bb, 4));
  }
  return assets;
}

/** The skin's uniforms for settings S (FIGURES.skin's shape). */
function skinUniforms(S, fine = null) {
  const R = SKIN_REGIONS.map((k) => ({ pores: 1, size: 1, rough: 0, ...(S.regions?.[k] || {}) })), f = { pores: 1, cells: 1, grain: 1, ...(fine || {}) };
  return {
    skDetail: { value: new THREE.Vector4(S.sharpen, 1 / S.texel, S.pores * f.pores, S.poreCells * f.cells) },
    skPore2: { value: new THREE.Vector4(S.poreRough, S.pits, S.grain * f.grain, S.depth) },
    skSpec: { value: S.spec ?? 1 }, skSpecK: { value: new THREE.Vector2(S.farRough ?? 0, 0) },
    skShow: { value: S.show ? 1 : 0 }, skPick: { value: S.pick != null ? SKIN_REGIONS.indexOf(S.pick) : -1 },
    skRAmt: { value: R.map((x) => x.pores) }, skRSize: { value: R.map((x) => x.size) }, skRRough: { value: R.map((x) => x.rough) },
  };
}

/** Change a skin material's settings live (no recompile): S as FIGURES.skin, any keys left out keep their value. */
export function setSkin(m, S) {
  const U = m?.userData?.skin; if (!U) return;
  const cur = { ...m.userData.skinSettings, ...S, regions: { ...m.userData.skinSettings.regions, ...(S.regions || {}) } };
  const N = skinUniforms(cur, m.userData.skinFine);
  for (const k of Object.keys(U)) { if (U[k].value?.copy) U[k].value.copy(N[k].value); else U[k].value = N[k].value; }
  m.roughness = cur.roughness; m.normalScale?.set(cur.normalScale, cur.normalScale); m.userData.skinSettings = cur;
}

/**
 * The skin material: MeshStandardMaterial with the close-up detail FIGURES.skin describes: the colour sharpened at its
 * texel, and pores fixed to the body (its rest shape, so they don't stretch with the texture's layout or slide as it
 * moves), set per region. m.userData.skin holds the uniforms; setSkin(m, S) changes them live.
 */
export function skinMaterial(map, normalMap, S = FIGURES.skin, o = {}) {
  // o.fine: { pores, cells, grain } × this material's own (a finer-skinned face: face_render.js FACE_RENDER.female; kept through setSkin)
  // o.lobes: { coat, coatRough, fuzz, fuzzRough, fuzzColor } makes it a MeshPhysicalMaterial with a second specular
  // lobe (clearcoat) and a velvet sheen (peach fuzz); the face (face_render.js FACE_RENDER.lobes) masks both per region
  const L = o.lobes, base = { map, normalMap, normalScale: new THREE.Vector2(S.normalScale, S.normalScale), roughness: S.roughness };
  const m = L ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: L.coat, clearcoatRoughness: L.coatRough, sheen: L.fuzz, sheenRoughness: L.fuzzRough, sheenColor: new THREE.Color(L.fuzzColor) })
    : new THREE.MeshStandardMaterial(base);
  if (!map) return m;
  const U = skinUniforms(S, o.fine); m.userData.skin = U; m.userData.skinSettings = { ...S, regions: { ...S.regions } }; m.userData.skinFine = o.fine || null;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 skRegA; attribute vec4 skRegB; varying vec4 vSkA; varying vec4 vSkB; varying vec3 vSkRest;')
      .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\nvSkRest = transformed; vSkA = skRegA; vSkB = skRegB;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= skSpec; material.specularF90 *= mix(1.0, skSpec, 0.5);')
      .replace('#include <common>', `#include <common>
uniform float skSpec; uniform vec2 skSpecK; uniform vec4 skDetail; uniform vec4 skPore2; uniform float skShow; uniform float skPick; uniform float skRAmt[8]; uniform float skRSize[8]; uniform float skRRough[8];
varying vec4 vSkA; varying vec4 vSkB; varying vec3 vSkRest; float skPore; float skFar; float skHairH; float skRough; vec3 skRegCol;
float skHash(vec3 p) { p = fract(mod(p, 289.0) * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); } // no sin: steady at large coordinates
float skNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(skHash(i), skHash(i + vec3(1, 0, 0)), f.x), mix(skHash(i + vec3(0, 1, 0)), skHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(skHash(i + vec3(0, 0, 1)), skHash(i + vec3(1, 0, 1)), f.x), mix(skHash(i + vec3(0, 1, 1)), skHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  skHairH = 0.0; skFar = 0.0; // height (m) a layer over the skin adds to the bump (face_render.js: hair from follicles)
  {
    // up close: an unsharp mask at the texture's texel (fades out once a texel is smaller than a pixel)
    vec2 px = vec2(skDetail.y); float near = 1.0 - smoothstep(0.6, 1.6, length(fwidth(vMapUv)) / px.x);
    if (near > 0.0) {
      vec3 b = (texture2D(map, vMapUv + vec2(px.x, 0)).rgb + texture2D(map, vMapUv - vec2(px.x, 0)).rgb + texture2D(map, vMapUv + vec2(0, px.y)).rgb + texture2D(map, vMapUv - vec2(0, px.y)).rgb) * 0.25;
      vec3 c = texture2D(map, vMapUv).rgb; // against the texture itself: diffuseColor already has the material's tint in it (a tinted face went black up close)
      diffuseColor.rgb *= max(c + (c - b) * skDetail.x * near, 0.0) / max(c, vec3(1e-3));
    }
    // this pixel's region settings: the base regions weighted, then the joint's own where the body bends
    float wr[7]; wr[0] = vSkA.x; wr[1] = vSkA.y; wr[2] = vSkA.z; wr[3] = vSkA.w; wr[4] = vSkB.x; wr[5] = vSkB.y; wr[6] = vSkB.z;
    float tw = 0.0, amt = 0.0, sz = 0.0; skRough = 0.0;
    for (int i = 0; i < 7; i++) { tw += wr[i]; amt += wr[i] * skRAmt[i]; sz += wr[i] * skRSize[i]; skRough += wr[i] * skRRough[i]; }
    if (tw > 0.01) { amt /= tw; sz /= tw; skRough /= tw; } else { amt = 1.0; sz = 1.0; skRough = 0.0; }
    float jw = clamp(vSkB.w, 0.0, 1.0); amt = mix(amt, skRAmt[7], jw); sz = mix(sz, skRSize[7], jw); skRough = mix(skRough, skRRough[7], jw);
    // pores: cells per metre on the rest shape; sparse pits over a fine grain, faded where a cell is under a pixel.
    // A region's size picks between noise octaves (fixed doublings of the base scale, blended): dividing the position
    // by a size that varies across a triangle would tear the pattern apart, as positions are far from the origin.
    vec3 q = vSkRest * skDetail.w; float l = -log2(max(sz, 0.05)), k = floor(l), t = l - k;
    float fade = 1.0 - smoothstep(0.35, 0.8, length(fwidth(q)) * exp2(l));
    skFar = (1.0 - fade) * amt; // pores under a pixel: their relief widens the highlight instead
    if (fade > 0.0) {
      vec3 q0 = q * exp2(k), q1 = q0 * 2.0;
      float n = mix(skNoise(q0) * 0.65 + skNoise(q0 * 2.7 + 17.0) * 0.35, skNoise(q1) * 0.65 + skNoise(q1 * 2.7 + 17.0) * 0.35, t);
      float pit = smoothstep(skPore2.y, skPore2.y + 0.12, n);
      skPore = (skPore2.z * (n - 0.5) - pit) * fade * amt;
    } else skPore = 0.0;
    diffuseColor.rgb *= 1.0 - 0.06 * skDetail.z * max(0.0, -skPore);
    if (skShow > 0.5) { // the regions as colours (the lab's check): head red, neck orange, torso grey, arms blue, hands cyan, legs green, feet olive, joints magenta
      vec3 rc = (wr[0] * vec3(0.9, 0.2, 0.2) + wr[1] * vec3(0.95, 0.6, 0.2) + wr[2] * vec3(0.55) + wr[3] * vec3(0.25, 0.4, 0.95)
        + wr[4] * vec3(0.2, 0.85, 0.9) + wr[5] * vec3(0.3, 0.8, 0.3) + wr[6] * vec3(0.6, 0.6, 0.2)) / max(tw, 0.01);
      skRegCol = mix(rc, vec3(0.95, 0.2, 0.85), jw);
      if (skPick > -0.5) { // one region picked: it keeps its colour, the rest fade to grey
        float pw = skPick > 6.5 ? jw : (1.0 - jw) * wr[int(skPick + 0.5)] / max(tw, 0.01);
        skRegCol = mix(vec3(0.3), skRegCol, clamp(pw, 0.0, 1.0));
      }
    }
  }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (skShow > 0.5) diffuseColor.rgb = skRegCol;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + skPore2.x * skPore + skRough + skSpecK.x * skFar * skDetail.z, 0.0, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { // the pores as a bump (screen-space derivatives of the height, in metres; taken outside any branch, as GPUs need)
    vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp); float h = skPore * skDetail.z * skPore2.w + skHairH;
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    if (abs(det) > 1e-12 && (skPore2.w > 0.0 || skHairH != 0.0)) normal = normalize(abs(det) * normal - g);
  }`);
  };
  m.customProgramCacheKey = () => 'figure-skin-4';
  return m;
}

function shared(assets, key, make) { let m = assets.materials.get(key); if (!m) { m = make(); assets.materials.set(key, m); } return m; }

/**
 * The three.js classes an outfit's hooks get as `T.THREE`: a named list, not the whole namespace, so a bundler keeps only
 * what is used (the namespace object would pin all of three, its request code included). A kit that needs another
 * class adds it here; tests/gltf.test.mjs checks every `THREE.X` the kits use is listed.
 */
export const KIT_THREE = {
  BufferAttribute: THREE.BufferAttribute, BufferGeometry: THREE.BufferGeometry, Float32BufferAttribute: THREE.Float32BufferAttribute,
  CatmullRomCurve3: THREE.CatmullRomCurve3, TubeGeometry: THREE.TubeGeometry, CylinderGeometry: THREE.CylinderGeometry, SphereGeometry: THREE.SphereGeometry,
  MeshStandardMaterial: THREE.MeshStandardMaterial, MeshPhysicalMaterial: THREE.MeshPhysicalMaterial, Mesh: THREE.Mesh, Group: THREE.Group,
  Vector2: THREE.Vector2, Vector3: THREE.Vector3, Quaternion: THREE.Quaternion, Matrix4: THREE.Matrix4, Color: THREE.Color, MathUtils: THREE.MathUtils,
  FrontSide: THREE.FrontSide, BackSide: THREE.BackSide, DoubleSide: THREE.DoubleSide,
  // the street kit: props centred by their box, PBR surfaces
  Box3: THREE.Box3, Texture: THREE.Texture, RepeatWrapping: THREE.RepeatWrapping, SRGBColorSpace: THREE.SRGBColorSpace,
  // its vehicle meshes and animals
  Object3D: THREE.Object3D, BoxGeometry: THREE.BoxGeometry, TorusGeometry: THREE.TorusGeometry, CircleGeometry: THREE.CircleGeometry,
  LatheGeometry: THREE.LatheGeometry, ExtrudeGeometry: THREE.ExtrudeGeometry, Shape: THREE.Shape, Path: THREE.Path,
  AnimationClip: THREE.AnimationClip, AnimationMixer: THREE.AnimationMixer,
  // the castle kit: one texture array, packed meshes, carts drawn many at once
  DataArrayTexture: THREE.DataArrayTexture, LinearFilter: THREE.LinearFilter, LinearMipmapLinearFilter: THREE.LinearMipmapLinearFilter, Sphere: THREE.Sphere, InstancedMesh: THREE.InstancedMesh,
  // the aviation kit: painted planes and hangars, the runway's lettering, the sky
  ShapeGeometry: THREE.ShapeGeometry, ConeGeometry: THREE.ConeGeometry, PlaneGeometry: THREE.PlaneGeometry, IcosahedronGeometry: THREE.IcosahedronGeometry,
  Euler: THREE.Euler, CanvasTexture: THREE.CanvasTexture, MeshBasicMaterial: THREE.MeshBasicMaterial, ShaderMaterial: THREE.ShaderMaterial,
  // the skyline and office kits: a picture kept of a city, reflections kept of a room
  AdditiveBlending: THREE.AdditiveBlending, Camera: THREE.Camera, CubeCamera: THREE.CubeCamera, CustomBlending: THREE.CustomBlending,
  DirectionalLight: THREE.DirectionalLight, HalfFloatType: THREE.HalfFloatType, HemisphereLight: THREE.HemisphereLight,
  InstancedBufferAttribute: THREE.InstancedBufferAttribute, InstancedBufferGeometry: THREE.InstancedBufferGeometry, Matrix3: THREE.Matrix3,
  NoToneMapping: THREE.NoToneMapping, OneFactor: THREE.OneFactor, OneMinusSrcAlphaFactor: THREE.OneMinusSrcAlphaFactor,
  PMREMGenerator: THREE.PMREMGenerator, PerspectiveCamera: THREE.PerspectiveCamera, Scene: THREE.Scene, SrcAlphaFactor: THREE.SrcAlphaFactor,
  Vector4: THREE.Vector4, WebGLCubeRenderTarget: THREE.WebGLCubeRenderTarget, WebGLRenderTarget: THREE.WebGLRenderTarget,
};

/** The toolkit an outfit's hooks get: three's classes (KIT_THREE), the atlas drawing helpers and the shell paint. */
export const FIGURE_TOOLKIT = { THREE: KIT_THREE, blockGlyph, paintedShellMaterial };

/**
 * A dressed, shaped figure. o: { spec (character spec), skin (tone key), skinTint ('#rrggbb' over the tone's texture: src/crowd_skin.js), outfit (a kit recipe), team (teamCache()),
 * names (every name the team's atlas should hold), device ('phone' | 'desktop'), level (start level), face (a face
 * spec, src/faces.js: its shape on the full body and eyes, its skin, eye colour, hair and beard; `skin` is then unused),
 * faceDetail (the close-up face bake: finer face mesh for folds, light through thin tissue; default off), hairStrands (GPU
 * hair strands, src/hair_strands.js; default: with faceDetail while HAIR_STRANDS.on), skinLobes (the face skin's clearcoat and peach-fuzz lobes on or off; default: FACE_RENDER.lobes.devices has the device) }.
 * The body spec alone keys the shared geometry and gear, so a face costs one baked full body, not new gear.
 * lazyLevels: true builds no gear or pieces now; each level is built the first time setLevel (or update) shows it. Read
 * fig.ground once makeFigure returns; onGround(ground) reports later changes (a level built later can lower the soles
 * by a millimetre or so). Off by default: then every level is built here, as before.
 * -> { root, skeleton, meshes: { level: [meshes] }, pieces, level, setLevel(k, { build }), hasLevel(k), update(eye), cost(), lift, ground, onGround, dispose() }.
 * ground: how high to set root.position.y so the soles stand on y = 0 (the gear's lowest point at rest, over the levels built).
 */
export function makeFigure(assets, o = {}) {
  const spec = o.spec || { values: {} }, device = o.device || 'phone';
  let outfit = o.outfit, team = o.team || teamCache(); // let: setOutfit swaps them
  const body = timed('figure.morphs', () => bodyFor(assets, spec)); // load_marks.js: the shaped body (cached per body spec)
  const root = cloneSkinned(assets.gltf.scene); root.name = 'figure';
  const meshes = {}; let skeleton = null;
  root.traverse((m) => { if (m.isSkinnedMesh) { meshes[m.name] = m; skeleton ||= m.skeleton; } });
  // one skeleton per figure with its own inverse binds (bone shapes write them)
  skeleton.boneInverses = skeleton.boneInverses.map((m) => m.clone());
  for (const m of Object.values(meshes)) { m.skeleton = skeleton; m.geometry = body.geos[m.name] || m.geometry; m.frustumCulled = false; }
  // a face: the full body and eyes baked with it, its own skin and eyes; hair comes after the bones are shaped
  const bakeT = LOAD_MARKS.on ? {} : undefined, bake0 = performance.now();
  const faced = o.face ? bakeFace(assets, spec, o.face, { detail: !!o.faceDetail, arms: body.arms, armJoints: body.joints, timings: bakeT }) : null; // the close-up bake only where asked (it costs ~0.5 s a face)
  if (faced && bakeT) { addSpan('figure.bake', bake0); for (const [k, v] of Object.entries(bakeT)) addSpan(`figure.bake.${k}`, 0, v); } // load_marks.js: the bake and its steps
  // limbs keep their width as they bend (src/joint_skin.js): the body here, each level's gear as it is built
  const jointed = (m) => { if (JOINT_SKIN.on && installJointSkin()) { centreJoints(m.geometry, skeleton.bones, body.joints); m.applyBoneTransform = jointTransform; } return m; };
  const expr = faced && o.expressions !== false ? timed('figure.expressions', () => addExpressions(faced.body)) : null; // FACS action units (src/face_muscles.js), near level
  if (faced) for (const n of ['body', 'eyes']) if (meshes[n] && faced[n]) meshes[n].geometry = faced[n];
  if (expr && meshes.body) meshes.body.updateMorphTargets();
  for (const m of Object.values(meshes)) jointed(m);
  const face = faced ? timed('figure.faceParts', () => faceParts(assets, o.face, { skinMaterial, device, lobes: o.skinLobes, geometry: faced.body, helmet: ['helmet', 'hat'].includes(outfit?.headwear ?? (outfit ? 'helmet' : 'none')), strands: (o.hairStrands ?? (o.faceDetail && HAIR_STRANDS.on)) ? device : null })) : null;
  // skin and eyes
  // skinTint ('#rrggbb', src/crowd_skin.js): the tone texture times this colour, one material per tone and tint (same program)
  const skinMat = face ? face.skin : shared(assets, `skin|${o.skin}|${o.skinTint || ''}`, () => {
    const m = skinMaterial(assets.skins[o.skin] || Object.values(assets.skins)[0] || null, assets.normal);
    if (o.skinTint) m.color.set(o.skinTint);
    return m;
  });
  const eyeMat = face ? face.eyes : shared(assets, 'eyes', () => new THREE.MeshStandardMaterial({ map: typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined' ? eyeTexture() : null, roughness: 0.15 }));
  for (const [n, m] of Object.entries(meshes)) m.material = n === 'eyes' ? eyeMat : skinMat;
  // gear: built per detail level by buildGear(k); lazyLevels builds a level the first time it is shown (setLevel)
  const lazy = !!o.lazyLevels;
  const levels = FIGURES.levels[device] || FIGURES.levels.phone, byLevel = levels.map(() => []);
  let fit = null, cells = {}, mat = null;
  const gearOf = (k) => gearLevel(assets, spec, outfit, levels[k]);
  const dress = () => { // the outfit's fit, atlas cells and material (again on setOutfit)
  fit = null; cells = {}; mat = null;
  if (outfit) {
    fit = fitFor(assets, spec);
    if (!team.atlas) {
      const items = [...(outfit.atlas?.(o.names || []) || [])].map((it) => ({ ...it, draw: (c, x, y, w, h) => it.draw(c, x, y, w, h, FIGURE_TOOLKIT) }));
      team.atlas = items.length && (typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined') ? textAtlas(items) : { texture: null, cells: Object.fromEntries(items.map((it) => [it.key, [0, 0, 1, 1]])) };
    }
    cells = team.atlas.cells;
    team.material ||= garmentMaterial({ ...outfit.material, atlas: team.atlas.texture });
    mat = outfitFor(team.material, outfit.prints ? outfit.prints(cells, body.ctx) : []);
  }
  };
  dress();
  const bare = {}; // each level's body geometry before any gear cut it (setOutfit puts it back)
  let clothMesh = null;
  // level k's gear mesh and the body index that hides the skin under it (k's body mesh gets its own geometry view)
  const buildGear = (k) => {
    const n = levels[k], src = meshes[n], lv = outfit ? gearOf(k) : null; if (!src || !lv) return null;
    // loose cloth moves per figure at the near level: its own copy of the geometry (the sim writes attributes to it)
    const own = outfit.cloth && k === 0 && lv.pins;
    if (JOINT_SKIN.on) centreJoints(lv.gear, skeleton.bones, body.joints);
    const gm = jointed(new THREE.SkinnedMesh(own ? lv.gear.clone() : lv.gear, mat)); gm.name = `${n}_gear`; gm.frustumCulled = false; if (own) gm.userData.owned = gm.geometry;
    gm.bind(skeleton, src.bindMatrix); src.parent.add(gm);
    // the body without the skin under the gear: its own geometry view over the shared attributes
    const bg = new THREE.BufferGeometry(); for (const [at, attr] of Object.entries(src.geometry.attributes)) bg.setAttribute(at, attr); bg.setIndex(src.geometry.userData.subdiv ? remapIndex(src.geometry, lv.bodyIndex) : lv.bodyIndex); // a finer face (face_subdiv.js)
    bg.morphAttributes = src.geometry.morphAttributes; bg.morphTargetsRelative = src.geometry.morphTargetsRelative;
    bg.boundingSphere = src.geometry.boundingSphere; bare[n] ||= src.geometry; src.geometry = bg;
    meshes[gm.name] = gm;
    if (outfit.cloth && k === 0 && lv.pins) clothMesh = gm;
    return gm;
  };
  if (!lazy && outfit) gearFor(assets, spec, outfit); // the eager path fills the whole-set cache as before
  if (!lazy) for (const k of levels.keys()) buildGear(k);
  for (const [k, n] of levels.entries()) { if (meshes[n]) byLevel[k].push(meshes[n]); if (meshes[`${n}_gear`]) byLevel[k].push(meshes[`${n}_gear`]); }
  if (meshes.eyes) for (let k = 0; k <= FIGURES.eyesUpTo; k++) byLevel[k].push(meshes.eyes);
  // a relaxed hand at rest
  for (const [b, [ax, deg]] of Object.entries(FIGURES.restCurl)) { const bn = skeleton.bones.find((x) => x.name === b); if (bn) bn.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...ax).normalize(), THREE.MathUtils.degToRad(deg))); }
  // shape the skeleton (bone controls) with the morphs' joint moves
  const rep = applyCharacter(root, spec, { joints: body.moves });
  // the root bone at its shaped rest too (shapeBones moves the binds and the children, not the root's own position)
  const rootBone = skeleton.bones.find((b) => !b.parent?.isBone); const dm = rootBone && body.moves.get(rootBone.name);
  if (dm) rootBone.position.add(rootBone.parent ? dm.clone().applyQuaternion(rootBone.parent.getWorldQuaternion(new THREE.Quaternion()).invert()) : dm);
  // hair and facial hair ride the Head bone (built over the shaped head in rest space): near level only, locs to mid
  const hairs = [];
  if (face) {
    const anyMesh = meshes[levels[0]] || Object.values(meshes)[0];
    for (const h of face.hair) { attachToBone(anyMesh, 'Head', h); hairs.push({ mesh: h, upTo: h.name === 'locs' ? 1 : 0 }); }
    if (expr) for (const h of face.hair) if (h.geometry.userData.follow) { followMorphs(h.geometry, h.geometry.userData.follow, expr); h.updateMorphTargets(); }
    if (expr) for (const part of [mouthBag(faced.body), teethMesh(faced.body)]) { attachToBone(anyMesh, 'Head', part); hairs.push({ mesh: part, upTo: 0 }); }
    // horns and a tail show at every detail level (they change the silhouette)
    for (const e of face.extras || []) { attachToBone(anyMesh, e.bone, e.mesh); hairs.push({ mesh: e.mesh, upTo: Infinity }); }
  }
  // rigid pieces (a helmet): built once per team and detail, hung on their bones (after the skeleton is shaped)
  const pieces = byLevel.map(() => []);
  let hasPieces = !!(outfit?.pieces && fit);
  const refit = new THREE.Matrix4();
  // an outfit that fits its pieces to the head (outfit.fitsHead: a cap sized like a waistband) builds them per figure
  // over this figure's own head; otherwise a face changes the head a little and the shared pieces are moved and scaled
  // from the body's head to this one
  let ownHead = !!(outfit?.fitsHead && faced);
  const setRefit = () => { refit.identity(); if (hasPieces && faced && !ownHead) {
    const f0 = fit, f1 = headFit(faced.body, assets.skeleton), sc = f1.size.map((x, i) => x / f0.size[i]);
    refit.makeTranslation(...f1.center).multiply(new THREE.Matrix4().makeScale(...sc)).multiply(new THREE.Matrix4().makeTranslation(...f0.center.map((x) => -x)));
  } };
  setRefit();
  // the body's gear context (joints, profile, measures), for pieces placed on the body (shoulder boards); with ownHead
  // the profile is the faced body's (its head as baked)
  let pctx = null;
  const pieceCtx = () => {
    if (pctx) return pctx;
    const boneIndex = Object.fromEntries(assets.skeleton.bones.map((b, i) => [b.name, i]));
    const profile = ownHead ? bodyProfile(faced.body, boneIndex, FIGURES.limbs) : profileFor(assets, body, boneIndex);
    return (pctx = { ...body.ctx, profile, measures: measuresFor(body, boneIndex) });
  };
  const ownPieces = []; // built for this figure alone (ownHead): disposed with it
  const buildPieces = (k) => {
    if (!hasPieces) return;
    const anyMesh = meshes[levels[0]] || Object.values(meshes)[0], detail = FIGURES.pieceDetail[k] || 'far';
    const pkey = `${detail}|${specKey(spec)}`; let built = ownHead ? null : team.pieces.get(pkey);
    if (!built) {
      built = outfit.pieces(FIGURE_TOOLKIT, ownHead ? headFit(faced.body, assets.skeleton) : fit, cells, detail, team.atlas.texture, pieceCtx());
      if (ownHead) ownPieces.push(...built); else team.pieces.set(pkey, built);
    }
    for (const pc of built) {
      const grp = new THREE.Group(); grp.name = `${pc.name || 'piece'}_${detail}`;
      for (const part of pc.meshes) { const m = new THREE.Mesh(part.geometry, part.material); m.name = part.name || ''; m.castShadow = true; grp.add(m); }
      // the face's refit moves pieces on the head only (shoulder boards stay where the body puts them)
      attachToBone(anyMesh, pc.bone, grp, (pc.bone === 'Head' ? refit.clone() : new THREE.Matrix4()).multiply(new THREE.Matrix4().makeTranslation(...pc.at)));
      pieces[k].push(grp);
    }
  };
  if (!lazy) for (const k of levels.keys()) buildPieces(k);
  // which levels exist: all of them up front, or (lazyLevels) each once it is first shown
  const built = levels.map(() => !lazy || !outfit); // nothing to build without an outfit
  let made = false; // makeFigure has returned (onGround only reports later changes)
  // how high to stand the root so the lowest point at rest (a sole, studs) meets the ground: over the levels built
  let low = 0;
  const lowOf = (k) => { const gg = outfit ? gearOf(k)?.gear : null; if (gg) { gg.computeBoundingBox(); low = Math.min(low, gg.boundingBox.min.y); } };
  if (!lazy && outfit) for (const k of levels.keys()) lowOf(k);
  let level = -1, cloth = null;
  // a lazy level's first show: its gear, the body index under it, its pieces, then the ground over what is built
  const buildLevel = (k) => {
    const gm = buildGear(k);
    if (gm) { const src = meshes[levels[k]]; byLevel[k].length = 0; if (src) byLevel[k].push(src); byLevel[k].push(gm); if (meshes.eyes && k <= FIGURES.eyesUpTo) byLevel[k].push(meshes.eyes); gm.castShadow = true; }
    buildPieces(k); built[k] = true;
    const before = low; lowOf(k);
    if (low !== before) { fig.ground = -low; if (made) fig.onGround?.(fig.ground); } // not while makeFigure runs: read fig.ground then
  };
  const fig = {
    root, skeleton, meshes, pieces, levels: byLevel, lift: rep.lift, spec, ground: -low, onGround: o.onGround || null, face: o.face || null, hair: face ? face.hair : [], extras: face ? (face.extras || []).map((e) => e.mesh) : [],
    get level() { return level; },
    /** Whether level k is built (always, unless lazyLevels and k has not been shown yet). */
    hasLevel: (k) => !!built[Math.max(0, Math.min(byLevel.length - 1, k))],
    /**
     * Show detail level k. With lazyLevels, its first show builds it (gear, body index, pieces; ground may change:
     * fig.onGround(ground) is called). { build: false }: if k isn't built, keep the current level and return false.
     */
    setLevel(k, opts) {
      k = Math.max(0, Math.min(byLevel.length - 1, k)); if (k === level) return true;
      if (!built[k]) { if (opts?.build === false) return false; buildLevel(k); }
      for (const m of Object.values(meshes)) m.visible = false;
      for (const m of byLevel[k]) m.visible = true;
      pieces.forEach((ps, i) => ps.forEach((p) => { p.visible = i === k; }));
      for (const h of hairs) h.mesh.visible = k <= h.upTo;
      level = k; return true;
    },
    /** The outfit worn now (null: the bare body). */
    get outfit() { return outfit; },
    /**
     * Change clothes at runtime, on the same skeleton (a motion player bound to the figure keeps playing): next is an
     * outfit (a uniform, casual, underwearOutfit()) or null for the bare body. o: { team } (the cache the new outfit's
     * atlas and material are shared through; default a fresh one: pass one per outfit to share it between figures).
     * The old gear and pieces are taken off (shared ones stay cached), the level shown is built in the new outfit (a lazy
     * figure builds its other levels when first shown again), and the ground is measured again (onGround on a change).
     */
    setOutfit(next, so = {}) {
      for (const [k, n] of levels.entries()) {
        const gm = meshes[`${n}_gear`];
        if (gm) { gm.removeFromParent(); gm.userData.owned?.dispose(); delete meshes[`${n}_gear`]; }
        if (bare[n] && meshes[n]) { meshes[n].geometry.dispose(); meshes[n].geometry = bare[n]; } // the view only: attributes are shared
        for (const p of pieces[k]) p.removeFromParent();
        pieces[k].length = 0;
      }
      for (const pc of ownPieces) for (const part of pc.meshes) { part.geometry.dispose(); part.material.dispose(); }
      ownPieces.length = 0;
      if (cloth) { cloth.dispose(); cloth = null; }
      clothMesh = null; pctx = null;
      outfit = next || null; team = so.team || teamCache();
      dress();
      hasPieces = !!(outfit?.pieces && fit); ownHead = !!(outfit?.fitsHead && faced); setRefit();
      for (const [k, n] of levels.entries()) { byLevel[k].length = 0; if (meshes[n]) byLevel[k].push(meshes[n]); if (meshes.eyes && k <= FIGURES.eyesUpTo) byLevel[k].push(meshes.eyes); built[k] = !lazy || !outfit; }
      const before = -low, show = Math.max(0, level); low = 0;
      if (!lazy && outfit) for (const k of levels.keys()) buildLevel(k); // eager: every level, as makeFigure does
      level = -1; fig.setLevel(show);
      const g = low ? -low : 0; if (fig.ground !== g || g !== before) { fig.ground = g; fig.onGround?.(g); }
      return fig;
    },
    /** Pick the detail level for an eye position (Vector3, world). opts as setLevel ({ build: false } never builds). */
    update(eye, opts) { const p = new THREE.Vector3(); root.getWorldPosition(p); return fig.setLevel(pickLod(p.distanceTo(eye), device), opts); },
    cost: () => sceneCost(root),
    /**
     * Facial expression (near level): weights in EXPRESSIONS.names order (FACS AUs, src/face_muscles.js), or an object
     * of AUs and named looks mixed ({ AU12: 1 }, { smile: 1, open: 0.5 }: face_muscles.js FACE_MUSCLES.mixes).
     */
    setExpression(w) {
      if (!expr) return; const arr = Array.isArray(w) ? w : expressionWeights(w || {});
      for (const m of [meshes.body, ...hairs.map((h) => h.mesh)]) if (m?.morphTargetInfluences) for (let k = 0; k < arr.length; k++) m.morphTargetInfluences[k] = arr[k] || 0;
      const at = (au) => arr[EXPRESSIONS.names.indexOf(au)] || 0, open = at(EXPRESSIONS.jaw.au), bare = Math.max(...EXPRESSIONS.bare.map(at));
      const fu = meshes.body?.material?.userData?.faceUniforms; if (fu?.fOpen) fu.fOpen.value = open; if (fu?.fSmile) fu.fSmile.value = at(EXPRESSIONS.smile);
      if (fu?.fAU) for (const [k, au] of FACE_RENDER.auCreases.aus.entries()) fu.fAU.value[k] = at(au); // the AUs' fine wrinkles
      const teeth = hairs.find((h) => h.mesh.name === 'teeth')?.mesh; if (teeth) shadeTeeth(teeth, open, bare); // behind closed lips, in shadow
    },
    /**
     * Move the loose cloth over dt seconds (after the pose is set and the root's matrices updated); near level only.
     * dt 0 settles it on the skinned shape. -> the sim ({ cost (ms), active, edges }) or null without loose cloth.
     */
    stepCloth(dt) {
      if (!clothMesh) return null;
      cloth ||= createClothSim(clothMesh, gearOf(0).pins, meshes[levels[0]]);
      if (level <= 0) cloth.step(dt); return cloth;
    },
    dispose() {
      for (const m of Object.values(meshes)) if (m.material !== skinMat && m.material !== eyeMat && m.material !== team.material) m.material.dispose?.();
      if (face) { face.dispose(); for (const g of Object.values(faced)) g?.dispose(); }
      for (const pc of ownPieces) for (const part of pc.meshes) { part.geometry.dispose(); part.material.dispose(); }
      if (clothMesh) { cloth?.dispose(); clothMesh.userData.owned?.dispose(); }
      for (const h of hairs) if (h.mesh.name === 'mouth' || h.mesh.name === 'teeth') { h.mesh.geometry.dispose(); for (const mt of [].concat(h.mesh.material)) mt.dispose(); }
      root.removeFromParent();
    },
  };
  for (const m of Object.values(meshes)) { m.castShadow = true; }
  fig.setLevel(o.level ?? 0);
  made = true;
  return fig;
}
