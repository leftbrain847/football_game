// The army's baked data and everything about it that needs no GPU: the file reader, the pose matrices, each man's clip
// clock and the level choice. No three.js, no DOM: a test (or a worker) can run all of it.
//
//   ARMY                                  every knob (triangle caps and budget, level sizes, fade, look)
//   ARMY_ACTIONS                          the action names; army.put() takes the index
//   readArmyData(json, arrayBuffer)       army.json + army.bin -> typed views, validated (clear errors on bad data)
//   checkArmyBudget(data, cfg)            throws if a level of a kind is over its triangle cap
//   armyRestCentres(data, matrices?)     where a fallen man ends up, for his shadow
//   poseMatrices(data, out?)              every frame's skinning matrices, 12 floats a bone (rows of a 3x4)
//   createArmyClips(data, max, cfg)       per-slot clip state: which two pose frames a man is drawn from, and how mixed
//   armyLevel(px, prev, cfg)              0 near, 1 middle, 2 far, by height on screen with a hold band
//   fitArmyBudget(level, order, n, tris, budget)   demote the farthest men until the triangles fit

export const ARMY = {
  /** Most men one army draws (createArmy({ max }) overrides). */
  max: 700,
  /** Triangle cap per level of one man, near / middle / far. */
  triCaps: [1500, 400, 80],
  /** Triangles for all the men together on a phone, shadows excluded. */
  trisBudget: 150_000,
  /** Height on screen, in pixels of the viewportHeight given to end(), to be drawn near / middle (else far). */
  nearPx: 70,
  middlePx: 38,
  /** A finer level holds until the height falls this fraction under its threshold. */
  hold: 0.15,
  /** Which levels cast real shadows. */
  castShadow: [true, true, true],
  /** Seconds a change of action blends over. */
  fade: 0.15,
  /** A loop's rate is speed / clip.speed, held inside this range. */
  rate: [0.6, 1.6],
  /** Actions that start again when their clip ends, with the next variant (the rest hold the last frame). */
  repeat: ['attack', 'shoot', 'ride_attack', 'hammer', 'cheer'],
  /** Standing about: with more than one clip to choose from, a man takes another each time round, so nobody scratches for ever. */
  restless: ['hold', 'idle'],
  /** Actions that keep step: one clock per kind. */
  inStep: ['march'],
  /** Men differ a little: height and shade, +/- this share. */
  vary: { height: 0.04, shade: 0.04 },
  /** The plastic. */
  roughness: 0.42,
  metalness: 0.02,
  /** How much baked occlusion darkens the colour, and the light from the sky. */
  aoColor: 0.55,
  aoIndirect: 0.85,
  /** A hit flashes toward white for this long. */
  hit: { seconds: 0.18, mix: 0.45, glow: 0.12 },
  /** The soft contact shadow under every man: radius (share of the kind's radius), darkness, lift off the ground (m). */
  blob: { radius: 1.45, fallen: 1.5, strength: 0.42, lift: 0.025 },
  /** Kept around the view so men just outside still throw their shadows in (m). */
  cullMargin: 3,
  /** Team colours a shader holds. */
  maxSides: 4,
};

export const ARMY_ACTIONS = ['hold', 'march', 'run', 'attack', 'shoot', 'hit', 'fall', 'walk', 'carry', 'hammer', 'idle', 'cheer', 'ride_walk', 'ride_gallop', 'ride_attack'];

/** What a kind without an action does instead, nearest first (then it stands): a soldier told to walk marches, not glides. */
const STAND_IN = {
  walk: ['march'], march: ['walk'], run: ['march', 'walk'], carry: ['walk', 'march'], attack: ['shoot'], shoot: ['attack'],
  ride_walk: ['march', 'walk'], ride_gallop: ['run'], ride_attack: ['attack'],
};

const VERT_BYTES = 16, POSE_SHORTS = 8, QUAT = 32767;
const bad = (msg) => { throw new Error(`army data: ${msg}`); };
const int = (v, min, what) => (Number.isInteger(v) && v >= min ? v : bad(`${what} must be a whole number >= ${min}, got ${v}`));

