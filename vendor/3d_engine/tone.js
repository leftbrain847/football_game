// A neutral tone curve for judging colour: scene colour passes through unchanged up to a knee, and only highlights
// above it roll off toward white. AgX and ACES (three.js's filmic curves) change mid-tone lightness and chroma: AgX
// brightens and desaturates mid-tones (measured on the lab's colour card: tools/colour_check.mjs), so a measured skin
// albedo rendered through it comes out grey. three.js r160 has no neutral curve, so this one is installed as its
// CustomToneMapping.
//
// The curve is the Khronos PBR Neutral tone mapper's highlight compression (Khronos Group, "PBR Neutral" tone mapping,
// github.com/KhronosGroup/ToneMapping, Apache License 2.0; reference GLSL by Emmett Lalish), with its knee and
// desaturation as settings and its dark offset (which removes a dielectric's 4% specular so a base colour reads back
// exactly) a setting too, off by default here: the card is Lambertian and the skin's measured colour (ISSA) includes its
// specular, so neither should lose it.
import * as THREE from 'three';

export const TONE = {
  /** Knee (linear, after exposure): below it colours pass unchanged. Khronos: 0.8 − 0.04. */
  start: 0.8,
  /** How fast colour compressed past the knee desaturates toward white. Khronos: 0.15. */
  desat: 0.15,
  /** Khronos's dark offset (the dielectric's F0): 0.04 in the reference, 0 here (see above). */
  offset: 0,
};

/** The curve on a linear rgb (after exposure): JS mirror of the GLSL below, for tests and tools. */
export function neutralTone([r, g, b], T = TONE) {
  let c = [r, g, b];
  const x = Math.min(...c), off = x < 2 * T.offset ? x - x * x / (4 * T.offset) : T.offset;
  if (T.offset > 0) c = c.map((v) => v - off);
  const peak = Math.max(...c); if (peak < T.start) return c;
  const d = 1 - T.start, np = 1 - (d * d) / (peak + d - T.start), k = 1 - 1 / (T.desat * (peak - np) + 1);
  return c.map((v) => v * (np / peak) * (1 - k) + np * k);
}

/** The curve as GLSL (CustomToneMapping's body), with exposure applied first as three's curves do. */
export function neutralToneGLSL(T = TONE) {
  const f = (v) => v.toFixed(5);
  return `vec3 CustomToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	${T.offset > 0 ? `float x = min( color.r, min( color.g, color.b ) );
	float offset = x < ${f(2 * T.offset)} ? x - x * x / ${f(4 * T.offset)} : ${f(T.offset)};
	color -= offset;` : ''}
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < ${f(T.start)} ) return color;
	float d = ${f(1 - T.start)};
	float newPeak = 1.0 - d * d / ( peak + d - ${f(T.start)} );
	color *= newPeak / peak;
	float g = 1.0 - 1.0 / ( ${f(T.desat)} * ( peak - newPeak ) + 1.0 );
	return mix( color, vec3( newPeak ), g );
}`;
}

const STUB = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
/**
 * Install the neutral curve as three's CustomToneMapping (a global shader chunk: every renderer set to
 * THREE.CustomToneMapping uses it). Returns false if this three.js no longer has the stub to replace.
 */
export function installNeutralTone(T = TONE) {
  const C = THREE.ShaderChunk, src = C.tonemapping_pars_fragment;
  if (src.includes('// neutral tone (src/tone.js)')) return true;
  if (!src.includes(STUB)) return false;
  C.tonemapping_pars_fragment = src.replace(STUB, `// neutral tone (src/tone.js)\n${neutralToneGLSL(T)}`);
  return true;
}

/**
 * Make an OutputPass (three/addons) honour CustomToneMapping too: r160's OutputPass only knows the built-in curves.
 * Adds a CUSTOM_TONE_MAPPING branch to its shader and sets that define when the renderer asks for the custom curve.
 */
export function customToneOutput(pass) {
  const m = pass.material, fs = m.fragmentShader, at = '#elif defined( AGX_TONE_MAPPING )';
  if (!fs.includes(at)) return pass;
  m.fragmentShader = fs.replace(at, `#elif defined( CUSTOM_TONE_MAPPING )\n\t\t\t\tgl_FragColor.rgb = CustomToneMapping( gl_FragColor.rgb );\n\t\t\t${at}`);
  const render = pass.render.bind(pass);
  pass.render = (renderer, ...rest) => {
    const custom = renderer.toneMapping === THREE.CustomToneMapping, had = !!m.defines?.CUSTOM_TONE_MAPPING;
    render(renderer, ...rest);
    if (custom !== had || (custom && !m.defines.CUSTOM_TONE_MAPPING)) {
      if (custom) m.defines.CUSTOM_TONE_MAPPING = ''; else delete m.defines.CUSTOM_TONE_MAPPING;
      m.needsUpdate = true; render(renderer, ...rest);
    }
  };
  return pass;
}
