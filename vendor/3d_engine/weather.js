// Outdoor surfaces that do not look tiled or new: broad patches of lighter and darker over the whole town, and walls that are dirtier near the ground. It asks
// the surface's own picture again at a much larger size, so it needs no extra texture and suits whatever it is put on.
//
//   weathered(material);                       // a MeshStandardMaterial with a map (now or later); same shader for every one of them
//   weathered(wall, { grime: 0.4, low: 1.4 });
import * as THREE from 'three';

export const WEATHER = {
  broad: 0.55, scale: 0.083, // how strong the patches are (0..1), and how much larger than the picture they run
  grime: 0.34, low: 1.1, dirt: '#6b563c', // how strong the dirt at the foot of a wall is, how high it reaches (m above `ground`), its colour
  ground: 0.1,
};

export function weathered(material, o = {}) {
  const C = { ...WEATHER, ...o }, U = { uWeather: { value: new THREE.Vector4(C.broad, C.scale, C.grime, C.low) }, uDirt: { value: new THREE.Color(C.dirt) }, uGround: { value: C.ground } }, before = material.onBeforeCompile, key = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (s, r) => {
    before?.call(material, s, r); Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWeatherP; varying float vWeatherUp;').replace('#include <project_vertex>', `#include <project_vertex>
	{ vec4 wp = vec4( transformed, 1.0 ); vec3 wn = objectNormal;
	#ifdef USE_INSTANCING
		wp = instanceMatrix * wp; wn = mat3( instanceMatrix ) * wn;
	#endif
	vWeatherP = ( modelMatrix * wp ).xyz; vWeatherUp = abs( normalize( mat3( modelMatrix ) * wn ).y ); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uWeather; uniform vec3 uDirt; uniform float uGround; varying vec3 vWeatherP; varying float vWeatherUp;').replace('#include <map_fragment>', `#include <map_fragment>
	#ifdef USE_MAP
	{ vec2 wu = vMapUv * uWeather.y; vec3 L = vec3( 0.3, 0.55, 0.15 ); float mean = max( 0.02, dot( textureLod( map, vec2( 0.5 ), 9.0 ).rgb, L ) ), a = dot( texture2D( map, wu + 0.37, 3.0 ).rgb, L ) / mean, b = dot( texture2D( map, wu.yx * 0.31 + 0.11, 3.0 ).rgb, L ) / mean, patchy = clamp( a * 0.5 + b * 0.5, 0.0, 2.0 );
	diffuseColor.rgb *= mix( 1.0, clamp( 1.0 + ( patchy - 1.0 ) * 2.2, 0.55, 1.4 ), uWeather.x );
	float foot = ( 1.0 - smoothstep( 0.0, uWeather.w * ( 0.55 + 0.6 * a ), vWeatherP.y - uGround ) ) * ( 1.0 - step( 0.6, vWeatherUp ) ); diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * uDirt * 1.6, foot * uWeather.z * 1.4 ); }
	#endif`);
  };
  material.customProgramCacheKey = () => `${key ? key() : ''}|weathered`; return material;
}
