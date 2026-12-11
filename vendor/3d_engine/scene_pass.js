/**
 * The scene draw for a composer, anti-aliased. Replaces RenderPass in src/look.js makeComposer.
 *
 * - MSAA: the scene is drawn into its own multisampled target (`samples`, from BUDGETS: 4 on desktop, 0 on phone), so
 *   alphaToCoverage on hair, beard, brow and card materials turns a strand's alpha into partial coverage. The
 *   composer's own targets have no MSAA (three r160 makes them with samples 0), so a RenderPass into them writes every
 *   fragment that survives its discard fully opaque. That is the hard, ragged hair outline. Only this one target is
 *   multisampled: the full-screen passes after it gain nothing from MSAA, and resolving each of them would cost a blit.
 * - Still-frame accumulation (`accumulate`: frames, 0 = off): while the view is still, each frame is drawn with the
 *   camera moved by a sub-pixel jitter (a Halton 2,3 sequence; the first frame unjittered) and averaged into a running
 *   mean, up to `accumulate` frames. Then the pass stops drawing the scene and repeats the mean (`done`). Any change
 *   starts over: reset(), `still = false` (motion: the plain single MSAA frame every frame), a moved camera or lens, or
 *   a new size. The pass can't see a changed scene (a new figure, a slider): the caller calls reset() for those.
 *   No reprojection, so it is for the close-up lab, the portrait studio and photo mode, not gameplay.
 *
 * Writes into the composer's read buffer (as RenderPass does: needsSwap false).
 */
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';

/** Radical inverse in base b: the Halton sequence's i-th value, in [0, 1). */
export function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }

/** Sub-pixel jitter of accumulated frame k, in pixels within [-0.5, 0.5): k = 0 is (0, 0), then Halton (2, 3). */
export function jitter(k) { const s = (x) => ((x + 0.5) % 1) - 0.5; return [s(halton(k, 2)), s(halton(k, 3))]; }

/** Bytes per pixel of the pass's targets: the MSAA colour (half float rgba) and depth-stencil samples plus the
 *  resolved texture, and the accumulation target if on. For budgets and reports. */
export function scenePassBytesPerPixel(samples, accumulate = 0) {
  const n = Math.max(0, samples | 0);
  return (n > 0 ? n * (8 + 4) + 8 : 8 + 4) + (accumulate > 1 ? 8 : 0);
}

