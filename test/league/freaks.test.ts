import { describe, expect, it } from 'vitest';
import { DEFAULT_FREAK_CLASS_CONFIG, DEFAULT_OUTLIER_CONFIG, generateFranchise, rareBodyOf, rollOutlier, type FreakClassConfig } from '../../src/franchise';
import { afterSeason, newSeason, newWorld } from '../../src/league';
import { addScoutingClass } from '../../src/league/offseason';
import { withSandbox } from '../../src/league/sandbox';
import { configOfSnapshot, snapshotOf } from '../../src/league/store/season_log';
import { SMALL, smallFranchise } from './fixtures';

const ON: FreakClassConfig = { ...DEFAULT_FREAK_CLASS_CONFIG, enabled: true }, OFF: FreakClassConfig = { ...ON, enabled: false };
/** Every eligible man is one: the same path, enough of them to look at. */
const ALL: FreakClassConfig = { enabled: true, outliers: { ...DEFAULT_OUTLIER_CONFIG, archetypes: Object.fromEntries(Object.entries(DEFAULT_OUTLIER_CONFIG.archetypes).map(([k, a]) => [k, { ...a, chance: 1 }])) } };
const f = smallFranchise();

describe('rare bodies in a draft class', () => {
  it('on as shipped: a class drawn with nothing said is drawn with it', () => {
    expect(DEFAULT_FREAK_CLASS_CONFIG.enabled).toBe(true);
    expect(addScoutingClass(f, 2031)).toEqual(addScoutingClass(f, 2031, undefined, ON));
  });

  it('on, only the men whose own seed says so change, and their testing is measured from the new body', () => {
    const plain = addScoutingClass(f, 2031, undefined, OFF), all = addScoutingClass(f, 2031, undefined, ALL);
    expect(all.ids).toEqual(plain.ids);
    let changed = 0;
    for (const id of plain.ids) {
      const p = plain.state.players[id]!, q = all.state.players[id]!;
      expect(all.testing[id]!.weightLb).toBe(q.weightLb);
      expect(all.testing[id]!.heightIn).toBe(q.heightIn);
      if (rollOutlier(f.seed, p, ALL.outliers) === null) { expect(q).toEqual(p); expect(all.testing[id]).toEqual(plain.testing[id]); continue; }
      changed++;
      expect(rareBodyOf(q)).not.toBeNull();
      expect({ ...q, heightIn: 0, weightLb: 0, ratings: p.ratings, potential: 0 }).toEqual({ ...p, heightIn: 0, weightLb: 0, potential: 0 });
    }
    expect(changed).toBeGreaterThan(20);
  });

  it('a full league gets about one or two a class, at the chance a new league has', () => {
    let league = generateFranchise(3), rare = 0, eligible = 0;
    for (let y = 2031; y < 2051; y++) {
      const c = addScoutingClass(league, y, undefined, ON);
      for (const id of c.ids) {
        const p = c.state.players[id]!;
        eligible += Object.values(DEFAULT_OUTLIER_CONFIG.archetypes).filter((a) => a.positions.includes(p.position)).length;
        if (rollOutlier(league.seed, p)) rare++;
      }
      league = { ...league, nextPlayerNo: c.state.nextPlayerNo };
    }
    const expected = eligible * 0.01;
    expect(expected).toBeGreaterThan(20);
    // Four standard errors of a rare count either way.
    expect(Math.abs(rare - expected)).toBeLessThan(4 * Math.sqrt(expected));
  });

  it('a position the commissioner has shaped keeps his shape', () => {
    const shape = { WR: { weightLb: { median: 320, p25: 300, p75: 340, min: 250, max: 400 } } }, shaped = withSandbox(f, { players: shape });
    const plain = addScoutingClass(shaped, 2031, undefined, OFF), all = addScoutingClass(shaped, 2031, undefined, ALL);
    const wr = plain.ids.filter((id) => plain.state.players[id]!.position === 'WR'), rb = plain.ids.filter((id) => plain.state.players[id]!.position === 'RB');
    for (const id of wr) expect(all.state.players[id]).toEqual(plain.state.players[id]);
    for (const id of rb) expect(rareBodyOf(all.state.players[id]!)).toBe('scatBack');
  });

  it('the offseason drafts from the class the setting says, with nobody else changed', () => {
    const w = newWorld(f), cfg = { ...SMALL, freaks: ALL }, drafted = (c: typeof SMALL) => {
      const s = newSeason(w.franchise, c);
      s.champion = f.league.teams[0]!.id;
      const next = afterSeason(w, s, c, c).franchise;
      return Object.values(next.players).filter((p) => Number(p.id.slice(1)) >= f.nextPlayerNo);
    };
    const on = drafted(cfg), off = drafted({ ...SMALL, freaks: OFF });
    const share = (ps: typeof on): number => ps.filter((p) => rareBodyOf(p)).length / ps.length;
    expect(share(on)).toBeGreaterThan(0.4);
    expect(share(off)).toBeLessThan(0.05);
  });

  it('a season snapshot says so when it was on', () => {
    const w = newWorld(f), cfg = { ...SMALL, freaks: ON };
    expect(configOfSnapshot(snapshotOf(w, cfg)).freaks).toEqual(ON);
    expect(configOfSnapshot(snapshotOf(w, SMALL)).freaks).toEqual(ON);
    expect(configOfSnapshot(snapshotOf(w, { ...SMALL, freaks: OFF })).freaks).toEqual(OFF);
    // One that says nothing was taken before the switch-on: off.
    const { freaks: _f, ...config } = snapshotOf(w, SMALL).config;
    expect(configOfSnapshot({ ...snapshotOf(w, SMALL), config }).freaks).toEqual(OFF);
  });
});

describe('a rare body, read off the man', () => {
  it('names every generated one, and an ordinary man only when he is one too', () => {
    let named = 0, rolled = 0, stray = 0, total = 0;
    for (const seed of [11, 12, 13]) {
      const g = generateFranchise(seed);
      for (const p of Object.values(g.players)) {
        total++;
        const roll = rollOutlier(seed, p), is = rareBodyOf(p);
        if (roll) { rolled++; if (is === roll) named++; } else if (is) stray++;
      }
    }
    expect(rolled).toBeGreaterThan(20);
    expect(named).toBe(rolled);
    // About one ordinary man in 250 has grown into such a body by himself.
    expect(stray).toBeLessThan(total / 100);
  });

  it('weighs an end from 255 lb up, a small back from 188 down, and reads a moved man where he learned', () => {
    const p = Object.values(f.players).find((x) => x.position === 'DE')!, fast = { ...p, ratings: { ...p.ratings, speed: 88, acceleration: 87 } };
    expect([235, 254, 255, 268, 285].map((weightLb) => rareBodyOf({ ...fast, weightLb }))).toEqual([null, null, 'freakEdge', 'freakEdge', 'freakEdge']);
    expect(rareBodyOf({ ...fast, weightLb: 268, position: 'LB', trainedAt: 'DE' })).toBe('freakEdge');
    const back = { ...p, position: 'RB' as const, heightIn: 66, ratings: { ...p.ratings, agility: 95, acceleration: 95, elusiveness: 95, ballSecurity: 86 } };
    expect([170, 188, 189].map((weightLb) => rareBodyOf({ ...back, weightLb }))).toEqual(['scatBack', 'scatBack', null]);
  });
});
