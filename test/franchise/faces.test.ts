// Player faces: each player's face spec from the franchise seed and his id (stable, distinct, aging with him), and the
// portrait plumbing that needs no DOM (what to draw, the cache key, which cached pictures to drop).
import { thenAndNow } from '../../src/client/franchise/career';
import { describe, expect, it } from 'vitest';
import { FACE_BUILD, FACE_VERSION, faceOf, faceSeedOf, generateFranchise, POSITIONS, teamOfPlayer } from '../../src/franchise';
import { evictions, faceCacheKey, faceJob, kitUniform, FACE_UI } from '../../src/client/faces/plan';
import { memoryFaceStore } from '../../src/client/faces/store';
import { resolveUniform } from '../../src/teams';
import { faceDistance } from '3d_engine/faces.js';
import { PORTRAIT } from '3d_engine/portrait.js';

const F = generateFranchise(11);
const ids = Object.keys(F.players);

describe('faces', () => {
  it('every position has a build; a face is the same every time and keyed on the franchise seed and id', () => {
    for (const p of POSITIONS) expect(FACE_BUILD[p]).toBeTruthy();
    const p = F.players[ids[0]!]!;
    expect(faceOf(F, p)).toEqual(faceOf(F, p));
    expect(faceSeedOf(F.seed, p.id)).not.toBe(faceSeedOf(F.seed + 1, p.id));
    expect(faceOf(F, p).version).toBe(FACE_VERSION);
  });

  it('a whole league of faces: all different, none close', () => {
    const faces = ids.map((id) => faceOf(F, F.players[id]!));
    expect(faces.length).toBeGreaterThan(1500);
    expect(new Set(faces.map((f) => JSON.stringify(f.values))).size).toBe(faces.length);
    // nearest neighbour of a sample against everyone
    let min = Infinity;
    for (let i = 0; i < 60; i++) for (let j = 0; j < faces.length; j++) if (j !== i) min = Math.min(min, faceDistance(faces[i]!, faces[j]!));
    expect(min).toBeGreaterThan(1.2);
  });

  it('ages with him: the same player ten seasons on keeps his face shape and gets older', () => {
    const p = F.players[ids[3]!]!, now = faceOf(F, p), later = faceOf({ ...F, clock: { ...F.clock, year: F.clock.year + 10 } }, p);
    expect(later.colors['skin']).toBe(now.colors['skin']);
    expect(later.choices['hair']).toBeDefined();
    expect(later.age).toBe(now.age + 10 > 38 ? 38 : now.age + 10);
    expect(later.values['head_age'] ?? 0).toBeGreaterThanOrEqual(now.values['head_age'] ?? 0);
  });

  it('what a portrait draws: his team colours and uniform, his number and build; free agents get a neutral backdrop', () => {
    const id = ids[5]!, job = faceJob(F, id)!, teamId = teamOfPlayer(F, id)!, team = F.league.teams.find((t) => t.id === teamId)!;
    expect(job.team.primary).toBe(team.palette.primary);
    expect(job.number).toBe(F.players[id]!.jersey);
    expect(job.body).toBe(FACE_BUILD[F.players[id]!.position]);
    const ku = kitUniform(resolveUniform(team, 'home'), team) as { helmet: { mask: string } };
    expect(['2bar', '3bar', 'cage']).toContain(ku.helmet.mask);
    const odd = resolveUniform(team, 'home'); odd.jersey.number.font = 'collegiate';
    expect((kitUniform(odd, team) as { jersey: { number: { font: string } } }).jersey.number.font).toBe('block');
    expect(faceJob(F, 'p999999')).toBeNull();
    const fa = { ...F, rosters: {} };
    expect(faceJob(fa, id)!.team).toEqual(FACE_UI.neutral);
  });

  it('his rookie face: his first season, in the colours of the team that drafted him, and a picture of its own', () => {
    const id = ids.find((x) => F.players[x]!.experience >= 6 && F.players[x]!.draft)!, p = F.players[id]!, other = F.league.teams.find((t) => t.id !== teamOfPlayer(F, id))!;
    const s = { ...F, players: { ...F.players, [id]: { ...p, draft: { ...p.draft!, teamId: other.id } } } };
    const then = faceJob(s, id, true)!, now = faceJob(s, id)!;
    expect(then.face.age).toBe(now.face.age - p.experience);
    expect(then.team.primary).toBe(other.palette.primary);
    expect(faceCacheKey(then, 'card', false, 2)).not.toBe(faceCacheKey(now, 'card', false, 2));
    // Undrafted: today's team stands in, since nothing says who he came in with.
    const un = { ...s, players: { ...s.players, [id]: { ...p, draft: null } } };
    expect(faceJob(un, id, true)!.team).toEqual(faceJob(un, id)!.team);
  });

  it('the two faces stand side by side from 32, with six seasons behind him', () => {
    const at = (age: number, experience: number) => thenAndNow({ ...F, players: { ...F.players, [ids[0]!]: { ...F.players[ids[0]!]!, birthYear: F.clock.year - age, experience } } }, ids[0]!);
    expect(at(34, 11)).toEqual({ rookie: 23, now: 34 });
    expect(at(31, 9)).toBeNull();
    expect(at(33, 5)).toBeNull();
  });

  it('cache keys change with the face, size, helmet and uniform; eviction drops the least recently used', async () => {
    const job = faceJob(F, ids[7]!)!;
    const k = faceCacheKey(job, 'thumb', false, 2);
    expect(faceCacheKey(job, 'thumb', false, 2)).toBe(k);
    expect(faceCacheKey(job, 'thumb', true, 2)).not.toBe(k);
    expect(faceCacheKey(job, 'card', false, 2)).not.toBe(k);
    expect(faceCacheKey({ ...job, uniformKey: 'x:2' }, 'thumb', false, 2)).not.toBe(k);
    expect(faceCacheKey(faceJob(F, ids[8]!)!, 'thumb', false, 2)).not.toBe(k);
    // the studio's version is in the key (new framing or lights re-render) and matches the vendored engine
    expect(k).toContain(`|p${FACE_UI.studioVersion}|`);
    expect(FACE_UI.studioVersion).toBe(PORTRAIT.version);
    expect(evictions([['a', 3], ['b', 1], ['c', 2]], 2)).toEqual(['b']);
    expect(evictions([['a', 1]], 2)).toEqual([]);
    const s = memoryFaceStore(), blob = new Blob(['x']);
    await s.put('k', blob);
    expect(await s.get('k')).toBe(blob);
    expect(await s.get('nope')).toBeNull();
  });
});
