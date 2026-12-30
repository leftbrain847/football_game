/** Reshaping remembers each man's own body (src/league/sandbox/memory.ts): twice is once, the standard is home, and only draft classes change unasked. */
import { describe, expect, it } from 'vitest';
import { draftOf, startFranchise, type FranchiseState, type Player } from '../../src/franchise';
import { validateFranchise } from '../../src/franchise/state';
import { startChallenge, monthlyChallenge } from '../../src/league/challenge';
import { applySetup } from '../../src/league/lab/setup';
import { addScoutingClass, developAll, removePlayers } from '../../src/league/offseason';
import { franchiseOf, worldOf } from '../../src/league/saved';
import { SANDBOX_PRESETS, applySandbox, limitsOf, menInShape, reshapeBook, reshapeEffect, reshapePlayer, reshapePlayers, shapeArrivals, standardDist, withSandbox, type PlayerShape, type SandboxSettings } from '../../src/league/sandbox';
import { smallFranchise } from './fixtures';

const giants = SANDBOX_PRESETS.find((p) => p.id === 'giants')!.settings, shape = giants.players!;
const fast: PlayerShape = { WR: { athletic: { median: 170, p25: 160, p75: 185, min: 120, max: 210 } } };
const f = smallFranchise(31);
const apply = (s: FranchiseState, x: SandboxSettings, reshapeNow = false): FranchiseState => franchiseOf(applySandbox(worldOf(s), x, { reshapeNow }), s.userTeamId);
const at = (s: FranchiseState, pos: string): Player[] => Object.values(s.players).filter((p) => p.position === pos);
const mean = (ps: Player[]): number => ps.reduce((a, p) => a + p.weightLb, 0) / ps.length;
const body = (p: Player) => ({ h: p.heightIn, w: p.weightLb, r: p.ratings, p: p.potential });
const bodies = (s: FranchiseState) => Object.fromEntries(Object.values(s.players).map((p) => [p.id, body(p)]));

describe('everyone reshaped', () => {
  it('only when asked; twice moves nobody twice; the standard brings back every body and rating exactly', () => {
    expect(bodies(apply(f, giants))).toEqual(bodies(f));
    const once = apply(f, giants, true), twice = apply(once, giants, true), home = apply(twice, {}, true);
    expect(mean(at(once, 'RB'))).toBeGreaterThan(mean(at(f, 'RB')) + 70);
    expect(bodies(twice)).toEqual(bodies(once));
    expect(bodies(home)).toEqual(bodies(f));
    expect(home.extra?.['reshaped']).toBeUndefined();
  });
  it('from one shape to another goes from his own body, as if the first had never been', () => {
    for (const other of [fast, { RB: { weightLb: { ...shape.RB!.weightLb!, median: 260, p25: 240 } } }]) {
      expect(bodies(apply(apply(f, giants, true), { players: other }, true))).toEqual(bodies(apply(f, { players: other }, true)));
    }
  });
  it('unticked, a new shape or the standard leaves everyone in the shape he has, and the box still knows the way back', () => {
    const once = apply(f, giants, true), changed = apply(once, { players: fast }), unset = apply(once, {});
    expect(bodies(changed)).toEqual(bodies(once));
    expect(bodies(unset)).toEqual(bodies(once));
    expect(bodies(apply(unset, {}, true))).toEqual(bodies(f));
  });
  it('the years since are kept: a man brought back is who he would have been, and nothing squeezes him while the shapes are off', () => {
    for (const players of [shape, fast]) {
      let s = apply(apply(f, { players }, true), {});
      for (let i = 1; i <= 3; i++) s = developAll({ ...s, clock: { ...s.clock, year: s.clock.year + 1 } });
      const home = apply(s, {}, true), pos = Object.keys(players);
      for (const p of Object.values(s.players)) {
        const was = f.players[p.id]!, now = home.players[p.id]!;
        if (!pos.includes(p.position)) { expect(body(now)).toEqual(body(p)); continue; }
        expect(Math.abs(now.weightLb - was.weightLb)).toBeLessThanOrEqual(20);
        expect(Math.abs(now.ratings.speed - was.ratings.speed)).toBeLessThanOrEqual(30);
        expect(now.weightLb).toBeGreaterThanOrEqual(150);
      }
    }
  });
  it('the preview counts the men who would change, from where they are to where they would be', () => {
    const rows = reshapeEffect(f, shape), once = reshapePlayers(f, shape);
    expect(rows.map((r) => r.position)).toEqual(Object.keys(shape));
    expect(rows[0]!.moves.find((m) => m.measure === 'weightLb')!.after).toBeGreaterThan(300);
    expect(reshapeEffect(once, shape)).toEqual([]);
    expect(reshapeEffect(once, {}).map((r) => r.position)).toEqual(Object.keys(shape));
  });
});

