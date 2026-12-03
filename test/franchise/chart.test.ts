import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig } from '../../engine/src';
import {
  autoFill, chartIssues, DEFAULT_CHART_CONFIG, generateFranchise, isLocked, lineupFor, packagedLineupOf, packageFor, packageIssues, PACKAGE_IDS,
  PACKAGES, packageRating, pickForSnap, placePlayer, ratingDeltas, recordSnaps, setShares, setSlot, slotFit, snapShares, starterOf, swapStarters,
  teamChart, tickFatigue, toggleLock, unitRatings, validateFranchise, withPersonnel, type ChartSlot, type FranchiseState, type PackageId,
} from '../../src/franchise';

const F = generateFranchise(5);
const T = F.league.teams[0]!.id;
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const starter = (s: FranchiseState, pkg: PackageId, slot: ChartSlot): string => teamChart(s, T).packages[pkg][slot]![0]!;
const byPos = (s: FranchiseState, pos: string): string[] => s.rosters[T]!.active.filter((id) => s.players[id]!.position === pos);

describe('packages', () => {
  it('every package is a legal formation', () => {
    for (const p of PACKAGE_IDS) expect(packageIssues(p)).toEqual([]);
  });

  it('catches illegal ones: ten men, two quarterbacks, four linemen', () => {
    const base = PACKAGES.off_base;
    expect(packageIssues('off_base', { ...base, slots: base.slots.slice(0, 10) }).map((i) => i.message).join()).toMatch(/10 on the field/);
    expect(packageIssues('off_base', { ...base, slots: [...base.slots.filter((s) => s !== 'LT' && s !== 'H'), 'RB2', 'Y2'] }).map((i) => i.message).join()).toMatch(/4 linemen/);
    expect(packageIssues('off_base', { ...base, slots: [...base.slots.filter((s) => s !== 'H'), 'QB'] }).length).toBeGreaterThan(0);
  });

  it('the situation picks the package', () => {
    expect(packageFor('offense', { down: 1, distance: 10, yardsToGoal: 60 })).toBe('off_base');
    expect(packageFor('offense', { down: 3, distance: 1, yardsToGoal: 40 })).toBe('off_short');
    expect(packageFor('offense', { down: 1, distance: 1, yardsToGoal: 40 })).toBe('off_base');
    expect(packageFor('offense', { down: 1, distance: 2, yardsToGoal: 2 })).toBe('off_goal');
    expect(packageFor('offense', { down: 1, distance: 10, yardsToGoal: 60, secondsLeft: 90 })).toBe('off_2min');
    expect(packageFor('defense', { down: 1, distance: 10, yardsToGoal: 60 }, 'dime')).toBe('def_dime');
    expect(packageFor('defense', { down: 1, distance: 10, yardsToGoal: 60 }, 'nickel')).toBe('def_nickel');
    expect(packageFor('defense', { down: 1, distance: 1, yardsToGoal: 1 }, 'base43')).toBe('def_goal');
    expect(packageFor('defense', { down: 1, distance: 1, yardsToGoal: 1 }, 'nickel')).toBe('def_nickel');
  });
});

