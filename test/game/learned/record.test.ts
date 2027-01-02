/** The snap record (src/game/learned/record/): it reads a play and never touches it. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, applyPresnapInputs, createPlay, resolveConfig, step, type PlayState } from '../../../engine/src';
import { CORE_PLAYS, coreJobs, coreLayer, lineUpCore, partsOf } from '../../../src/game/learned/core_plays';
import { DEFAULT_NEXT_SETTINGS, nextLayers } from '../../../src/game/next';
import {
  MAN_COLUMNS, MATCHUP_IDS, assignmentsOf, canThrow, eligibleOf, gainEpa, lostEpa, matchesAt, measureTargets, recordSnap, targetsAt, SnapFilm, type Matches, type SnapRecord,
} from '../../../src/game/learned/record';

const layers = nextLayers(DEFAULT_NEXT_SETTINGS), zone = resolveConfig(DEFAULT_GAME_CONFIG, ...layers), man = resolveConfig(DEFAULT_GAME_CONFIG, ...layers, { defense: { coverage: 'man' } });
const sit = { down: 1, distance: 10, yardsToGoal: 60 };
const ready = (play: string, seed: number, config = zone): PlayState => applyPresnapInputs(createPlay(config, { ...sit, seed }), [{ type: 'callPlay', playId: play }], config).state;
const snapped = (play: string, seed: number, ticks: number, config = zone): PlayState => { let s = step(ready(play, seed, config), [{ type: 'snap' }], config); for (let i = 0; i < ticks && s.phase !== 'resolved'; i++) s = step(s, [], config); return s; };
const PLAYS = ['mesh', 'stick', 'fourVerticals', 'insideZone', 'toss'];

describe('who is matched with whom', () => {
  it('gives all 22 an answer on every tick, always a man on the other side, in a matchup that fits the moment', () => {
    for (const play of PLAYS) for (const seed of [1, 2, 3]) {
      let s = ready(play, seed), m: Matches | null = null;
      for (let i = 0; i < 400; i++) {
        m = matchesAt(s, zone, m);
        expect(Object.keys(m.by)).toHaveLength(22);
        for (const d of s.disks) {
          const x = m.by[d.id]!, vs = x.vs ? s.disks.find((o) => o.id === x.vs) : undefined;
          expect(x.seat).toBe(d.side === 'offense' ? 'first' : 'second');
          if (x.vs) expect(vs!.side).not.toBe(d.side);
          if (x.matchup && x.matchup !== 'passer') expect(x.vs).not.toBeNull();
          if (x.matchup === 'at_ball') expect(m.stage).toBe('air');
          if (x.matchup === 'pass_block' || x.matchup === 'passer') expect(['set', 'passer']).toContain(m.stage);
        }
        if (s.phase === 'resolved') break;
        s = step(s, i === 0 ? [{ type: 'snap' }] : [], zone);
      }
      expect(m!.stage).toBe('over');
    }
  });
  it('a locked-up pair look at each other', () => {
    let pairs = 0;
    for (const play of ['mesh', 'insideZone']) for (let t = 10; t < 30; t += 5) {
      const s = snapped(play, 2, t), m = matchesAt(s, zone);
      if (!['passer', 'carry', 'mesh'].includes(m.stage)) continue;
      for (const e of s.line?.engagements ?? []) { pairs++; expect(m.by[e.rusherId]).toMatchObject({ vs: e.blockerIds[0], why: 'engaged' }); for (const b of e.blockerIds) expect(m.by[b]).toMatchObject({ vs: e.rusherId, why: 'engaged' }); }
    }
    expect(pairs).toBeGreaterThan(8);
  });
  it('in man coverage a defender is on the man the call gave him, and the passer is on his rush', () => {
    const s = snapped('stick', 3, 12, man), m = matchesAt(s, man), jobs = s.defense.assignments!;
    let on = 0;
    for (const [id, a] of Object.entries(jobs)) if (a.type === 'man') { on++; expect(m.by[id]).toMatchObject({ matchup: 'coverage', vs: a.targetId, why: 'man' }); }
    expect(on).toBeGreaterThan(3);
    expect(m.by['o0']).toMatchObject({ matchup: 'passer' });
    expect(s.line!.rushers).toContain(m.by['o0']!.vs);
  });
  it('the runner is on a tackler, and the passer who handed off is in none of the six', () => {
    const s = snapped('insideZone', 2, 14), m = matchesAt(s, zone);
    expect(m.stage).toBe('carry');
    expect(m.by['o5']).toMatchObject({ matchup: 'tackle', seat: 'first' });
    expect(m.by['o0']).toMatchObject({ matchup: null, why: 'handed_off' });
  });
  it('works with men left out: a pass with no lines, a run with only the lines and the runner', () => {
    const only = (s: PlayState, keep: (role: string) => boolean): PlayState => ({ ...s, disks: s.disks.filter((d) => keep(d.role)) });
    for (const [play, keep] of [['stick', (r: string) => r !== 'OL' && r !== 'DL'], ['insideZone', (r: string) => ['QB', 'RB', 'OL', 'DL'].includes(r)]] as const) for (const seed of [1, 2]) {
      const { record } = recordSnap(only(ready(play, seed), keep), zone, sit, { seed });
      const col = MAN_COLUMNS.indexOf('matchup'), vs = MAN_COLUMNS.indexOf('vs'), used = new Set(record.ticks.flatMap((t) => t.men.map((m) => MATCHUP_IDS[m[col]!])));
      expect(record.end).not.toBeNull();
      if (play === 'stick') {
        // Nobody rushes; after a catch his teammates block downfield, so `run_block` may appear.
        expect(used.has('pass_block')).toBe(false);
        expect(record.men.filter((m) => m.eligible?.rule === 'eligible')).toHaveLength(5);
        const first = record.ticks[5]!;
        record.men.forEach((m, i) => { if (m.role !== 'QB') expect([MATCHUP_IDS[first.men[i]![col]!], first.men[i]![vs]! >= 0]).toEqual(['coverage', true]); else expect(MATCHUP_IDS[first.men[i]![col]!]).toBe('passer'); });
      } else expect([...used].filter(Boolean).sort()).toEqual(['run_block', 'tackle']);
    }
  });
  it('a man already on someone stays on him when another is only a hair nearer', () => {
    const s = snapped('insideZone', 2, 14), m = matchesAt(s, zone), other = Object.keys(m.by).find((id) => m.by[id]!.matchup === 'tackle' && id.startsWith('d') && id !== m.by['o5']!.vs)!;
    const near = s.disks.find((d) => d.id === m.by['o5']!.vs)!;
    const twin: PlayState = { ...s, disks: s.disks.map((d) => (d.id === other ? { ...d, pos: { x: near.pos.x + 0.05, y: near.pos.y }, vel: near.vel, role: near.role, ratings: near.ratings, block: near.block } : d)) };
    for (const id of [near.id, other]) expect(matchesAt(twin, zone, { ...m, by: { ...m.by, o5: { ...m.by['o5']!, vs: id } } }).by['o5']!.vs).toBe(id);
  });
});

describe('who can be thrown to, and what each man is asked', () => {
  it('the core look has five eligible men; a man covered up on the line is not one of them', () => {
    const s = ready('stick', 1), who = eligibleOf(s);
    expect(Object.values(who).filter((e) => e.engine && e.rule === 'eligible')).toHaveLength(5);
    expect(who['o8']).toMatchObject({ engine: false, rule: 'ineligible', why: 'lineman' });
    const line = s.disks.find((d) => d.role === 'OL')!.home.y, at = (id: string, x: number) => (d: (typeof s.disks)[number]) => (d.id === id ? { ...d, home: { x: s.spotX + x, y: line } } : d);
    const stacked = { ...s, disks: s.disks.map(at('o4', -8)).map(at('o5', -12)) };
    expect(eligibleOf(stacked)['o4']).toMatchObject({ engine: true, rule: 'ineligible', why: 'covered_up' });
    expect(eligibleOf(stacked)['o5']).toMatchObject({ rule: 'eligible', why: 'end_of_line' });
  });
  it('everyone has a goal on a pass and on a run, and a route says where and by when', () => {
    for (const play of PLAYS) { const s = snapped(play, 1, 0), a = assignmentsOf(s, zone); for (const d of s.disks) { expect(a[d.id]!.kind).not.toBe('none'); expect(a[d.id]!.words.length).toBeGreaterThan(5); } }
    const a = assignmentsOf(snapped('stick', 1, 0), zone);
    expect(a['o3']).toMatchObject({ kind: 'route', routeId: 'hitch' });
    expect(a['o3']!.spot!.y).toBeGreaterThan(50);
    expect(a['o3']!.byMs).toBeGreaterThan(500);
    expect(assignmentsOf(snapped('insideZone', 1, 0), zone)['o5']!.kind).toBe('carry');
  });
});

describe('EPA if thrown to now', () => {
  it('pays a made line, a score and a turnover what they are worth', () => {
    // A gain just short may be worth as much as the line (the drills' rule), never more.
    expect(gainEpa(sit, 10)).toBeGreaterThanOrEqual(gainEpa(sit, 9));
    expect(gainEpa(sit, 10)).toBeGreaterThan(gainEpa(sit, 5));
    expect(gainEpa(sit, 40)).toBeGreaterThan(gainEpa(sit, 25));
    expect(gainEpa(sit, 60)).toBeGreaterThan(gainEpa(sit, 55));
    expect(lostEpa(sit, 0)).toBeLessThan(gainEpa(sit, 0));
    expect(lostEpa(sit, 70)).toBeCloseTo(lostEpa(sit, 40), 5);
  });
  it('the estimate leaves the passer\'s risk and openness tastes out', () => {
    const s = snapped('stick', 2, 20), bold = resolveConfig(DEFAULT_GAME_CONFIG, ...layers, { qb: { riskAversion: 0, opennessValue: 3 } });
    expect(canThrow(s)).toBe(true);
    const a = targetsAt(s, zone, sit);
    expect(a).toHaveLength(5);
    expect(targetsAt(s, bold, sit).map((t) => t.estimate)).toEqual(a.map((t) => t.estimate));
    for (const t of a) expect(t.pCatch + t.pMiss + t.pPick).toBeCloseTo(1, 6);
  });
  it('the measured one plays each throw out, the same every time, and leaves the play as it was', () => {
    const s = snapped('mesh', 2, 25), before = JSON.stringify(s), a = measureTargets(s, zone, sit, { throws: 4 });
    expect(JSON.stringify(s)).toBe(before);
    expect(measureTargets(s, zone, sit, { throws: 4 })).toEqual(a);
    expect(Object.keys(a)).toHaveLength(5);
    for (const m of Object.values(a)) { expect(m.n).toBe(4); expect(m.caught + m.picked).toBeLessThanOrEqual(4); }
  });
  it('nobody can be thrown to once the ball is gone', () => {
    const s = snapped('insideZone', 2, 14);
    expect(targetsAt(s, zone, sit)).toEqual([]);
    expect(measureTargets(s, zone, sit)).toEqual({});
  });
});

describe('a snap written down', () => {
  it('is the same play as one nobody recorded, and survives being saved', () => {
    for (const play of ['stick', 'insideZone']) {
      let s = step(ready(play, 2), [{ type: 'snap' }], zone);
      while (s.phase !== 'resolved') s = step(s, [], zone);
      const { state, record } = recordSnap(ready(play, 2), zone, sit, { seed: 2, dials: { o5: { reps: 1000, strength: 0.5 } } });
      expect(state).toEqual(s);
      const back = JSON.parse(JSON.stringify(record)) as SnapRecord;
      expect(back.men).toHaveLength(22);
      expect(back.men.find((x) => x.id === 'o5')!.assignment).toMatchObject({ reps: 1000, strength: 0.5 });
      expect(back.snap.personnel).toEqual({ offense: '11', defense: '4-2-5' });
      for (const t of back.ticks) for (const row of t.men) { expect(row).toHaveLength(MAN_COLUMNS.length); expect(row[5]).toBeLessThan(MATCHUP_IDS.length); }
      expect(back.end!.result.yards).toBe(s.result!.yards);
      expect(Number.isFinite(back.end!.epa)).toBe(true);
    }
  });
});

describe('the film of a snap', () => {
  it('opens where the passer could last throw, and plays the throws out a few at a time to the same answer', () => {
    const film = new SnapFilm(zone, sit, { throws: 3 });
    let s = step(ready('stick', 2), [{ type: 'snap' }], zone);
    while (s.phase !== 'resolved') { film.see(s); film.see(s); s = step(s, [], zone); }
    film.see(s);
    const at = film.opening, m = film.measuring(at);
    expect(new Set(film.states).size).toBe(film.states.length);
    expect(canThrow(film.states[at]!)).toBe(true);
    expect(canThrow(film.states[at + 1]!)).toBe(false);
    expect(film.targets(at).every((t) => t.measured === undefined)).toBe(true);
    expect(m.total).toBe(15);
    m.next();
    expect(m.left).toBe(14);
    while (m.next());
    expect(Object.fromEntries(film.targets(at).map((t) => [t.id, t.measured]))).toEqual(measureTargets(film.states[at]!, zone, sit, { throws: 3 }));
    expect(film.matches(film.states.length - 1).stage).toBe('over');
  });
});

describe('on the core plays', () => {
  it('every man is matched in every part, and is asked what the play asks him', () => {
    for (const play of CORE_PLAYS) for (const part of partsOf(play)) for (const d of ['zone', 'man'] as const) {
      const config = resolveConfig(DEFAULT_GAME_CONFIG, ...layers, coreLayer(play.id, d, part)), up = lineUpCore(config, { ...sit, seed: 3 }, play.id), jobs = coreJobs(up, config);
      const { record } = recordSnap(up, config, sit, { seed: 3, jobs }), vs = MAN_COLUMNS.indexOf('vs');
      for (const m of record.men) expect(m.assignment.words).toBe(jobs[m.id]!.words);
      // Lined up and blocking or covering: everyone but the passer has a man.
      record.men.forEach((m, i) => { if (m.role !== 'QB') expect(record.ticks[4]!.men[i]![vs]).toBeGreaterThanOrEqual(0); });
      expect(record.end).not.toBeNull();
      if (play.type === 'pass') expect(record.ticks[4]!.targets).toHaveLength(5);
    }
  });
});