describe('draft classes', () => {
  it('take the shape and are remembered: the same shape for everyone leaves them be, the standard gives the class it would have been', () => {
    const bent = addScoutingClass(apply(f, giants), f.clock.year), plain = addScoutingClass(f, f.clock.year);
    expect(mean(at(bent.state, 'RB').filter((p) => bent.ids.includes(p.id)))).toBeGreaterThan(260);
    const all = apply(bent.state, giants, true), home = apply(bent.state, {}, true);
    for (const id of bent.ids) {
      expect(body(all.players[id]!)).toEqual(body(bent.state.players[id]!));
      expect(body(home.players[id]!)).toEqual(body(plain.state.players[id]!));
    }
    expect(menInShape(bent.state, shape).RB).toBe(bent.ids.filter((id) => bent.state.players[id]!.position === 'RB').length);
    expect(shapeArrivals(bent.state, shape).positions.find((p) => p.position === 'RB')!.here).toBeGreaterThan(0);
  });
  it('men who leave the league are forgotten', () => {
    const once = apply(f, giants, true), gone = new Set(Object.keys(reshapeBook(once).men).slice(0, 50));
    expect(Object.keys(reshapeBook(removePlayers(once, gone)).men).some((id) => gone.has(id))).toBe(false);
  });
});

describe('a new franchise', () => {
  it('unticked: its first class takes the shapes, nobody on a roster does; ticked: everyone, and applying it again is the same', () => {
    const s0 = startFranchise(5, 'pre_draft'), pool = new Set(draftOf(s0)!.pool), s = applySetup(s0, giants), all = applySetup(s0, giants, {}, { reshapeNow: true });
    for (const p of Object.values(s0.players)) if (!pool.has(p.id)) expect(s.players[p.id]).toEqual(p);
    const rookies = (x: FranchiseState): Player[] => at(x, 'RB').filter((p) => pool.has(p.id)), rest = (x: FranchiseState): Player[] => at(x, 'RB').filter((p) => !pool.has(p.id));
    expect(mean(rookies(s))).toBeGreaterThan(mean(rookies(s0)) + 50);
    expect(mean(rest(all))).toBeGreaterThan(mean(rest(s0)) + 50);
    expect(rookies(all).map(body)).toEqual(rookies(s).map(body));
    expect(bodies(applySetup(all, giants, {}, { reshapeNow: true }))).toEqual(bodies(all));
    expect(shapeArrivals(s0, shape, true)).toMatchObject({ draft: draftOf(s0)!.year, now: true, fullDraft: false });
  });
  it('a full draft and a preseason start wait for their first class; the monthly challenge follows the same rule', () => {
    const full = startFranchise(5, 'full_draft'), pre = startFranchise(5, 'post_draft');
    expect(bodies(applySetup(full, giants))).toEqual(bodies(full));
    expect(bodies(applySetup(pre, giants))).toEqual(bodies(pre));
    expect(shapeArrivals(full, shape, true)).toMatchObject({ draft: draftOf(full)!.seasonYear, now: false, fullDraft: true });
    expect(shapeArrivals(pre, shape, true)).toMatchObject({ draft: pre.clock.year, now: false, fullDraft: false });
    const ch = monthlyChallenge('2027-03'), c = startChallenge(ch, ch.choices[0]!.id), pool = new Set(draftOf(c)!.pool);
    expect(ch.bends.map((b) => b.id)).toContain('giants');
    expect(mean(at(c, 'RB').filter((p) => !pool.has(p.id)))).toBeLessThan(250);
    expect(mean(at(c, 'RB').filter((p) => pool.has(p.id)))).toBeGreaterThan(260);
  });
});