export class ScenePass extends Pass {
  /** o.samples: MSAA samples (0: none; three caps it at the GPU's maximum); o.accumulate: still frames to average (0/1: off). */
  constructor(scene, camera, o = {}) {
    super();
    this.scene = scene; this.camera = camera; this.needsSwap = false;
    this.samples = Math.max(0, o.samples | 0); this.accumulate = Math.max(0, o.accumulate | 0);
    /** Set false while anything moves: every frame is then the plain single frame. */
    this.still = o.still !== false;
    this.frames = 0; // frames in the running mean
    this.width = 1; this.height = 1;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: this.samples });
    this.target.texture.name = 'ScenePass.msaa';
    this.acc = null;
    this.copy = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms), vertexShader: CopyShader.vertexShader, fragmentShader: CopyShader.fragmentShader, blending: THREE.NoBlending, depthTest: false, depthWrite: false });
    // running mean: acc = acc * (1 - 1/(k+1)) + frame / (k+1), as constant-alpha blending (rgb and alpha alike)
    // a NaN or Inf (a half-float overflow at one jittered sample: a specular spike) would poison the whole mean, so a
    // sample is made finite and capped at `maxValue` first; a single frame keeps it as it is, as RenderPass did
    this.maxValue = o.maxValue ?? 64;
    this.blend = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, maxValue: { value: this.maxValue } }, vertexShader: CopyShader.vertexShader,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float maxValue; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tDiffuse, vUv); if (any(isnan(c))) c = vec4(0.0); gl_FragColor = clamp(c, 0.0, maxValue); }`,
      transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor,
      blendSrcAlpha: THREE.ConstantAlphaFactor, blendDstAlpha: THREE.OneMinusConstantAlphaFactor, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(null);
    this._view = null; this._cam = new Float64Array(32); this._camSet = false;
  }

  /** Start the still frame over (the scene changed in a way the pass can't see). */
  reset() { this.frames = 0; }

  /** True once the still frame has all its samples (the scene isn't drawn again until something changes). */
  get done() { return this.accumulate > 1 && this.still && this.frames >= this.accumulate; }

  setSize(w, h) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    if (w === this.width && h === this.height) return;
    this.width = w; this.height = h; this.target.setSize(w, h); this.acc?.setSize(w, h); this.reset();
  }

  /** Has the camera (pose, lens, view offset) changed since the last frame? Records it. */
  cameraMoved() {
    const c = this.camera, a = this._cam; c.updateMatrixWorld();
    const m = c.matrixWorld.elements, p = c.projectionMatrix.elements; let moved = !this._camSet;
    for (let i = 0; i < 16; i++) { if (a[i] !== m[i] || a[16 + i] !== p[i]) moved = true; a[i] = m[i]; a[16 + i] = p[i]; }
    this._camSet = true; return moved;
  }

  render(renderer, writeBuffer, readBuffer) {
    const accumulating = this.accumulate > 1 && this.still;
    if (this.cameraMoved() || !accumulating) this.frames = 0;
    const out = this.renderToScreen ? null : readBuffer;
    if (accumulating && this.frames >= this.accumulate) { this.show(renderer, this.acc.texture, out); return; }

    // the scene, jittered by a sub-pixel offset when accumulating (k > 0)
    const k = accumulating ? this.frames : 0, c = this.camera;
    let saved = null;
    if (k > 0 && c.setViewOffset) {
      const [jx, jy] = jitter(k), v = c.view;
      saved = v && v.enabled ? { ...v } : false;
      if (saved) c.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX + jx * v.fullWidth / this.width, v.offsetY + jy * v.fullHeight / this.height, v.width, v.height);
      else c.setViewOffset(this.width, this.height, jx, jy, this.width, this.height);
    }
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target); renderer.render(this.scene, c); // three resolves the MSAA samples after the draw
    if (saved) c.setViewOffset(saved.fullWidth, saved.fullHeight, saved.offsetX, saved.offsetY, saved.width, saved.height);
    else if (saved === false) c.clearViewOffset();
    if (saved !== null) this.cameraMoved(); // record the restored projection, not the jittered one

    if (!accumulating) { renderer.setRenderTarget(prev); this.show(renderer, this.target.texture, out); return; }
    if (!this.acc) { this.acc = new THREE.WebGLRenderTarget(this.width, this.height, { type: THREE.HalfFloatType, depthBuffer: false }); this.acc.texture.name = 'ScenePass.acc'; }
    this.blend.uniforms.tDiffuse.value = this.target.texture; this.blend.uniforms.maxValue.value = this.maxValue; this.blend.blendAlpha = 1 / (k + 1);
    this.quad.material = this.blend; renderer.setRenderTarget(this.acc);
    const ac = renderer.autoClear; renderer.autoClear = false; this.quad.render(renderer); renderer.autoClear = ac; // blend onto the mean, don't clear it
    this.frames++;
    renderer.setRenderTarget(prev); this.show(renderer, this.acc.texture, out);
  }

  show(renderer, tex, out) {
    this.copy.uniforms.tDiffuse.value = tex; this.quad.material = this.copy;
    renderer.setRenderTarget(out); this.quad.render(renderer);
  }

  dispose() { this.target.dispose(); this.acc?.dispose(); this.copy.dispose(); this.blend.dispose(); this.quad.dispose(); }
}

/** Warm-up settings (warmPrograms): how often to ask whether the driver has finished (ms), and how long to wait at most (ms). */
export const WARM = { poll: 10, timeout: 8000 };

/**
 * The objects a frame from `camera` would draw: visible down the tree, with a visible material, and (frustumCulled ones)
 * inside the camera's frustum. What warmPrograms compiles: hidden helpers and parts out of shot get theirs when drawn.
 */
export function drawnObjects(scene, camera) {
  camera.updateMatrixWorld(); scene.updateMatrixWorld();
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const out = [];
  scene.traverseVisible((o) => {
    if (!o.material || o.isLight) return;
    if (![].concat(o.material).some((m) => m && m.visible !== false)) return;
    if (o.frustumCulled && !o.isSkinnedMesh && (o.isMesh || o.isLine || o.isPoints) && !fr.intersectsObject(o)) return; // skinned: bounds move with the pose
    out.push(o);
  });
  return out;
}

/**
 * Get a scene's programs ready before its first frame (three.js r160):
 * - the scene's light state is set up first (renderer.compile with the scene as its target). three draws the shadow
 *   maps before it sets up a frame's lights, so without this the first frame builds every shadow (depth) program for
 *   no lights and the next frame builds them all again for the real ones;
 * - the programs of the objects that frame draws (drawnObjects) are compiled with `target` bound (the composer's scene
 *   target, or null: the canvas), since a render target changes a program (tone mapping, colour space). Where the GPU
 *   offers KHR_parallel_shader_compile the driver builds them off the main thread and the promise waits for them (at
 *   most WARM.timeout); without it the promise resolves at once and they finish on first draw, as before.
 * -> Promise<{ programs: programs compiled here (a new figure's are mostly cached), parallel }>
 */
export function warmPrograms(renderer, scene, camera, o = {}) {
  const W = { ...WARM, ...o }, before = renderer.info.programs?.length ?? 0;
  const list = drawnObjects(scene, camera), view = new THREE.Object3D();
  view.traverse = (fn) => { for (const x of list) fn(x); }; // compile walks `view` for materials...
  view.traverseVisible = () => {}; // ...and the target scene for lights (once)
  const prev = renderer.getRenderTarget(); renderer.setRenderTarget(o.target ?? null);
  try { renderer.compile(view, camera, scene); } finally { renderer.setRenderTarget(prev); }
  const programs = (renderer.info.programs?.length ?? 0) - before, parallel = !!renderer.extensions?.has?.('KHR_parallel_shader_compile');
  if (!parallel || !programs) return Promise.resolve({ programs, parallel });
  const t0 = performance.now();
  return new Promise((resolve) => {
    const check = () => {
      if (renderer.info.programs.every((p) => p.isReady()) || performance.now() - t0 > W.timeout) resolve({ programs, parallel });
      else setTimeout(check, W.poll);
    };
    check();
  });
}
