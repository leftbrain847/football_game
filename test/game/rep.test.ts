import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, RATING_KEYS, runPlay, type PlayerInput } from '../../engine/src';
import { baseBook } from '../../src/league/adapt/program';
import { leagueBase } from '../../src/league/playview';
import { callOfKey, repCalls, type CallsFaced } from '../../src/league';
import { CHART_SLOTS, POSITION_SPECS, emptyLineup, type TeamLineup } from '../../src/franchise';
import {
  addRep,
  averageLineup,
  averagePlayer,
  lineupOfTestTeam,
  parseTestSetup,
  repLine,
  repMark,
  repSeed,
  repSlots,
  repSnap,
  repSummary,
  repWon,
  repPlayId,
  testTeamOf,
  TEST_SLOTS,
  TUTORIAL_SLOTS,
  REP_CONFIG,
  type RepSpec,
} from '../../src/game';

const book = baseBook();
const pass = book.find((p) => p.kind === 'pass')!;
const run = book.find((p) => p.kind === 'run')!;
const base = leagueBase();
const cover3 = { packageId: 'base43', coverage: 'cover3' as const, blitzers: 0 };

/** Play rep n headless: called and snapped, the AI on both sides (as a defense rep plays with nobody steering). */
function play(spec: RepSpec, n: number) {
  const np = repSnap(base, { ...spec, side: 'defense' }, n);
  const inputs: { tick: number; input: PlayerInput }[] = [{ tick: 0, input: { type: 'callPlay', playId: repPlayId(spec.play) } }, { tick: 1, input: { type: 'snap' } }];
  const r = runPlay({ config: np.config, setup: np.setup, inputs, log: false });
  return { np, state: r.state };
}

