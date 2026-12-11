/**
 * The look: post-processing that takes a lit scene to a finished frame (ambient occlusion, bloom, tone output, a colour
 * grade with vignette, anti-aliasing). Settings live in LOOK; a game can pass its own grade.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ScenePass } from './scene_pass.js';
import { BUDGET } from './budget.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { customToneOutput } from './tone.js';

export const LOOK = {
  ao: { radius: 1.4, distanceExponent: 1.6, thickness: 2.5, scale: 3.2, distanceFallOff: 1.0, samples: 16 },
  bloom: { strength: 0.18, radius: 0.5, threshold: 0.92 },
  grade: { sat: 1.08, contrast: 1.06, warm: 0.03, vig: 0.28 },
  /**
   * A camera's own marks, for a frame meant to read as a photo (off unless asked: games don't use it). After the
   * output transform, in display colour: `grain` (sensor noise, share of full scale, strongest in the shadows as a sensor's is after its gamma; `size`
   * in CSS pixels, so supersampling doesn't average it away; `chroma`: its colour share), `vignette` (darkening at the
   * corners), `fringe` (lateral chromatic aberration: red and blue pulled apart by this share of the frame at the corner),
   * a film tone curve (`lift`: blacks raised, `contrast`: an S, `rolloff`: highlights desaturate toward white past this
   * luminance, by `hlDesat`), `sat` and a white balance (`wb`, rgb gains).
   */
  /**
   * Still-frame accumulation (src/scene_pass.js): sub-pixel-jittered frames averaged while nothing moves. frames: how
   * many (0 = off). Off for games (no reprojection); the lab, portrait studio and photo mode turn it on.
   */
  still: { frames: 16 },
  photo: { grain: 0.04, size: 1, chroma: 0.3, vignette: 0.16, fringe: 0.0018, lift: 0.012, contrast: 0.06, rolloff: 0.72, hlDesat: 0.35, sat: 0.96, wb: [1, 1, 1] },
};

