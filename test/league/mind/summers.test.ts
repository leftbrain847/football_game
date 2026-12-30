/** The coming summer played out many times (src/league/mind/summers.ts): its own luck, nothing given away, and ranges that hold as often as they say. */
import { describe, expect, it } from 'vitest';
import { franchiseOf, newSeason, newWorld, offseason } from '../../../src/league';
import { DEFAULT_STAY_CONFIG, answersOf } from '../../../src/league/mind/stay';
import { stayPreview } from '../../../src/league/mind/stay_before';
import { DEFAULT_SUMMERS_CONFIG as S, middle } from '../../../src/league/mind/summers';
import { hashUnit } from '../../../src/franchise/trade/noise';
import { SMALL, smallFranchise } from '../fixtures';

const ON = { ...SMALL, stay: { ...DEFAULT_STAY_CONFIG, enabled: true } }, none = () => ({});

describe('the middle of what happened', () => {
  it('holds the next one as often as it says', () => {
    let held = 0;
    const N = 4000;
    for (let t = 0; t < N; t++) {
      const r = middle(Array.from({ length: S.draws }, (_, i) => hashUnit(1, t, i)), S.covers), next = hashUnit(2, t);
      if (next >= r.lo && next <= r.hi) held++;
    }
    expect(Math.abs(held / N - S.covers)).toBeLessThan(0.025);
  });
  it('is one number when there is only one', () => expect(middle([5], S.covers)).toEqual({ lo: 5, hi: 5 }));
});

describe('against the summer that comes', () => {
  // Several leagues, their season just over: what the page says, then what each man asked.
  const rows = [21, 22, 23, 24].flatMap((seed) => {
    const w = newWorld(smallFranchise(seed)), base = newSeason(w.franchise, ON), season = { ...base, week: base.schedule.weeks, champion: w.franchise.league.teams[0]!.id };
    w.franchise.league.teams.forEach((t, i) => { season.records[t.id] = { ...season.records[t.id]!, w: i % 6, l: 6 - (i % 6) }; });
    const after = offseason(w, season, ON).world;
    return w.franchise.league.teams.flatMap((t) => { const said = new Map(answersOf(after.franchise, t.id).map((a) => [a.player, a])); return stayPreview(franchiseOf(w, t.id), t.id, season, none, ON).map((p) => ({ p, a: said.get(p.player) })); });
  });

  it('the price shown holds for about four men in five', () => {
    const asked = rows.filter((r) => r.a && r.p.summers.asked), held = asked.filter((r) => r.a!.asked >= r.p.summers.asked!.lo && r.a!.asked <= r.p.summers.asked!.hi);
    expect(asked.length).toBeGreaterThan(80);
    expect(held.length / asked.length).toBeGreaterThan(0.7);
    expect(held.length / asked.length).toBeLessThan(0.92);
  });
  it('men said to stay do, about as often as said', () => {
    const could = rows.filter((r) => r.p.staff !== 'practice' && r.p.staff !== 'tooOld'), said = could.reduce((x, r) => x + r.p.summers.signed, 0), did = could.filter((r) => r.a?.outcome === 'signed').length;
    expect(Math.abs(said - did) / could.length).toBeLessThan(0.06);
  });
  it('no price before a game is played: there is no film to go by', () => {
    const w = newWorld(smallFranchise(21)), t = w.franchise.league.teams[0]!.id, ps = stayPreview(franchiseOf(w, t), t, newSeason(w.franchise, ON), none, ON);
    expect(ps.some((p) => p.summers.signed > 0.5)).toBe(true);
    expect(ps.every((p) => p.summers.asked === null)).toBe(true);
  });
  it('the shares add up, and a man too old or on the practice squad is never kept', () => {
    for (const { p } of rows) {
      expect(p.summers.signed + p.summers.left + p.summers.noRoom + p.summers.gone + p.summers.retired).toBeCloseTo(1, 9);
      if (p.staff === 'practice' || p.staff === 'tooOld') expect(p.summers.gone + p.summers.retired).toBeCloseTo(1, 9);
    }
  });
});

it('gives nothing away: hidden scores swapped for every man in the league, the page reads the same', () => {
  const w = newWorld(smallFranchise(31)), t = w.franchise.league.teams[0]!.id, f = franchiseOf(w, t), season = newSeason(w.franchise, ON);
  const other = { ...f, players: Object.fromEntries(Object.entries(f.players).map(([id, p]) => [id, { ...p, personality: Object.fromEntries(Object.entries(p.personality).map(([k, v]) => [k, 100 - v])) as typeof p.personality }])) };
  expect(stayPreview(other, t, season, none, ON)).toEqual(stayPreview(f, t, season, none, ON));
});