export function readArmyData(json, buffer) {
  if (!json || json.v !== 1) bad(`unknown version ${json?.v} (this reader knows 1)`);
  if (!(buffer instanceof ArrayBuffer)) bad('the payload must be an ArrayBuffer');
  if (!(json.fps > 0) || !(json.unit > 0)) bad('fps and unit must be above 0');
  if (!Array.isArray(json.bones) || !json.bones.length) bad('no bones');
  const bones = json.bones.length, frames = int(json.frames, 1, 'frames');
  const view = (Type, offset, length, what) => {
    int(offset, 0, `${what} offset`);
    if (offset % 4) bad(`${what} offset ${offset} is not 4-byte aligned`);
    if (offset + length * Type.BYTES_PER_ELEMENT > buffer.byteLength) bad(`${what} runs past the end of the file (${buffer.byteLength} bytes)`);
    return new Type(buffer, offset, length);
  };
  const poses = view(Int16Array, json.poses?.offset, frames * bones * POSE_SHORTS, 'poses');
  const clips = [], byName = {};
  for (const [name, c] of Object.entries(json.clips ?? {})) {
    const clip = { name, id: clips.length, start: int(c.start, 0, `clip ${name} start`), frames: int(c.frames, 1, `clip ${name} frames`), loop: !!c.loop, speed: c.speed || 0, events: c.events ?? {}, strike: c.events?.strike ?? 0, length: (c.frames - 1) / json.fps };
    if (clip.start + clip.frames > frames) bad(`clip ${name} ends at frame ${clip.start + clip.frames}, past the ${frames} stored`);
    clips.push(clip); byName[name] = clip;
  }
  const kinds = Object.entries(json.kinds ?? {}).map(([name, k]) => {
    if (!(k.height > 0) || !(k.radius > 0)) bad(`kind ${name} needs a height and a radius`);
    if (!Array.isArray(k.lods) || k.lods.length !== 3) bad(`kind ${name} needs 3 levels of detail`);
    const lods = k.lods.map((l, i) => {
      const what = `kind ${name} level ${i}`, n = int(l.verts?.count, 3, `${what} vertex count`), ni = int(l.index?.count, 3, `${what} index count`);
      if (ni % 3) bad(`${what} index count ${ni} is not whole triangles`);
      const bytes = view(Uint8Array, l.verts.offset, n * VERT_BYTES, `${what} vertices`), index = view(Uint16Array, l.index.offset, ni, `${what} indices`);
      for (let j = 0; j < ni; j++) if (index[j] >= n) bad(`${what} index ${index[j]} is past its ${n} vertices`);
      for (let v = 0; v < n; v++) if (bytes[v * VERT_BYTES + 6] >= bones || bytes[v * VERT_BYTES + 7] >= bones) bad(`${what} vertex ${v} names a bone past the ${bones} listed`);
      return { verts: bytes, vertCount: n, index, tris: ni / 3 };
    });
    for (const [action, list] of Object.entries(k.actions ?? {})) for (const c of list) if (!byName[c]) bad(`kind ${name} action ${action} names a clip that is not there: ${c}`);
    if (!k.actions?.hold?.length) bad(`kind ${name} has no hold action`);
    const own = (a) => k.actions[a]?.length > 0;
    const actions = ARMY_ACTIONS.map((a) => k.actions[[a, ...(STAND_IN[a] ?? []), 'hold'].find(own)].map((c) => byName[c].id));
    return { name, height: k.height, radius: k.radius, lods, actions, own: ARMY_ACTIONS.filter(own) };
  });
  if (!kinds.length) bad('no kinds');
  return { fps: json.fps, unit: json.unit, bones: json.bones, frames, poses, clips, clipsByName: byName, kinds, kindIndex: Object.fromEntries(kinds.map((k, i) => [k.name, i])) };
}

export function checkArmyBudget(data, cfg = ARMY) {
  for (const k of data.kinds) k.lods.forEach((l, i) => { if (l.tris > cfg.triCaps[i]) bad(`kind ${k.name} level ${i} has ${l.tris} triangles, over the cap of ${cfg.triCaps[i]}`); });
  return data;
}

