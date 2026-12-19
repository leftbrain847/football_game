// J (2026-12-19 01:30): "Lean-lod as default ... on-field bodies only, built at line-up at the drawn level,
// change-of-possession pre-build". No roster warm-up; each man built at the detail he is drawn at; no level built
// while a snap is live; the incoming units pre-built during the break so the turnover line-up builds nothing.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FieldPlay } from '../../src/client/game/world';
import { LEAN_WARM, rosterWarmList, runSlice, type WarmBody } from '../../src/game/warm';
import type { FigureDetail } from '../../src/game/figure_detail';
import { CHART_SLOTS, matchLineups, type ChartSlot } from '../../src/franchise';
import { newTeam } from '../../src/teams';
import { smallFranchise } from '../league/fixtures';
import type { PlayerKit } from '../../src/client/game/players';

const LEVELS: FigureDetail[] = ['near', 'mid', 'far'];

/**
 * A kit shaped like 3d_engine 0.47.0's lazy figures: gear is cached per body, team and level (`gearLevel`); a figure
 * builds only the level it starts at, and `set` builds another unless told not to.
 */
function lazyKit() {
  const gear = new Set<string>();
  const builds: string[] = [];
  const sew = (team: unknown, o: any, d: FigureDetail): void => {
    const key = `${team}|${o.body?.heightIn ?? o.role}|${o.body?.position ?? ''}|${d}`;
    if (gear.has(key)) return;
    gear.add(key);
    builds.push(key);
  };
  const kit = {
    name: 'lazy',
    team: (look: any) => look.team.seed,
    player: (t: unknown, o: any) => {
      const root = new THREE.Group();
      const has = new Set<FigureDetail>();
      const start: FigureDetail = o.detail ?? 'mid';
      sew(t, o, start);
      has.add(start);
      return {
        root,
        animate() {},
        dispose() { root.removeFromParent(); },
        detail: {
          tris: { near: 3, mid: 2, far: 1 },
          set(d: FigureDetail, opts?: { build?: boolean }) {
            const k = d === 'close' ? 'near' : d;
            if (!has.has(k)) {
              if (opts?.build === false) return false;
              sew(t, o, k);
              has.add(k);
            }
            return true;
          },
          get parts() { return []; },
        },
      };
    },
    warm: (t: unknown, o: any) => sew(t, o, o.detail ?? 'all'),
    disposeTeam() {},
  };
  return { kit: kit as unknown as PlayerKit, gear, builds };
}

const player = (id: string, side: 'offense' | 'defense', x: number, y: number, role = 'WR'): any => ({ id, role, side, pos: { x, y }, vel: { x: 0, y: 0 }, facing: 0 });
const lens = (z: number) => ({ camera: { x: 26, y: 20, z }, lens: { fovDeg: 14, device: 'phone' as const } });
/** A camera a few metres from the field's origin (where a figure stands until a frame places him): he is drawn near. */
const close = { camera: { x: 0, y: 1, z: 4 }, lens: { fovDeg: 14, device: 'phone' as const } };

function field(kit: PlayerKit): any {
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
  const a = newTeam(), b = { ...newTeam(), seed: a.seed + 1 };
  const f: any = new FieldPlay({ add() {} }, kit, [a, b], ['home', 'away'], { widthYds: 53, totalYds: 120 }, 0.9144, 10);
  f.lean = LEAN_WARM;
  return f;
}

describe('lean warm-up config', () => {
  it('one object: lazy levels, none built mid-snap, the incoming starters only (now + special, depth 1, no pool), one new body a frame', () => {
    expect(LEAN_WARM).toEqual({
      lazyLevels: true,
      holdLevelPhases: ['live'],
      fallbackDetail: 'far',
      incoming: { units: ['now', 'special'], depths: 1, pool: false, holdPhases: ['live'] },
      incomingSliceMs: 4,
      incomingDetail: null,
    });
  });

  it('the incoming list of a generated matchup is the new offense and the other defense and both special teams, starters only', () => {
    const f = smallFranchise(11);
    const [home, away] = matchLineups(f, f.league.teams[0]!.id, f.league.teams[1]!.id)!;
    const list = rosterWarmList([home, away], 1, LEAN_WARM.incoming);
    const starters = new Set<string>();
    for (const [t, l] of [[0, home], [1, away]] as const)
      for (const src of [l, ...Object.values(l.packages ?? {})])
        for (const [s, ms] of Object.entries(src!.slots)) {
          const side = CHART_SLOTS[s as ChartSlot].side;
          if (side === 'special' || (side === 'offense') === (t === 1)) starters.add(`${t}:${ms[0]?.id}`);
        }
    expect(list.length).toBeGreaterThan(10);
    for (const w of list) expect(starters.has(`${w.team}:${w.id}`), `${w.team}:${w.id}`).toBe(true);
    // Far fewer than the old game-day list (every body either team can bring on).
    expect(list.length).toBeLessThan(rosterWarmList([home, away], 1).length / 2);
  });

  it('the pre-build slice: one new body a frame (a build longer than the slice ends it), cached bodies run on in the same frame', () => {
    let t = 0;
    const ran: string[] = [];
    const job = (name: string, ms: number) => () => { ran.push(name); t += ms; };
    const jobs = [job('cached1', 0.1), job('cached2', 0.1), job('new1', 60), job('new2', 60), job('cached3', 0.1)];
    const cfg = { idleWaitMs: 0, gapMs: 0, afterFrames: 0, venueWaitMs: 0, sliceMs: LEAN_WARM.incomingSliceMs };
    expect(runSlice(jobs, () => t, cfg)).toBe(3);
    expect(runSlice(jobs, () => t, cfg)).toBe(1);
    expect(runSlice(jobs, () => t, cfg)).toBe(1);
    expect(ran).toEqual(['cached1', 'cached2', 'new1', 'new2', 'cached3']);
  });
});

