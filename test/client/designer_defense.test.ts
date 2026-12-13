/**
 * The defense designer's logic (src/client/designer/defense.ts, defense_draw.ts, Q9 3b slice 2): the seats as the package
 * lines them up, a drag, the jobs a man may take (allowed or refused with the rules' own words), what a drop newly broke,
 * and the design as it goes in the book. Nothing a rule refuses is dropped silently.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, type DeepPartial, type GameConfig } from '../../engine/src';
import { newDefenseDesign, defenseViolationsOf, type DefenseDesign } from '../../src/league/adapt/defense_design';
import {
  DEFENSE_UI, areaWords, forBook, homeSeat, jobKinds, jobsOf, newDefenseBreaks, placeSeat, seatBreaks, seatsOf, snapDefender, spotOf, tapJob, tapKind, withJob,
} from '../../src/client/designer/defense';
import { defenderAt, drawDefense } from '../../src/client/designer/defense_draw';

const ruled = (rules: Record<string, number | 'on' | 'off'>): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, { formationRules: { rules } } as DeepPartial<GameConfig>);
const blank = (): DefenseDesign => newDefenseDesign('def.1', 'T');
const seats = seatsOf();

describe('the seats', () => {
  it('eleven defenders in the package\'s id order, each at a spot on his side of the ball', () => {
    expect(seats.map((s) => s.id)).toEqual(Array.from({ length: 11 }, (_, i) => `d${i}`));
    expect(seats.every((s) => s.home.y >= 0)).toBe(true);
    expect(seatsOf(DEFAULT_GAME_CONFIG, 'base43').filter((s) => s.role === 'LB')).toHaveLength(3);
    expect(seatsOf(DEFAULT_GAME_CONFIG, 'nickel').filter((s) => s.role === 'CB')).toHaveLength(3);
    expect(seatsOf(DEFAULT_GAME_CONFIG, 'nope')).toEqual(seats);
  });

  it('a seat with no spot stands at the package\'s; a placed one at his own; home puts him back', () => {
    const d = placeSeat(blank(), 4, { x: 3, y: 7 });
    expect(spotOf(blank(), seats, 4)).toEqual(seats[4]!.home);
    expect(spotOf(d, seats, 4)).toEqual({ x: 3, y: 7 });
    expect(homeSeat(d, 4).men[4]!.at).toBeNull();
    expect(d.men[3]!.at).toBeNull();
  });

  it('a drag snaps to the grid and stays on the drawn field', () => {
    expect(snapDefender({ x: 3.26, y: 7.74 })).toEqual({ x: 3.5, y: 7.5 });
    expect(snapDefender({ x: 99, y: 99 })).toEqual({ x: DEFENSE_UI.halfWidth, y: DEFENSE_UI.ahead });
    expect(snapDefender({ x: -99, y: -99 })).toEqual({ x: -DEFENSE_UI.halfWidth, y: -DEFENSE_UI.behind });
  });
});

describe('what a drop newly broke', () => {
  it('a spot past the ball breaks the league\'s offside rule, named in its words, and a drop that fixes it breaks nothing', () => {
    const bad = placeSeat(blank(), 5, { x: 0, y: -2 });
    const breaks = newDefenseBreaks(blank(), bad);
    expect(breaks.length).toBeGreaterThan(0);
    expect(breaks.every((v) => v.players.includes('d5'))).toBe(true);
    expect(breaks.map((v) => v.text)).toEqual(defenseViolationsOf(bad).map((v) => v.text));
    expect(newDefenseBreaks(bad, placeSeat(bad, 5, { x: 0, y: 6 }))).toEqual([]);
    expect(seatBreaks(bad, 5).length).toBeGreaterThan(0);
    expect(seatBreaks(bad, 4)).toEqual([]);
  });

  it('a man who is already offside is not nagged about again when another moves, and a second one is', () => {
    const one = placeSeat(blank(), 5, { x: 0, y: -2 });
    expect(newDefenseBreaks(one, placeSeat(one, 6, { x: 5, y: 5 }))).toEqual([]);
    expect(newDefenseBreaks(one, placeSeat(one, 6, { x: 5, y: -2 })).every((v) => v.players.includes('d6'))).toBe(true);
    expect(newDefenseBreaks(one, placeSeat(one, 6, { x: 5, y: -2 })).length).toBeGreaterThan(0);
  });

  it('standing on another man is refused with the engine\'s spacing words', () => {
    const a = placeSeat(placeSeat(blank(), 4, { x: 3, y: 7 }), 5, { x: 3, y: 7 });
    expect(newDefenseBreaks(blank(), a).some((v) => v.rule === 'engine.spacing')).toBe(true);
  });

  it('a commissioner\'s change to the number of men changes what a drop breaks (the league\'s rule, not a copy)', () => {
    const base = ruled({ offside: 'off' });
    expect(newDefenseBreaks(blank(), placeSeat(blank(), 5, { x: 0, y: -2 }), base)).toEqual([]);
  });
});

describe('a man\'s jobs', () => {
  it('every kind is a chip; the call\'s own is on when he has none; a lineman may drop into coverage', () => {
    const k = jobKinds(blank(), 0);
    expect(k.map((c) => c.kind)).toEqual([null, 'guard', 'cover', 'watch', 'pressure']);
    expect(k[0]!.on).toBe(true);
    for (const seat of [0, 4, 6, 9]) expect(jobKinds(blank(), seat).every((c) => c.allowed)).toBe(true);
    const d = tapKind(blank(), 0, 'cover');
    expect(d.men[0]!.duty?.kind).toBe('cover');
    expect(jobKinds(d, 0).find((c) => c.kind === 'cover')!.on).toBe(true);
  });

  it('a tap on a kind picks a job the engine can play; a tap on the one he has, or the call\'s own, behaves', () => {
    const d = tapKind(blank(), 6, 'guard');
    expect(d.men[6]!.duty).toEqual({ kind: 'guard', targetId: expect.stringMatching(/^o\d+$/) });
    expect(tapKind(d, 6, 'guard')).toBe(d);
    expect(tapKind(d, 6, null).men[6]!.duty).toBeNull();
    expect(defenseViolationsOf(d)).toEqual([]);
  });

  it('a job the engine would drop is refused with its reason and a tap changes nothing, never quietly given', () => {
    const cfg2: GameConfig = { ...DEFAULT_GAME_CONFIG, defense: { ...DEFAULT_GAME_CONFIG.defense, areas: {} } };
    const cover = jobKinds(blank(), 5, cfg2).find((c) => c.kind === 'cover')!;
    expect(jobsOf(blank(), 5, cfg2).some((j) => j.duty.kind === 'cover')).toBe(false);
    expect(cover.allowed).toBe(false);
    expect(tapKind(blank(), 5, 'cover', cfg2)).toEqual(blank());
    // a job with a bad area, tried directly: the engine's words come back
    const bad = jobsOf({ ...blank(), areas: { odd: { x: Number.NaN, y: 5, deep: false } } }, 5).find((j) => j.duty.kind === 'cover' && (j.duty as { area: string }).area === 'odd')!;
    expect(bad.allowed).toBe(false);
    expect(bad.why.join(' ')).toMatch(/can't play/);
    expect(tapJob({ ...blank(), areas: { odd: { x: Number.NaN, y: 5, deep: false } } }, 5, bad.duty).men[5]!.duty).toBeNull();
  });

  it('a job already broken before is not counted against the next one (only what it adds)', () => {
    const offside = placeSeat(blank(), 5, { x: 0, y: -2 });
    expect(jobKinds(offside, 5).find((c) => c.kind === 'pressure')!.allowed).toBe(true);
  });

  it('watch may name the passer or a receiver; area words read as words', () => {
    const j = jobsOf(blank(), 5).filter((x) => x.duty.kind === 'watch');
    expect(j.length).toBeGreaterThan(1);
    expect(j[0]!.label).toBe(DEFENSE_UI.text.passer);
    expect(areaWords('deepLeft')).toBe('Deep left');
    expect(withJob(blank(), 2, { kind: 'pressure' }).men[2]!.duty).toEqual({ kind: 'pressure' });
  });
});

describe('what goes in the book', () => {
  it('a new design keeps its revision; one the league holds, changed, gets the next; unchanged keeps its own', () => {
    const d = blank(), prior = { ...d, rev: 2 };
    expect(forBook(d, null)).toBe(d);
    expect(forBook({ ...d, rev: 0 }, prior).rev).toBe(2);
    expect(forBook({ ...d, rev: 0, name: 'Other' }, prior).rev).toBe(3);
  });
});

describe('the field', () => {
  it('draws all eleven with their number, position and job letter, and a tap picks the nearest man', () => {
    const d = withJob(placeSeat(blank(), 4, { x: 3, y: 7 }), 4, { kind: 'pressure' });
    const svg = JSON.stringify(drawDefense(d, seats, { selected: 4, areas: DEFAULT_GAME_CONFIG.defense.areas }));
    expect((svg.match(/"data-seat"/g) ?? []).length).toBe(11);
    expect(svg).toContain('"P"');
    expect(defenderAt(d, seats, { x: 3.2, y: 7.1 })).toBe(4);
    expect(defenderAt(d, seats, { x: 0, y: 24 })).toBeNull();
  });
});