describe('a team chart', () => {
  it('is derived from the generated depth chart: every slot of every package has a starter, no errors', () => {
    const c = teamChart(F, T);
    for (const p of PACKAGE_IDS) for (const s of PACKAGES[p].slots) expect(c.packages[p][s]?.length).toBeGreaterThan(0);
    expect(c.packages.off_base.QB).toEqual(F.depthCharts[T]!.slots.QB);
    expect(chartIssues(F, T).filter((i) => i.level === 'error')).toEqual([]);
  });

  it('takes any active player at any slot, mirrors onto the fr-model chart, warns when he is new there', () => {
    const dt = byPos(F, 'DT')[0]!;
    const s = setSlot(F, T, 'off_base', 'RB', [dt]);
    expect(s.depthCharts[T]!.slots.RB).toEqual([dt]);
    expect(chartIssues(s, T).some((i) => i.level === 'warning' && i.path.endsWith('off_base.RB') && /is new at RB/.test(i.message))).toBe(true);
    expect(validateFranchise(json(s)).ok).toBe(true);
    expect(() => setSlot(F, T, 'off_base', 'RB', ['p999999'])).toThrow();
    expect(() => setSlot(F, T, 'off_base', 'RB2', [dt])).toThrow(/isn't in/);
    expect(F.depthCharts[T]!.slots.RB).not.toEqual([dt]);
  });

  it('a player placed where he already starts swaps with the man he displaces', () => {
    const x = starter(F, 'off_base', 'X'), z = starter(F, 'off_base', 'Z');
    const s = placePlayer(F, T, 'off_base', 'X', z);
    expect(starter(s, 'off_base', 'X')).toBe(z);
    expect(starter(s, 'off_base', 'Z')).toBe(x);
    expect(teamChart(swapStarters(s, T, 'off_base', 'X', 'Z'), T).packages.off_base.X![0]).toBe(x);
  });

  it('flags a player starting twice in one package', () => {
    const x = starter(F, 'off_base', 'X');
    expect(chartIssues(setSlot(F, T, 'off_base', 'Z', [x]), T).some((i) => i.level === 'error' && /starts at both/.test(i.message))).toBe(true);
  });

  it('auto-fill: best fit, one start per player per package, locked slots kept, deterministic', () => {
    const dt = byPos(F, 'DT')[0]!;
    let s = setSlot(F, T, 'off_base', 'RB', [dt]);
    s = toggleLock(s, T, 'off_base', 'RB');
    expect(isLocked(teamChart(s, T), 'off_base', 'RB')).toBe(true);
    const filled = autoFill(s, T);
    expect(starter(filled, 'off_base', 'RB')).toBe(dt);
    expect(autoFill(s, T)).toEqual(filled);
    for (const p of PACKAGE_IDS.filter((x) => PACKAGES[x].side !== 'special')) {
      const st = PACKAGES[p].slots.map((sl) => starter(filled, p, sl));
      expect(new Set(st).size).toBe(st.length);
    }
    const qbFits = filled.rosters[T]!.active.map((id) => slotFit(filled, id, 'QB').overall);
    expect(slotFit(filled, starter(filled, 'off_base', 'QB'), 'QB').overall).toBe(Math.max(...qbFits));
    const unlocked = autoFill(toggleLock(s, T, 'off_base', 'RB'), T);
    expect(starter(unlocked, 'off_base', 'RB')).not.toBe(dt);
  });

  it('auto-fill plays nobody both ways: an offensive starter is never picked for defense while others are left', () => {
    const filled = autoFill(F, T), on = (side: string): Set<string> =>
      new Set(PACKAGE_IDS.filter((p) => PACKAGES[p].side === side).flatMap((p) => PACKAGES[p].slots.map((sl) => starter(filled, p, sl))));
    const off = on('offense');
    for (const id of on('defense')) expect(off.has(id)).toBe(false);
  });
});

describe('ratings and deltas', () => {
  it('benching the quarterback for a corner drops passing, and the deltas say so before you commit', () => {
    const cb = byPos(F, 'CB')[0]!;
    const after = placePlayer(F, T, 'off_base', 'QB', cb);
    const [a, b] = [unitRatings(F, T), unitRatings(after, T)];
    expect(b.passing).toBeLessThan(a.passing - 5);
    expect(b.rushing).toBe(a.rushing);
    const d = ratingDeltas(F, after, T);
    expect(d.passing).toBe(b.passing - a.passing);
    expect(d.off_base).toBeLessThan(0);
    expect(d.def_base).toBeUndefined();
    expect(ratingDeltas(F, F, T)).toEqual({});
    expect(packageRating(F, T, 'off_base')).toBeGreaterThan(50);
  });

  it('an injured starter gives way to the next healthy player', () => {
    const qb = starter(F, 'off_base', 'QB');
    const hurt: FranchiseState = { ...F, players: { ...F.players, [qb]: { ...F.players[qb]!, injury: { kind: 'x', weeksOut: 3, year: 2027, week: 1 } } } };
    expect(starterOf(hurt, teamChart(hurt, T), 'off_base', 'QB')).toBe(teamChart(F, T).packages.off_base.QB![1]);
  });

  it('snaps at a new position make him better there', () => {
    const wr = byPos(F, 'WR')[0]!;
    const before = slotFit(F, wr, 'RB').overall;
    expect(slotFit(recordSnaps(F, [{ id: wr, position: 'RB', snaps: 600 }]), wr, 'RB').overall).toBeGreaterThan(before);
  });
});

describe('rotation and fatigue', () => {
  it('snap shares follow the default rotation, or a hand-set one', () => {
    const c = teamChart(F, T), rb = snapShares(F, c, 'off_base', 'RB');
    expect(rb.map((x) => x.share).slice(0, 3)).toEqual([0.7, 0.3, 0]);
    const s = setShares(F, T, 'off_base', 'RB', [1, 1]);
    expect(snapShares(s, teamChart(s, T), 'off_base', 'RB').map((x) => x.share).slice(0, 3)).toEqual([0.5, 0.5, 0]);
    expect(snapShares(F, c, 'off_base', 'QB').map((x) => x.share)[0]).toBe(1);
  });

  it('picks snaps to match the shares, and rests a tired player', () => {
    const shares = [{ id: 'a', share: 0.7 }, { id: 'b', share: 0.3 }], played: Record<string, number> = {};
    for (let i = 0; i < 100; i++) { const id = pickForSnap(shares, played)!; played[id] = (played[id] ?? 0) + 1; }
    expect(played).toEqual({ a: 70, b: 30 });
    expect(pickForSnap(shares, {}, { a: 0.9 })).toBe('b');
    expect(pickForSnap(shares, {}, { a: 0.9, b: 0.9 })).toBe('a');
    const f = tickFatigue({ b: 0.2 }, [{ id: 'a', position: 'DT' }], ['b']);
    expect(f.a).toBeCloseTo(DEFAULT_CHART_CONFIG.rotation.perSnapByPosition.DT!);
    expect(f.b).toBeCloseTo(0.15);
  });
});

describe('bridge', () => {
  const config = resolveConfig(DEFAULT_GAME_CONFIG);
  it('the goal-line package takes the field inside the 3, with its starters', () => {
    const L = packagedLineupOf(F, T), sit = { seed: 3, down: 1, distance: 1, yardsToGoal: 1 };
    const goal = lineupFor(L, 'offense', sit, null);
    expect(goal).toBe(L.packages!.off_goal);
    const { onField } = withPersonnel(config, sit, goal, packagedLineupOf(F, F.league.teams[1]!.id));
    const onO = Object.entries(onField).filter(([k]) => k.startsWith('o')).map(([, p]) => p.id);
    expect(onO).toEqual(expect.arrayContaining(goal.starters!.map((p) => p.id).slice(0, onO.length)));
  });

  it('every player on the field brings his body (height, weight) to the play', () => {
    const sit = { seed: 3, down: 1, distance: 10, yardsToGoal: 70 };
    const { setup, onField } = withPersonnel(config, sit, packagedLineupOf(F, T), packagedLineupOf(F, F.league.teams[1]!.id));
    for (const [spot, p] of Object.entries(onField)) {
      const pl = F.players[p.id]!;
      expect(setup.bodies![spot]).toEqual({ heightIn: pl.heightIn, weightLb: pl.weightLb });
    }
  });

  it('a receiver moved to running back plays the RB spot with his at-RB ratings', () => {
    const wr = byPos(F, 'WR').find((id) => !PACKAGES.off_base.slots.some((s) => teamChart(F, T).packages.off_base[s]![0] === id))!;
    const s = placePlayer(F, T, 'off_base', 'RB', wr);
    const L = packagedLineupOf(s, T).packages!.off_base!;
    expect(L.slots.RB[0]!.id).toBe(wr);
    expect(L.slots.RB[0]!.ratings).toEqual(slotFit(s, wr, 'RB').engine);
    const play = createPlay(config, { seed: 1, down: 1, distance: 10, yardsToGoal: 70 });
    const rbSpot = play.disks.find((d) => d.side === 'offense' && d.role === 'RB');
    if (rbSpot) expect(withPersonnel(config, { seed: 1, down: 1, distance: 10, yardsToGoal: 70 }, L, packagedLineupOf(s, F.league.teams[1]!.id)).onField[rbSpot.id]!.id).toBe(wr);
  });
});
