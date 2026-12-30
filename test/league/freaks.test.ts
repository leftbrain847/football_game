import { describe, expect, it } from 'vitest';
import { DEFAULT_FREAK_CLASS_CONFIG, DEFAULT_OUTLIER_CONFIG, generateFranchise, rareBodyOf, rollOutlier, type FreakClassConfig } from '../../src/franchise';
import { newWorld } from '../../src/league';
import { addScoutingClass } from '../../src/league/offseason';
import { withSandbox } from '../../src/league/sandbox';
import { configOfSnapshot, snapshotOf } from '../../src/league/store/season_log';
import { SMALL, smallFranchise } from './fixtures';

const ON: FreakClassConfig = { ...DEFAULT_FREAK_CLASS_CONFIG, enabled: true };
/** Every eligible man is one: the same path, enough of them to look at. */
const ALL: FreakClassConfig = { enabled: true, outliers: { ...DEFAULT_OUTLIER_CONFIG, archetypes: Object.fromEntries(Object.entries(DEFAULT_OUTLIER_CONFIG.archetypes).map(([k, a]) => [k, { ...a, chance: 1 }])) } };
const f = smallFranchise();

describe('rare bodies in a draft class', () => {
  it('off, a class is as it was', () => {
    expect(DEFAULT_FREAK_CLASS_CONFIG.enabled).toBe(false);
    expect(addScoutingClass(f, 2031, undefined, { ...ON, enabled: false })).toEqual(addScoutingClass(f, 2031));
  });

  it('on, only the men whose own seed says so change, and their testing is measured from the new body', () => {
    const plain = addScoutingClass(f, 2031), all = addScoutingClass(f, 2031, undefined, ALL);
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
    const plain = addScoutingClass(shaped, 2031), all = addScoutingClass(shaped, 2031, undefined, ALL);
    const wr = plain.ids.filter((id) => plain.state.players[id]!.position === 'WR'), rb = plain.ids.filter((id) => plain.state.players[id]!.position === 'RB');
    for (const id of wr) expect(all.state.players[id]).toEqual(plain.state.players[id]);
    for (const id of rb) expect(rareBodyOf(all.state.players[id]!)).toBe('scatBack');
  });

  it('a season snapshot says so when it was on', () => {
    const w = newWorld(f), cfg = { ...SMALL, freaks: ON };
    expect(configOfSnapshot(snapshotOf(w, cfg)).freaks).toEqual(ON);
    expect('freaks' in snapshotOf(w, SMALL).config).toBe(false);
  });
});

describe('a rare body, read off the man', () => {
  it('names every generated one and hardly any ordinary man', () => {
    let named = 0, rolled = 0, stray = 0;
    for (const seed of [11, 12, 13]) {
      const g = generateFranchise(seed);
      for (const p of Object.values(g.players)) {
        const roll = rollOutlier(seed, p), is = rareBodyOf(p);
        if (roll) { rolled++; if (is === roll) named++; } else if (is) stray++;
      }
    }
    expect(rolled).toBeGreaterThan(20);
    expect(named).toBe(rolled);
    expect(stray).toBeLessThan(rolled);
  });
});
