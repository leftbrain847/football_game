// Pictures kept small on the graphics chip. A picture is decoded to four bytes a dot, and that is what it costs for as long as it is
// on the GPU: 5.6 MB for 1024 x 1024 with its smaller copies. Phones can draw straight from ASTC, one byte a dot, so this packs a
// picture into it on the GPU itself, the moment it arrives: the download stays the same small file and nothing is added to the build.
//
//   const packer = createPacker(renderer);               // packer.on is false where the chip has no ASTC (most desktops): nothing changes there
//   await packer.pack(texture);                          // before it is first drawn; the texture object stays the same one
//   PRIME.pack = packer.pack;                            // everything that streams in (prime.js)
//
// Each block of 4 x 4 dots gets two end colours and sixteen steps between them (eight steps for solid blocks, four where it is
// see-through), fitted along the block's main direction and refined once. About 6 dB behind a slow offline encoder. WebGL2 only.
import * as THREE from 'three';

export const PACK = {
  minPx: 128, // smaller pictures are left as they are
  maxPx: 4096,
  shareMs: 4000, // how long packed bytes are kept for other textures that share the picture, ms
  keepData: false, // true: the packed bytes stay in memory after they are sent (tests)
};

const VERT = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAG = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D map; uniform bool srgb; uniform int levels; uniform ivec2 size; layout(location = 0) out highp uvec4 block;
vec4 B[16];
vec3 encodeS(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
int steps[16];
void fit(inout vec4 a, inout vec4 b, float top) { // round the ends, order them as the format wants, and place every dot between them
  a = clamp(floor(a + 0.5), 0.0, 255.0); b = clamp(floor(b + 0.5), 0.0, 255.0); if (b.r + b.g + b.b < a.r + a.g + a.b) { vec4 t = a; a = b; b = t; }
  vec4 d = b - a; float l = max(dot(d, d), 1e-6); for (int i = 0; i < 16; i++) steps[i] = int(clamp(floor(dot(B[i] - a, d) / l * top + 0.5), 0.0, top));
}
uint word[4];
void put(uint v, int at, int bits) { for (int i = 0; i < bits; i++) if (((v >> uint(i)) & 1u) != 0u) word[(at + i) >> 5] |= 1u << uint((at + i) & 31); }
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); int level = 0, row = 0; ivec2 s = size; bool found = false;
  for (int l = 0; l < levels; l++) { int h = (s.y + 3) / 4; if (q.y < row + h) { level = l; found = true; break; } row += h; s = max(s / 2, ivec2(1)); }
  if (!found || q.x >= (s.x + 3) / 4) { block = uvec4(0u); return; }
  ivec2 at = ivec2(q.x, q.y - row) * 4; vec4 mean = vec4(0.0), lo = vec4(255.0), hi = vec4(0.0);
  for (int i = 0; i < 16; i++) { vec4 c = texelFetch(map, min(at + ivec2(i & 3, i >> 2), s - 1), level); if (srgb) c.rgb = encodeS(c.rgb); c = clamp(c, 0.0, 1.0) * 255.0; B[i] = c; mean += c; lo = min(lo, c); hi = max(hi, c); }
  mean /= 16.0; bool solid = lo.a > 254.5; if (solid) { mean.a = 255.0; for (int i = 0; i < 16; i++) B[i].a = 255.0; }
  mat4 C = mat4(0.0); for (int i = 0; i < 16; i++) { vec4 d = B[i] - mean; C += outerProduct(d, d); }
  vec4 r = hi - lo; if (solid) r.a = 0.0; int k = 0; for (int i = 1; i < 4; i++) if (r[i] > r[k]) k = i;
  vec4 v = r * mix(vec4(-1.0), vec4(1.0), step(vec4(0.0), C[k])) + 1e-6; for (int i = 0; i < 5; i++) { v = C * v + v * 1e-6; v /= max(max(abs(v.x), abs(v.y)), max(max(abs(v.z), abs(v.w)), 1e-12)); } v = normalize(v);
  float t0 = 1e9, t1 = -1e9; for (int i = 0; i < 16; i++) { float t = dot(B[i] - mean, v); t0 = min(t0, t); t1 = max(t1, t); }
  float top = solid ? 7.0 : 3.0; vec4 a = mean + v * t0, b = mean + v * t1; fit(a, b, top);
  float aa = 0.0, bb = 0.0, ab = 0.0; vec4 x = vec4(0.0), y = vec4(0.0); for (int i = 0; i < 16; i++) { float t = float(steps[i]) / top, u = 1.0 - t; aa += u * u; bb += t * t; ab += u * t; x += u * B[i]; y += t * B[i]; }
  float det = aa * bb - ab * ab; if (abs(det) > 1e-3) { a = (x * bb - y * ab) / det; b = (y * aa - x * ab) / det; if (solid) { a.a = 255.0; b.a = 255.0; } fit(a, b, top); }
  for (int i = 0; i < 4; i++) word[i] = 0u;
  put(solid ? 0x53u : 0x42u, 0, 11); put(solid ? 8u : 12u, 13, 4); // how the steps are stored, and that the ends are plain colours (with or without see-through)
  int n = solid ? 3 : 4, bits = solid ? 3 : 2; for (int i = 0; i < n; i++) { put(uint(a[i]), 17 + i * 16, 8); put(uint(b[i]), 25 + i * 16, 8); }
  for (int i = 0; i < 16; i++) for (int j = 0; j < bits; j++) if (((steps[i] >> j) & 1) != 0) { int p = 127 - (i * bits + j); word[p >> 5] |= 1u << uint(p & 31); } // the steps run backwards from the end
  block = uvec4(word[0], word[1], word[2], word[3]);
}`;

/** The rows each size of a picture takes when they are stacked: [{ w, h, bw, bh, row }], blocks of 4. Pure. */
export function packPlan(w, h, mips = true) { const out = []; let row = 0; for (;;) { const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4); out.push({ w, h, bw, bh, row }); row += bh; if (!mips || (w === 1 && h === 1)) return out; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); } }

/** May this texture be packed? Pure. */
export function packable(t, C = PACK) {
  const im = t?.image, real = !!im && (typeof im.close === 'function' || typeof im.getContext === 'function' || 'naturalWidth' in im); return real && t.isTexture && !t.isCompressedTexture && !t.isDataTexture && !t.isRenderTargetTexture && !t.isVideoTexture && !t.isCubeTexture && !t.isCanvasTexture && !t.isExternalTexture && t.format === THREE.RGBAFormat && t.type === THREE.UnsignedByteType && !(t.mipmaps?.length) && Math.min(im.width, im.height) >= C.minPx && Math.max(im.width, im.height) <= C.maxPx;
}

export function createPacker(renderer, C = PACK) {
  const on = typeof renderer.readRenderTargetPixelsAsync === 'function' && renderer.extensions.has('WEBGL_compressed_texture_astc'); let scene = null, cam, mat; const done = new WeakMap(), all = new Set(), stats = { packed: 0, saved: 0 }; let line = Promise.resolve();
  const setup = () => { scene = new THREE.Scene(); cam = new THREE.Camera(); mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { map: { value: null }, srgb: { value: false }, levels: { value: 1 }, size: { value: new THREE.Vector2() } } }); mat.name = 'pack_astc'; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; scene.add(m); };
  /** a picture -> its packed sizes [{ data, width, height }] */
  async function blocks(t) {
    if (!scene) setup(); const im = t.image, w = im.width, h = im.height, plan = packPlan(w, h, t.generateMipmaps), last = plan.at(-1), rows = last.row + last.bh, across = plan[0].bw;
    const src = new THREE.Texture(im); src.colorSpace = t.colorSpace; src.flipY = t.flipY; src.premultiplyAlpha = t.premultiplyAlpha; src.generateMipmaps = t.generateMipmaps; src.minFilter = t.generateMipmaps ? THREE.NearestMipmapNearestFilter : THREE.NearestFilter; src.magFilter = THREE.NearestFilter; src.needsUpdate = true;
    const rt = new THREE.WebGLRenderTarget(across, rows, { format: THREE.RGBAIntegerFormat, type: THREE.UnsignedIntType, internalFormat: 'RGBA32UI', minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
    const u = mat.uniforms; u.map.value = src; u.srgb.value = t.colorSpace === THREE.SRGBColorSpace; u.levels.value = plan.length; u.size.value.set(w, h);
    const was = renderer.getRenderTarget(), sh = renderer.shadowMap, auto = sh.autoUpdate, need = sh.needsUpdate, clear = renderer.autoClear; sh.autoUpdate = false; sh.needsUpdate = false; renderer.autoClear = false;
    try { renderer.setRenderTarget(rt); renderer.render(scene, cam); } finally { renderer.setRenderTarget(was); sh.autoUpdate = auto; sh.needsUpdate = need; renderer.autoClear = clear; }
    const all = new Uint32Array(across * rows * 4); try { await renderer.readRenderTargetPixelsAsync(rt, 0, 0, across, rows, all); } finally { rt.dispose(); src.dispose(); }
    return plan.map((l) => { const data = new Uint32Array(l.bw * l.bh * 4); for (let y = 0; y < l.bh; y++) data.set(all.subarray((l.row + y) * across * 4, ((l.row + y) * across + l.bw) * 4), y * l.bw * 4); return { data: new Uint8Array(data.buffer), width: l.w, height: l.h }; });
  }
  /** Pack a texture in place and send it. Copies that share its picture are packed once. -> true when it was packed (false: it is not one for this, and it is as it was). */
  function pack(t) {
    if (t?.userData?.packed) return Promise.resolve(true); if (!on || !packable(t, C)) return Promise.resolve(false); const job = line.then(async () => {
      if (t.userData.packed) return true; if (!packable(t, C)) return false; const key = `${t.colorSpace}|${t.flipY}|${t.premultiplyAlpha}|${t.generateMipmaps}`, src = t.source; let mips = done.get(src)?.[key];
      if (!mips) { mips = await blocks(t); done.set(src, { ...done.get(src), [key]: mips }); setTimeout(() => done.delete(src), C.shareMs)?.unref?.(); }
      if (!packable(t, C)) return false; t.dispose(); // what was sent of it before, if it was
      t.isCompressedTexture = true; t.mipmaps = mips; t.format = THREE.RGBA_ASTC_4x4_Format; t.generateMipmaps = false; t.flipY = false; t.userData.packed = { key }; t.needsUpdate = true; renderer.initTexture(t); all.add(t); const gone = () => { all.delete(t); t.removeEventListener('dispose', gone); }; t.addEventListener('dispose', gone); stats.packed++; stats.saved += mips.reduce((n, m) => n + m.width * m.height * 4 - m.data.length, 0);
      if (!C.keepData) t.mipmaps = mips.map((m) => ({ width: m.width, height: m.height, data: null })); return true;
    }); line = job.catch(() => {}); return job.catch((e) => { console.warn('texture stays unpacked', renderer.getContext().isContextLost() ? 'graphics lost' : e); return false; });
  }
  /** Turn a packed texture back into an ordinary one that waits for its picture (after the context was lost). */
  function unpack(t) { if (!t.userData.packed) return; all.delete(t); const [, flipY, , mips] = t.userData.packed.key.split('|'); delete t.isCompressedTexture; delete t.userData.packed; t.mipmaps = []; t.format = THREE.RGBAFormat; t.flipY = flipY === 'true'; t.generateMipmaps = mips === 'true'; done.delete(t.source); }
  /** Every picture under an object, before it is first drawn. on(k): how far, 0..1. breathe(): awaited between pictures. */
  async function packAll(root, { progress = () => {}, breathe = null } = {}) {
    if (!on) return 0; const found = new Set(), look = (v) => { if (v?.isTexture) found.add(v); }; root.traverse((o) => { for (const m of [o.material].flat()) if (m) { for (const k in m) look(m[k]); for (const u of Object.values(m.uniforms ?? {})) look(u?.value); } });
    const list = [...found].filter((t) => packable(t, C)); let n = 0; for (const [i, t] of list.entries()) { if (await pack(t)) n++; progress((i + 1) / list.length); await breathe?.(); } return n;
  }
  return { on, pack, packAll, unpack, stats, /** every packed texture there is now */ all };
}