describe('FieldPlay with lazy detail levels', () => {
  it('kickoff warms only the men on the field, each at the detail he is drawn at; the swap then builds nothing', () => {
    const { kit, builds } = lazyKit();
    // The stand-ins play first (no detail levels); the real kit is warmed, then swapped in.
    const standIn = { name: 'stand-in', team: () => ({}), player: () => { const root = new THREE.Group(); return { root, animate() {}, dispose() { root.removeFromParent(); } }; }, disposeTeam() {} } as unknown as PlayerKit;
    const f = field(standIn);
    const view: any = { players: [player('QB1', 'offense', 26, 30, 'QB'), player('WR1', 'offense', 5, 30), player('CB1', 'defense', 5, 32, 'CB')], ball: {}, timeMs: 0 };
    f.setPlay(view, 0);
    // The broadcast camera, far up the sideline: every man is far.
    f.pickDetail(lens(-120), 'presnap');
    const { jobs, teams } = f.warmJobs(kit);
    expect(jobs.length).toBe(3);
    for (const j of jobs) j();
    expect(builds.length).toBe(3);
    expect(builds.every((k: string) => k.endsWith('|far'))).toBe(true);
    builds.length = 0;
    f.useKit(kit, true, teams);
    expect(builds).toEqual([]);
    // No roster warm-up is left to run.
    expect('rosterJobs' in f).toBe(false);
    vi.unstubAllGlobals();
  });

  it('a man is built at line-up at his last detail, a new man at the detail the camera draws him at; before any frame, the fallback', () => {
    const { kit, builds } = lazyKit();
    const f = field(kit);
    const view: any = { players: [player('QB1', 'offense', 26, 30, 'QB')], ball: {}, timeMs: 0 };
    f.setPlay(view, 0);
    expect(builds).toEqual([expect.stringMatching(/\|far$/)]);
    // A close camera: he is drawn near, so the presnap frame builds near.
    f.pickDetail(close, 'presnap');
    expect(f.figures.get('QB1').detail).toBe('near');
    builds.length = 0;
    f.setPlay({ ...view, players: [player('QB1', 'offense', 26, 30, 'QB'), player('RB1', 'offense', 26, 35, 'RB')] }, 0);
    // QB1 again at near (built), RB1 at what the camera draws him at: one build, of that detail only.
    expect(f.figures.get('QB1').detail).toBe('near');
    expect(builds.length).toBe(1);
    expect(builds[0]).toMatch(new RegExp(`\\|${f.figures.get('RB1').detail}$`));
    vi.unstubAllGlobals();
  });

  it('no level is built while a snap is live: he keeps his level until the whistle', () => {
    const { kit, builds } = lazyKit();
    const f = field(kit);
    f.setPlay({ players: [player('QB1', 'offense', 26, 30, 'QB')], ball: {}, timeMs: 0 } as any, 0);
    expect(f.figures.get('QB1').detail).toBe('far');
    builds.length = 0;
    f.pickDetail(close, 'live');
    expect(builds).toEqual([]);
    expect(f.figures.get('QB1').detail).toBe('far');
    f.pickDetail(close, 'resolved');
    expect(builds.length).toBe(1);
    expect(f.figures.get('QB1').detail).toBe('near');
    vi.unstubAllGlobals();
  });

  it('a change of possession pre-builds the incoming men at the detail most are drawn at, so their line-up builds nothing', () => {
    const { kit, builds } = lazyKit();
    const f = field(kit);
    const now = [player('QB1', 'offense', 26, 30, 'QB'), player('CB1', 'defense', 20, 32, 'CB')];
    f.setPlay({ players: now, ball: {}, timeMs: 0 } as any, 0);
    f.pickDetail(lens(-120), 'presnap');
    const body = (h: number, position: string) => ({ heightIn: h, weightLb: 200, position: position as any });
    const list: WarmBody[] = [
      { team: 1, id: 'bQB', number: 9, body: body(76, 'QB') },
      { team: 0, id: 'aLB', number: 50, body: body(74, 'LB') },
    ];
    builds.length = 0;
    const jobs = f.incomingJobs(list);
    expect(jobs.length).toBe(2);
    for (const j of jobs) j();
    expect(builds.every((k: string) => k.endsWith('|far'))).toBe(true);
    builds.length = 0;
    const turnover: any = { players: [player('bQB', 'offense', 26, 70, 'QB'), player('aLB', 'defense', 26, 75, 'LB')], ball: {}, timeMs: 0 };
    f.setPlay(turnover, 1, {}, { bQB: body(76, 'QB'), aLB: body(74, 'LB') });
    expect(builds).toEqual([]);
    vi.unstubAllGlobals();
  });
});