/** One level's vertices as plain arrays: position (m), normal (int8), skin (bone0, bone1, weight0, far flag), paint (ao, tone). */
export function armyVertices(lod, unit, far) {
  const n = lod.vertCount, b = lod.verts, i16 = new Int16Array(b.buffer, b.byteOffset, n * VERT_BYTES / 2), i8 = new Int8Array(b.buffer, b.byteOffset, n * VERT_BYTES);
  const position = new Float32Array(n * 3), normal = new Int8Array(n * 3), skin = new Float32Array(n * 4), paint = new Uint8Array(n * 2);
  for (let v = 0; v < n; v++) {
    const o = v * VERT_BYTES;
    for (let c = 0; c < 3; c++) { position[v * 3 + c] = i16[v * 8 + c] * unit; normal[v * 3 + c] = i8[o + 8 + c]; }
    skin[v * 4] = b[o + 6]; skin[v * 4 + 1] = b[o + 7]; skin[v * 4 + 2] = b[o + 11] / 255; skin[v * 4 + 3] = far ? 1 : 0;
    paint[v * 2] = b[o + 12]; paint[v * 2 + 1] = b[o + 13];
  }
  return { position, normal, skin, paint };
}

/** out[(frame * bones + bone) * 12 ...]: three rows (m0 m1 m2 t) with scale in the 3x3. */
export function poseMatrices(data, out = new Float32Array(data.frames * data.bones.length * 12)) {
  const p = data.poses, count = data.frames * data.bones.length;
  for (let i = 0; i < count; i++) {
    const a = i * 8, o = i * 12;
    let x = p[a] / QUAT, y = p[a + 1] / QUAT, z = p[a + 2] / QUAT, w = p[a + 3] / QUAT;
    const len = Math.hypot(x, y, z, w) || 1; x /= len; y /= len; z /= len; w /= len;
    const s = p[a + 7] / QUAT;
    out[o] = (1 - 2 * (y * y + z * z)) * s; out[o + 1] = 2 * (x * y - z * w) * s; out[o + 2] = 2 * (x * z + y * w) * s; out[o + 3] = p[a + 4] * data.unit;
    out[o + 4] = 2 * (x * y + z * w) * s; out[o + 5] = (1 - 2 * (x * x + z * z)) * s; out[o + 6] = 2 * (y * z - x * w) * s; out[o + 7] = p[a + 5] * data.unit;
    out[o + 8] = 2 * (x * z - y * w) * s; out[o + 9] = 2 * (y * z + x * w) * s; out[o + 10] = (1 - 2 * (x * x + y * y)) * s; out[o + 11] = p[a + 6] * data.unit;
  }
  return out;
}

/**
 * Where each kind's middle ends up in each clip's last frame, against its feet: out[(kind * clips + clip) * 2] = x, z
 * (m, the figure facing +z). Read off the far level's vertices: a fallen man's contact shadow slides there.
 */
export function armyRestCentres(data, matrices = poseMatrices(data)) {
  const nC = data.clips.length, out = new Float32Array(data.kinds.length * nC * 2), B = data.bones.length;
  data.kinds.forEach((kind, k) => {
    const lod = kind.lods[2], v = armyVertices(lod, data.unit, true);
    for (const c of data.clips) {
      let x = 0, z = 0;
      const row = (c.start + c.frames - 1) * B * 12, p = v.position;
      for (let i = 0; i < lod.vertCount; i++) {
        const o = row + v.skin[i * 4] * 12, a = p[i * 3], b = p[i * 3 + 1], d = p[i * 3 + 2];
        x += matrices[o] * a + matrices[o + 1] * b + matrices[o + 2] * d + matrices[o + 3];
        z += matrices[o + 8] * a + matrices[o + 9] * b + matrices[o + 10] * d + matrices[o + 11];
      }
      out[(k * nC + c.id) * 2] = x / lod.vertCount; out[(k * nC + c.id) * 2 + 1] = z / lod.vertCount;
    }
  });
  return out;
}