export const PhotoShader = {
  uniforms: { tDiffuse: { value: null }, seed: { value: 0 }, px: { value: 1 }, aspect: { value: 1 }, grain: { value: 0 }, size: { value: 1 }, chroma: { value: 0 }, vignette: { value: 0 }, fringe: { value: 0 },
    lift: { value: 0 }, contrast: { value: 0 }, rolloff: { value: 1 }, hlDesat: { value: 0 }, sat: { value: 1 }, wb: { value: new THREE.Vector3(1, 1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float seed, px, aspect, grain, size, chroma, vignette, fringe, lift, contrast, rolloff, hlDesat, sat; uniform vec3 wb; varying vec2 vUv;
  float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  void main(){
    vec2 d=vUv-0.5, da=d*vec2(aspect,1.0); float r2=dot(da,da)/(0.25*(aspect*aspect+1.0)); // 1 at the corner
    vec2 f=d*fringe*r2*2.0;
    vec4 c=texture2D(tDiffuse,vUv); vec3 x=vec3(texture2D(tDiffuse,vUv+f).r, c.g, texture2D(tDiffuse,vUv-f).b);
    x*=wb; float l=dot(x,vec3(0.2126,0.7152,0.0722));
    x=mix(vec3(l),x,sat*(1.0-hlDesat*smoothstep(rolloff,1.0,l)));
    x=clamp(x,0.0,1.0); x=mix(x,x*x*(3.0-2.0*x),contrast); x=lift+(1.0-lift)*x;
    x*=1.0-vignette*smoothstep(0.15,1.0,r2);
    vec2 cell=floor(gl_FragCoord.xy/(px*size)); float s=fract(seed*0.618)*97.0;
    float g=(h12(cell+s)+h12(cell*1.37+s+11.0)-1.0); vec3 gc=vec3(h12(cell+s+23.0),h12(cell+s+41.0),h12(cell+s+59.0))-0.5;
    l=dot(x,vec3(0.2126,0.7152,0.0722)); float amp=grain*(1.25-0.75*l);
    x+=amp*(vec3(g)*(1.0-chroma)+gc*chroma*1.4);
    gl_FragColor=vec4(clamp(x,0.0,1.0),c.a);} `,
};

/** The photo pass's uniforms set from settings P (LOOK.photo's shape); px: the canvas's pixels per CSS pixel. */
export function setPhoto(pass, P = LOOK.photo, px = 1, aspect = 1) {
  const u = pass.uniforms;
  for (const k of ['grain', 'size', 'chroma', 'vignette', 'fringe', 'lift', 'contrast', 'rolloff', 'hlDesat', 'sat']) u[k].value = P[k];
  u.wb.value.fromArray(P.wb); u.px.value = px; u.aspect.value = aspect; return pass;
}

export const GradeShader = {
  uniforms: { tDiffuse: { value: null }, sat: { value: 1 }, contrast: { value: 1 }, warm: { value: 0 }, vig: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float sat, contrast, warm, vig; varying vec2 vUv;
  void main(){ vec4 c=texture2D(tDiffuse,vUv); vec3 x=c.rgb; float l=dot(x,vec3(0.2126,0.7152,0.0722));
    x=mix(vec3(l),x,sat); x=(x-0.5)*contrast+0.5; x+=vec3(warm,warm*0.4,-warm);
    float d=distance(vUv,vec2(0.5)); x*=1.0-vig*smoothstep(0.35,0.85,d); gl_FragColor=vec4(clamp(x,0.0,1.0),c.a);} `,
};

/**
 * A composer for scene + camera at w x h device pixels. o.ao: false to skip AO (phones, orthographic cameras);
 * o.post: false for no AO, bloom, grade or SMAA (just the output); o.photo: true to end with the camera's marks
 * (LOOK.photo; comp.photo is the pass: setPhoto it, and move its seed each frame for live grain).
 * The scene is drawn into an MSAA target (o.msaa samples, default BUDGET.msaa) so alphaToCoverage works; o.still:
 * frames of still-frame accumulation (0, the default, = off; see ScenePass). comp.scenePass is that pass: set its
 * `still` each frame and reset() it when the scene changes.
 */
export function makeComposer(renderer, scene, camera, w, h, o = {}, look = LOOK) {
  const comp = new EffectComposer(renderer);
  // the scene pass has its own (MSAA) depth: the ping-pong targets need none
  const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
  comp.reset(new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType, depthBuffer: false }));
  comp.scenePass = new ScenePass(scene, camera, { samples: o.msaa ?? BUDGET.msaa ?? 0, accumulate: o.still ?? 0 });
  comp.addPass(comp.scenePass);
  const dispose = comp.dispose.bind(comp);
  comp.dispose = () => { for (const p of comp.passes) p.dispose?.(); dispose(); };
  if (o.post === false) { comp.addPass(customToneOutput(new OutputPass())); return withPhoto(comp, o, look, w, h); } // customToneOutput: three's CustomToneMapping too (src/tone.js)
  if (o.ao !== false) {
    const ao = new GTAOPass(scene, camera, w, h);
    ao.updateGtaoMaterial(look.ao);
    ao.blendIntensity = 1.0; if (o.aoOut) ao.output = GTAOPass.OUTPUT[o.aoOut]; comp.addPass(ao); comp.ao = ao;
  }
  comp.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), look.bloom.strength, look.bloom.radius, look.bloom.threshold));
  comp.addPass(customToneOutput(new OutputPass()));
  const grade = new ShaderPass(GradeShader); for (const k of Object.keys(look.grade)) grade.uniforms[k].value = look.grade[k]; comp.addPass(grade);
  comp.addPass(new SMAAPass(w, h));
  return withPhoto(comp, o, look, w, h);
}

function withPhoto(comp, o, look, w, h) {
  if (o.photo) { comp.photo = setPhoto(new ShaderPass(PhotoShader), look.photo, 1, w / Math.max(1, h)); comp.addPass(comp.photo); }
  return comp;
}
