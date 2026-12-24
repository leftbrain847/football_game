// Reads the sculpted creatures tools/beast/build.mjs packs (positions, normals, joints, weights, tones, shade, triangles as one text)
// into the arrays src/beast_rig.js draws. About 1 ms a level on a desktop core.
//   const shape = unpackBeast(DATA.levels[0]);
/** { n corners, m indices, lo, hi, data } -> { position, normal, uv, bone, weight, tone, shade, index } */
export function unpackBeast(q) {
  const s = atob(q.data), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i);
  const { n, m, lo, hi } = q, u = new Uint16Array(b.buffer, 0, n * 3), position = new Float32Array(n * 3), normal = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = n * 6;
  for (let i = 0; i < n * 3; i++) position[i] = lo[i % 3] + (hi[i % 3] - lo[i % 3]) * u[i] / 65535;
  const index = new Uint16Array(b.buffer, o, m).slice(); o += m * 2;
  for (let i = 0; i < n * 3; i++) normal[i] = ((b[o + i] << 24) >> 24) / 127; o += n * 3;
  const take = (c) => { const a = b.slice(o, o + c); o += c; return a; };
  return { position, normal, uv, bone: take(n * 4), weight: take(n * 4), tone: take(n), shade: take(n), index };
}