// What one man was put with, handed over in a buffer: a fraction passed from function to function may be boxed on the heap.
const SPEED = 0, ACT_T = 1, PERIOD = 2, BLOW_AT = 3, CLIP_T = 4;
/** given[CLIP_T] from given[ACT_T, PERIOD, BLOW_AT] and the clip's `strike` and `length` (s). See strikeTime. */
function lineUp(given, clip) {
  const t = given[ACT_T], land = Math.max(1e-3, given[BLOW_AT] * given[PERIOD]), rest = Math.max(1e-3, given[PERIOD] - land), strike = clip.strike;
  if (t < land) given[CLIP_T] = strike >= land ? strike * t / land : Math.max(0, strike - land + t);
  else given[CLIP_T] = Math.min(clip.length, strike + (t - land) * Math.max(1, (clip.length - strike) / rest));
}

/**
 * Where in a blow's clip to be, so it lands when the game says it does: the game is t seconds into a blow of `period` that
 * lands at the share `blowAt`; the clip is `length` long and lands at `strike`. A clip shorter than the game's wait starts
 * late, a longer one is hurried; either way t = blowAt * period shows the strike. Pure.
 */
export function strikeTime(t, period, blowAt, strike, length) {
  const g = new Float64Array(5); g[ACT_T] = t; g[PERIOD] = period; g[BLOW_AT] = blowAt;
  lineUp(g, { strike, length }); return g[CLIP_T];
}

