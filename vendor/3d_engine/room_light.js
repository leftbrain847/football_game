// Rooms lit by light worked out ahead of time (tools/bake/): soft shadows under and behind everything, light bouncing off walls, daylight falling in at the
// windows. Two lights are kept apart, the lamps and the sky, so a room goes from afternoon to night by turning two numbers. It costs one texture read a pixel.
//
//   const light = roomLight(json, image, way);                     // tools/bake output; image, way: name.webp and name_d.webp decoded (how much light, and which way it comes from)
//   litByMap(material, light); litByAir(material, light);           // walls, floor, ceiling and mouldings / anything standing in the room
//   light.lamps.value.set('#ffd9a0').multiplyScalar(3); light.sky.value.set('#bcd0ff').multiplyScalar(day);
//   light.place(group);                                            // when the room is moved
import * as THREE from 'three';

export const ROOM_LIGHT = {
  direct: 0.12, // how much of the scene's own lights still reaches a baked surface (a gun's flash); the sun does not shine into rooms
  shine: 0.55, // how much of what glossy things mirror is kept, times how lit the place is
  lamps: ['#ffcf96', 3.2], sky: ['#c4d4ee', 2.6], // colour and strength at full
};

/** The light of one room: uniforms shared by all its materials. json: tools/bake; image: anything a THREE.Texture takes. */
export function roomLight(json, image, way, C = ROOM_LIGHT) {
  const pic = (i) => { const t = new THREE.Texture(i); t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.channel = 1; t.needsUpdate = !!i; return t; }, map = pic(image), dir = pic(way);
  const P = json.probes, bytes = (q) => (typeof q === 'string' ? Uint8Array.from(atob(q), (c) => c.charCodeAt(0)) : q), box3 = (q, format) => { const t = new THREE.Data3DTexture(bytes(q), P.n[0], P.n[1], P.n[2]); t.format = format; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; }, air = box3(P.data, THREE.RGFormat), airDir = box3(P.way, THREE.RGBAFormat);
  return {
    map, dir, air, airDir, range: { value: new THREE.Vector2(...json.range) }, lamps: { value: new THREE.Color(C.lamps[0]).multiplyScalar(C.lamps[1]) }, sky: { value: new THREE.Color(C.sky[0]).multiplyScalar(C.sky[1]) }, direct: { value: C.direct }, shine: { value: C.shine },
    inv: { value: new THREE.Matrix4() }, box: { value: new THREE.Vector4(P.half[0], P.half[1], P.y[0], P.y[1]) },
    place(object) { object.updateWorldMatrix(true, false); this.inv.value.copy(object.matrixWorld).invert(); }, dispose() { for (const t of [map, dir, air, airDir]) t.dispose(); },
  };
}

const PARS = 'uniform mat4 uRoomInv; uniform vec2 uRoomRange; uniform vec3 uRoomLamps; uniform vec3 uRoomSky; uniform float uRoomDirect; uniform float uRoomShine;\n';
const USE = `vec3 roomE = ( uRoomLamps * roomT.r * roomT.r * uRoomRange.x + uRoomSky * roomT.g * roomT.g * uRoomRange.y ) * PI;
	roomE *= roomTurn; reflectedLight.directDiffuse *= uRoomDirect; irradiance = roomE;`;
const END = `#ifdef USE_ENVMAP
	iblIrradiance = vec3( 0.0 ); radiance *= uRoomShine * min( 1.6, dot( roomE, vec3( 0.10 ) ) );
#endif`;

function patch(material, light, mode) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (s, r) => {
    before?.call(material, s, r); Object.assign(s.uniforms, { uRoomRange: light.range, uRoomLamps: light.lamps, uRoomSky: light.sky, uRoomDirect: light.direct, uRoomShine: light.shine, uRoomInv: light.inv });
    // three has just read the map; the second picture says which way the light comes from, so mouldings, folds and grain catch it. Its value
    // is for the flat of the wall: what a slope or a bump gets is worked out against that.
    let read = `vec3 roomT = lightMapTexel.rgb; vec3 roomN = mat3( uRoomInv ) * inverseTransformDirection( normal, viewMatrix ); vec3 roomF = mat3( uRoomInv ) * inverseTransformDirection( normalize( vRoomFlat ), viewMatrix );
	vec3 roomW = texture2D( uRoomDir, vLightMapUv ).rgb * 2.0 - 1.0; float roomA = 1.12 - length( roomW ); float roomTurn = clamp( ( roomA + dot( roomW, roomN ) ) / max( 0.12, roomA + dot( roomW, roomF ) ), 0.12, 2.2 );`;
    if (mode === 'map') { s.uniforms.uRoomDir = { value: light.dir }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 flat_n; varying vec3 vRoomFlat;').replace('#include <project_vertex>', '#include <project_vertex>\n\tvRoomFlat = normalMatrix * flat_n;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uRoomDir; varying vec3 vRoomFlat;'); }
    if (mode === 'air') {
      Object.assign(s.uniforms, { uRoomAir: { value: light.air }, uRoomAirDir: { value: light.airDir }, uRoomBox: light.box });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uRoomInv; varying vec3 vRoomP; varying vec3 vRoomN;').replace('#include <project_vertex>', `#include <project_vertex>
	{ vec4 rp = vec4( transformed, 1.0 ); vec3 rn = objectNormal;
	#ifdef USE_INSTANCING
		rp = instanceMatrix * rp; rn = mat3( instanceMatrix ) * rn;
	#endif
	vRoomP = ( uRoomInv * modelMatrix * rp ).xyz; vRoomN = mat3( uRoomInv ) * mat3( modelMatrix ) * rn; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nprecision highp sampler3D; uniform sampler3D uRoomAir; uniform sampler3D uRoomAirDir; uniform vec4 uRoomBox; varying vec3 vRoomP; varying vec3 vRoomN;');
      // looked up a little way out along the normal, so a table's top is brighter than its underside; and the sides of a thing are shaded by which way the light comes from
      read = `vec3 roomT; float roomTurn; { vec3 q = vRoomP + normalize( vRoomN ) * 0.25; vec3 roomS = vec3( textureSize( uRoomAir, 0 ) ); vec3 c = vec3( ( q.x / uRoomBox.x ) * 0.5 + 0.5, ( q.y - uRoomBox.z ) / ( uRoomBox.w - uRoomBox.z ), ( q.z / uRoomBox.y ) * 0.5 + 0.5 );
	c = ( clamp( c, 0.0, 1.0 ) * ( roomS - 1.0 ) + 0.5 ) / roomS; roomT = vec3( texture( uRoomAir, c ).rg, 0.0 ); vec3 w = texture( uRoomAirDir, c ).rgb * 2.0 - 1.0; roomTurn = max( 0.08, 1.0 + 2.2 * dot( w, mat3( uRoomInv ) * inverseTransformDirection( normal, viewMatrix ) ) ); }`;
    }
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${PARS}void main() {`).replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n\t${read}\n\t${USE}\n\t${END}`);
  };
  material.customProgramCacheKey = () => `${key ? key() : ''}|room_${mode}`; material.needsUpdate = true; return material;
}

/** A surface with a place in the light map (geometry with uv1: src/room_shell.js). */
export function litByMap(material, light) { material.lightMap = light.map; material.lightMapIntensity = 1; return patch(material, light, 'map'); }
/** Anything in the room: lit by what the bake measured in the air round it. */
export function litByAir(material, light) { return patch(material, light, 'air'); }