describe('a league bent before this was kept', () => {
  /** As the game used to: the shape saved, `ids` moved, nothing written down. */
  const old = (s: FranchiseState, players: PlayerShape, ids: string[]): FranchiseState => ({ ...withSandbox(s, { players }), players: { ...s.players, ...Object.fromEntries(ids.map((id) => [id, reshapePlayer(s.players[id]!, players)])) } });
  const everyone = Object.keys(f.players);

  it('loads, and finds which class is in the shape already: its men are not moved again, the rest are', () => {
    // A class drafted under the shapes, a season after the league began without them.
    const cls = addScoutingClass(developAll({ ...f, clock: { ...f.clock, year: f.clock.year + 1 } }), f.clock.year), { franchise: _, ...league } = worldOf(f);
    const next: FranchiseState = { ...cls.state, extra: { ...f.extra, league: { ...league, history: [{} as never] } } };
    const s = old(next, shape, cls.ids), all = apply(s, giants, true);
    expect(validateFranchise(s).errors).toEqual([]);
    expect(validateFranchise(all).errors).toEqual([]);
    for (const id of cls.ids) expect(body(all.players[id]!)).toEqual(body(s.players[id]!));
    expect(bodies(all)).toEqual(bodies(reshapePlayers(next, shape)));
  });
  it('tells who is in a shape that only spreads bodies out, or draws them in: nearly everyone right, and marked as a guess', () => {
    for (const k of [2, 0.3]) {
      const players: PlayerShape = Object.fromEntries((['RB', 'WR', 'LB', 'OT', 'DE'] as const).map((pos) => { const d = standardDist(pos, 'weightLb'); return [pos, { weightLb: { median: d.median, p25: d.median - (d.median - d.p25) * k, p75: d.median + (d.p75 - d.median) * k, min: 100, max: 600 } }]; }));
      const men = everyone.filter((id) => players[f.players[id]!.position]).length, none = reshapeBook(old(f, players, [])), all = reshapeBook(old(f, players, everyone));
      expect(Object.keys(none.men).length).toBeLessThan(men * 0.1);
      expect(Object.keys(all.men).length).toBeGreaterThan(men * 0.9);
      expect(shapeArrivals(old(f, players, everyone), players).guessed).toBe(true);
    }
    expect(shapeArrivals(apply(f, giants, true), shape).guessed).toBe(false);
  });
  it('and works back what the shape did: a body to 2 lb, and always one the shape turns into the man he was', () => {
    for (const players of [shape, fast]) {
      const s = old(f, players, everyone), home = apply(s, {}, true);
      expect(Object.keys(reshapeBook(s).men)).toHaveLength(everyone.filter((id) => players[f.players[id]!.position]).length);
      for (const id of everyone) {
        expect(Math.abs(home.players[id]!.weightLb - f.players[id]!.weightLb)).toBeLessThanOrEqual(2);
        // Ratings the shape's own limit had run together (90 to 99 all became 210) can't be told apart again.
        const { p: _p, ...again } = body(reshapePlayer(home.players[id]!, players)), { p: _q, ...was } = body(s.players[id]!);
        expect(again).toEqual(was);
      }
    }
  });
  it('a league never bent has nothing kept, and nothing about it changes', () => {
    expect(apply(f, {}, true).extra?.['reshaped']).toBeUndefined();
    expect(bodies(apply(f, {}, true))).toEqual(bodies(f));
    expect(limitsOf('RB', 'weightLb')[1]).toBeGreaterThan(1000);
  });
});