/** A steady 0..1 number for a slot (salt: a different number for the same slot). */
export function armyHash(slot, salt = 0) {
  let h = Math.imul((slot + 1) ^ Math.imul(salt + 1, 0x27d4eb2d), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Per-slot clip state in typed arrays. begin(dt) once a frame, then put(slot, kind, action, speed, actT, period, blowAt) for each man;
 * the answer is in frameA[slot], frameB[slot], mix[slot] (rows of the pose texture), clip[slot] and clock[slot] (s).
 * A man not put on the frame before starts fresh (no blend from a dead man's pose).
 */
export function createArmyClips(data, max = ARMY.max, cfg = ARMY) {
  const f32 = () => new Float32Array(max);
  const frameA = f32(), frameB = f32(), mix = f32(), clock = new Float64Array(max), lastT = new Float64Array(max), blend = f32();
  const prev = new Int32Array(max), clip = new Int16Array(max), loops = new Int32Array(max), seen = new Int32Array(max).fill(-2);
  const act = new Uint8Array(max), kindOf = new Uint8Array(max);
  const repeats = ARMY_ACTIONS.map((a) => cfg.repeat.includes(a)), steps = ARMY_ACTIONS.map((a) => cfg.inStep.includes(a)), restless = ARMY_ACTIONS.map((a) => cfg.restless.includes(a));
  const nK = data.kinds.length, stepClock = new Float64Array(nK), stepSum = new Float64Array(nK), stepN = new Int32Array(nK);
  const given = new Float64Array(5);
  const now = new Float64Array(1); // this frame's dt (a plain `let` of a fraction would be boxed anew each frame)
  let frame = 0;
  const variant = (slot, list) => list[(Math.floor(armyHash(slot, 1) * list.length) + loops[slot]) % list.length];
  // the pose on screen now, to blend out of: the heavier of the two frames
  const freeze = (slot) => { prev[slot] = mix[slot] < 0.5 ? frameA[slot] : frameB[slot]; blend[slot] = 0; };
  const api = {
    given, frameA, frameB, mix, clock, clip, blend,
    begin(step) {
      now[0] = step; frame++;
      for (let k = 0; k < nK; k++) { stepClock[k] += step * (stepN[k] ? stepSum[k] / stepN[k] : 1); stepSum[k] = 0; stepN[k] = 0; }
    },
    put(slot, kind, action, speed, actT, period = 0, blowAt = 0.5) {
      given[SPEED] = speed; given[ACT_T] = actT; given[PERIOD] = period; given[BLOW_AT] = blowAt; api.play(slot, kind, action);
    },
    /** put, with speed, actT, period and blowAt already in `given` (in that order): what the army calls every frame. */
    play(slot, kind, action) {
      const speed = given[SPEED], actT = given[ACT_T];
      const list = data.kinds[kind].actions[action], fresh = seen[slot] !== frame - 1 || kindOf[slot] !== kind, changed = fresh || act[slot] !== action;
      seen[slot] = frame;
      if (changed) {
        if (fresh) blend[slot] = 1; else freeze(slot);
        act[slot] = action; kindOf[slot] = kind; loops[slot] = 0; lastT[slot] = -1;
        clip[slot] = steps[action] ? list[0] : variant(slot, list);
        const c = data.clips[clip[slot]];
        clock[slot] = c.loop && !repeats[action] ? armyHash(slot, 2) * c.frames / data.fps : 0;
      } else if (repeats[action] && actT >= 0 && actT < lastT[slot] - 1e-6) { // the game's own clock started over
        loops[slot]++; freeze(slot); clip[slot] = variant(slot, list);
      }
      let c = data.clips[clip[slot]];
      const rate = c.loop && c.speed > 0 ? Math.min(cfg.rate[1], Math.max(cfg.rate[0], speed / c.speed)) : 1;
      let t;
      if (actT >= 0) {
        lastT[slot] = actT;
        if (given[PERIOD] > 0 && c.strike > 0) lineUp(given, c); else given[CLIP_T] = actT;
        t = given[CLIP_T];
      }
      else if (steps[action]) { stepSum[kind] += rate; stepN[kind]++; t = stepClock[kind]; }
      else t = changed ? clock[slot] : clock[slot] + now[0] * rate;
      let dur = c.frames / data.fps;
      if (actT < 0 && t >= dur && (repeats[action] || (restless[action] && list.length > 1))) { // the next swing, or the next way to stand about
        t -= dur; loops[slot]++; freeze(slot); clip[slot] = variant(slot, list); c = data.clips[clip[slot]]; dur = c.frames / data.fps;
        t = Math.min(t, dur);
      }
      const wraps = c.loop && (!repeats[action] || actT >= 0);
      t = wraps ? t % dur : Math.min(t, (c.frames - 1) / data.fps);
      clock[slot] = t;
      const at = t * data.fps, i = Math.min(c.frames - 1, Math.floor(at + 1e-6)), j = c.loop ? (i + 1) % c.frames : Math.min(c.frames - 1, i + 1);
      const u = Math.min(1, Math.max(0, at - i));
      if (!changed) blend[slot] = Math.min(1, blend[slot] + now[0] / cfg.fade);
      const b = blend[slot];
      if (b < 1) { frameA[slot] = prev[slot]; frameB[slot] = c.start + (u < 0.5 ? i : j); mix[slot] = b * b * (3 - 2 * b); }
      else { frameA[slot] = c.start + i; frameB[slot] = c.start + j; mix[slot] = u; }
    },
  };
  return api;
}

const floorOf = (k, cfg) => (k === 0 ? cfg.nearPx : cfg.middlePx);

/** The level a height on screen asks for. prev (a finer level) holds until the height falls `hold` under its floor. */
export function armyLevel(px, prev = -1, cfg = ARMY) {
  const raw = px >= cfg.nearPx ? 0 : px >= cfg.middlePx ? 1 : 2;
  return prev >= 0 && prev < raw && px >= floorOf(prev, cfg) * (1 - cfg.hold) ? prev : raw;
}

/**
 * level[i] (changed in place) for i < n, order: the men farthest first, tris(i, level): a man's triangles.
 * Each pass drops men one level, farthest first, until the total fits. -> the total
 */
export function fitArmyBudget(level, order, n, tris, budget) {
  let total = 0;
  for (let i = 0; i < n; i++) total += tris(i, level[i]);
  for (let pass = 0; pass < 2 && total > budget; pass++) {
    for (let o = 0; o < n && total > budget; o++) {
      const i = order[o];
      if (level[i] >= 2) continue;
      total -= tris(i, level[i]); level[i]++; total += tris(i, level[i]);
    }
  }
  return total;
}