describe('average players', () => {
  it('rate the engine\'s neutral 50 on every key and carry the position\'s mean body', () => {
    for (const slot of ['QB', 'LT', 'X', 'RB', 'LE', 'MLB', 'CB1', 'FS'] as const) {
      const p = averagePlayer(slot);
      const spec = POSITION_SPECS[CHART_SLOTS[slot].position];
      for (const k of RATING_KEYS) expect(p.ratings[k]).toBe(50);
      expect(p.body).toEqual({ heightIn: Math.round(spec.heightIn.mean), weightLb: Math.round(spec.weightLb.mean) });
      expect(p.position).toBe(CHART_SLOTS[slot].position);
    }
  });

  it('fill every offensive and defensive chart slot, nobody sharing a number on a slot', () => {
    const l = averageLineup();
    for (const [slot, spec] of Object.entries(CHART_SLOTS)) {
      if (spec.side === 'special') continue;
      expect(l.slots[slot as keyof typeof CHART_SLOTS].length).toBe(REP_CONFIG.depth);
    }
    const ids = l.pool.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('repSnap', () => {
  it('puts an average man on all 22 spots: neutral ratings, mean bodies', () => {
    for (const p of [pass, run]) {
      const np = repSnap(base, { play: p, side: 'offense', call: cover3 }, 1);
      expect(Object.keys(np.onField).length).toBe(22);
      for (const [spot, who] of Object.entries(np.onField)) {
        for (const k of RATING_KEYS) expect(np.setup.ratings?.[spot]?.[k]).toBe(50);
        const spec = POSITION_SPECS[who.position];
        expect(np.setup.bodies?.[spot]).toEqual({ heightIn: Math.round(spec.heightIn.mean), weightLb: Math.round(spec.weightLb.mean) });
      }
    }
  });

  it('snaps from the same spot every rep, a different seed each rep, the same rep the same snap', () => {
    const a = repSnap(base, { play: pass, side: 'offense', call: cover3 }, 3);
    const b = repSnap(base, { play: pass, side: 'offense', call: cover3 }, 3);
    const c = repSnap(base, { play: pass, side: 'offense', call: cover3 }, 4);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.setup.seed).toBe(repSeed(3));
    expect(c.setup.seed).not.toBe(a.setup.seed);
    for (const x of [a, c]) expect({ down: x.setup.down, distance: x.setup.distance, yardsToGoal: x.setup.yardsToGoal }).toEqual(REP_CONFIG.situation);
  });

  it('on offense you are team 0 and run it (the passer and carrier are yours); on defense the AI runs it as team 1', () => {
    const o = repSnap(base, { play: pass, side: 'offense', call: cover3 }, 1);
    const d = repSnap(base, { play: pass, side: 'defense', call: cover3 }, 1);
    expect(o.offense).toBe(0);
    expect(o.config.qb.policy).toBe('player');
    expect(d.offense).toBe(1);
    expect(d.config.qb.policy).not.toBe('player');
    expect(o.call).toEqual(cover3);
  });

  it('with no call, faces the coordinator\'s call (the play page\'s film without a record)', () => {
    const np = repSnap(base, { play: run, side: 'offense' }, 2);
    expect(np.call?.coverage).toBeTruthy();
  });

  it('runs an engine play by id', () => {
    const id = DEFAULT_GAME_CONFIG.plays.entries[0]!.id;
    const np = repSnap(base, { play: id, side: 'defense', call: cover3 }, 1);
    expect(Object.keys(np.onField).length).toBe(22);
  });

  it('brings in a whole team by depth chart, and a spot set by hand still wins', () => {
    const avg = averageLineup('src');
    // A team whose every man is 70 everywhere and 6′6″ 260.
    const big: TeamLineup = { ...avg, slots: Object.fromEntries(Object.entries(avg.slots).map(([k, ps]) => [k, ps.map((p) => ({ ...p, firstName: 'Big', ratings: Object.fromEntries(RATING_KEYS.map((r) => [r, 70])) as unknown as typeof p.ratings, body: { heightIn: 78, weightLb: 260 } }))])) as TeamLineup['slots'] };
    const team = testTeamOf(big, { name: 'Bigs', abbr: 'BIG' }, 'Test');
    const stored = parseTestSetup(JSON.parse(JSON.stringify({ slots: { D1: { name: 'Solo Man', position: 'LB', heightIn: 70, weightLb: 200, ratings: { speed: 99 } } }, teams: { defense: team } })));
    expect(stored.teams?.defense?.abbr).toBe('BIG');
    const np = repSnap(base, { play: pass, side: 'offense', call: cover3, teams: { defense: lineupOfTestTeam(stored.teams!.defense!) }, test: stored }, 1);
    const defense = Object.entries(np.onField).filter(([id]) => id.startsWith('d'));
    const solo = defense.filter(([, p]) => p.firstName === 'Solo');
    expect(solo.length).toBe(1);
    expect(np.setup.ratings?.[solo[0]![0]]?.speed).toBe(99);
    for (const [spot, p] of defense) if (p.firstName !== 'Solo') { expect(p.firstName).toBe('Big'); expect(np.setup.bodies?.[spot]).toEqual({ heightIn: 78, weightLb: 260 }); }
    // The offense is still average.
    for (const [, p] of Object.entries(np.onField).filter(([id]) => id.startsWith('o'))) expect(p.firstName).toBe(REP_CONFIG.words.average);
  });

  it('an empty team lineup still fills nobody, and the average side is untouched', () => {
    const np = repSnap(base, { play: run, side: 'defense', call: cover3, teams: { offense: emptyLineup('x') } }, 1);
    expect(Object.keys(np.onField).every((id) => id.startsWith('d'))).toBe(true);
  });
});

describe('repSlots', () => {
  it('names all 22 spots of the play by their chart slot', () => {
    const np = repSnap(base, { play: pass, side: 'offense', call: cover3 }, 1);
    const s = repSlots(np, pass.id);
    expect(s.length).toBe(22);
    expect(s[0]!.slot).toBe('QB');
    expect(s.find((x) => x.label.includes('Left tackle'))).toBeTruthy();
    expect(new Set(s.map((x) => x.slot)).size).toBe(22);
    expect(TEST_SLOTS.length).toBe(22);
    expect(TUTORIAL_SLOTS.length).toBe(8);
  });
});

describe('a rep\'s result and the tally', () => {
  it('reads each rep through the series rules, deterministically', () => {
    const lines = [1, 2, 3, 4].map((n) => {
      const { np, state } = play({ play: pass, side: 'defense', call: cover3 }, n);
      return repLine(np, state, n, 'defense');
    });
    const again = [1, 2, 3, 4].map((n) => { const { np, state } = play({ play: pass, side: 'defense', call: cover3 }, n); return repLine(np, state, n, 'defense'); });
    expect(again).toEqual(lines);
    for (const l of lines) {
      expect(l.headline.length).toBeGreaterThan(0);
      expect(repMark(l).length).toBeGreaterThan(0);
      expect(repWon(l)).toBe(!l.success);
    }
    const t = lines.reduce(addRep, { reps: [] });
    const sum = repSummary(t);
    expect(sum.reps).toBe(4);
    expect(sum.successRate).toBe(lines.filter((l) => l.success).length / 4);
  });

  it('counts a first down or 40% of the distance as the offense\'s success', () => {
    const t = { reps: [
      { n: 1, side: 'offense' as const, outcome: 'firstDown' as const, yards: 12, headline: '', detail: '', success: true },
      { n: 2, side: 'offense' as const, outcome: 'continue' as const, yards: 2, headline: '', detail: '', success: false },
    ] };
    expect(repSummary(t)).toMatchObject({ reps: 2, avgYards: 7, successRate: 0.5 });
    expect(repMark(t.reps[0]!)).toBe('+12');
    expect(repMark({ ...t.reps[1]!, yards: -3 })).toBe('−3');
  });
});

describe('repCalls', () => {
  it('offers the calls the play faced most, as engine calls', () => {
    const f: CallsFaced = { snaps: 10, seasons: [1], calls: [
      { call: 'base43|cover3|0', snaps: 6, share: 0.6 }, { call: 'nickel|man|1', snaps: 3, share: 0.3 }, { call: 'base43|zone|0', snaps: 1, share: 0.1 }, { call: 'dime|quarters|0', snaps: 0, share: 0 },
    ] };
    const c = repCalls(f);
    expect(c.map((x) => x.key)).toEqual(['base43|cover3|0', 'nickel|man|1', 'base43|zone|0']);
    expect(c[1]!.call).toEqual(callOfKey('nickel|man|1'));
    expect(repCalls(null)).toEqual([]);
  });
});

describe('average numbers', () => {
  it('no two average men on a side share a number', () => {
    for (const p of [pass, run]) {
      const np = repSnap(base, { play: p, side: 'offense', call: cover3 }, 1);
      for (const side of ['o', 'd']) {
        const nums = Object.entries(np.onField).filter(([id]) => id.startsWith(side)).map(([, x]) => x.jersey);
        expect(new Set(nums).size).toBe(nums.length);
      }
    }
  });
});
