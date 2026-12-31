/**
 * The starting book of defenses (src/league/adapt/defense_base.ts) as data: legal, whole, readable back, turning with the
 * offense, and a play to an end with fewer or more men a side. What each one does on the field is measured, not
 * tested here: test/realism/defense_base.tune.ts, docs/decisions/base_defenses.md.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, defenseLayer, resolveConfig, runPlay, type DeepPartial, type GameConfig } from '../../engine/src';
import { PB_PLAYS } from '../../engine/src/config/next/pb';
import { conceptProgram } from '../../src/league/adapt/concept';
import { BASE_DEFENSES, DEFENSE_MOMENTS, defenseFor, playableDefenses, type BaseDefense } from '../../src/league/adapt/defense_base';
import { decodeDefenseDesign, defenseLegalityOf, defenseSeats, encodeDefenseDesign } from '../../src/league/adapt/defense_design';
import { placedLayer, placedOn, seatsOf } from '../../src/league/adapt/defense_ideas';
import { packageSeats } from '../../src/league/adapt/defense_learn';
import { PLAY_KINDS, playKindOf } from '../../src/league/adapt/play_kinds';
import { baseBook } from '../../src/league/adapt/program';

const base = DEFAULT_GAME_CONFIG, setup = { seed: 5, down: 1, distance: 10, yardsToGoal: 60 };
/** The defense lined up in `game`, against an offense strong to the right or (`mirror`) the left. */
const lined = (b: BaseDefense, game: GameConfig = base, mirror = false) => {
  const call = [{ formation: { mirror } }, defenseLayer({ packageId: b.design.packageId!, ...b.design.call! })] as const, plain = createPlay(resolveConfig(game, ...call), setup);
  const config = resolveConfig(game, ...call, placedLayer(b.design, packageSeats(base, b.design.packageId!), plain) ?? {});
  return { config, play: createPlay(config, setup) };
};
/** A game with these men a side: every package cut (or grown) at the back and the line. */
const withMen = (n: number): GameConfig => {
  const cut = (c: { DL: number; LB: number; CB: number; S: number }) => { const o = { ...c }; for (let k = 11, i = 0; k !== n; i++) { const r = (['CB', 'DL', 'S', 'LB'] as const)[i % 4]!; if (n > 11) { o[r]++; k++; } else if (o[r] > 1) { o[r]--; k--; } } return o; };
  return deepMerge(base, { formationRules: { rules: { maxMen: Math.max(11, n) } }, formation: { defenseCountRange: { min: 1, max: 14 }, offenseCount: Math.min(11, n), lineCount: Math.min(5, n - 4), defensePackages: base.formation.defensePackages.map((p) => ({ ...p, counts: cut(p.counts) })) } } as DeepPartial<GameConfig>);
};

describe('the starting book', () => {
  it('is 16 to 24 whole defenses, each its own, legal, and the same after a save', () => {
    expect(BASE_DEFENSES.length).toBeGreaterThanOrEqual(16);
    expect(BASE_DEFENSES.length).toBeLessThanOrEqual(24);
    expect(new Set(BASE_DEFENSES.map((b) => b.design.id)).size).toBe(BASE_DEFENSES.length);
    expect(new Set(BASE_DEFENSES.map((b) => b.design.name)).size).toBe(BASE_DEFENSES.length);
    for (const { design: d } of BASE_DEFENSES) {
      expect(d.id).toMatch(/^def\.base\.[a-z0-9_]+$/);
      expect(d.call, d.id).toBeDefined();
      expect(defenseLegalityOf(d, base), d.id).toEqual([]);
      expect(decodeDefenseDesign(encodeDefenseDesign(d)), d.id).toEqual({ design: d, problems: [] });
      // Who stands where changes with the offense's formation, so nobody is given a man by his id.
      expect(d.men.some((m) => m.duty?.kind === 'guard'), d.id).toBe(false);
    }
  });

  it('has an answer for every situation and every kind of play', () => {
    for (const m of DEFENSE_MOMENTS) expect(BASE_DEFENSES.some((b) => b.answers.when.includes(m)), m).toBe(true);
    for (const k of PLAY_KINDS) expect(BASE_DEFENSES.some((b) => b.answers.plays.includes(k)), k).toBe(true);
    for (const p of ['base43', 'nickel', 'dime']) expect(BASE_DEFENSES.filter((b) => b.design.packageId === p).length, p).toBeGreaterThanOrEqual(4);
  });

  it('turns over whole for an offense strong to the left: every spot and job goes to a man of the same position', () => {
    for (const b of BASE_DEFENSES) {
      const { play } = lined(b, base, true), ref = packageSeats(base, b.design.packageId!), turned = placedOn(b.design, ref, play), now = seatsOf(play), named = (d: typeof turned) => d.men.flatMap((m, seat) => (m.at || m.duty ? [{ ...m, seat }] : []));
      expect(named(turned).length, b.design.id).toBe(named(b.design).length);
      const text = (role: string, x: number | null, duty: unknown): string => `${role} ${x} ${JSON.stringify(duty)}`;
      expect(named(turned).map((m) => text(now.find((s) => s.seat === m.seat)!.role, m.at ? -m.at.x + 0 : null, m.duty)).sort(), b.design.id).toEqual(named(b.design).map((m) => text(ref.find((s) => s.seat === m.seat)!.role, m.at ? m.at.x : null, m.duty)).sort());
    }
  });

  it.each([7, 9, 10, 11, 12])('is legal and plays to an end with %i men on defense', (n) => {
    const game = withMen(n), book = playableDefenses(game);
    expect(book).toHaveLength(BASE_DEFENSES.length);
    for (const b of book) {
      expect(b.design.men, b.design.id).toHaveLength(n);
      expect(defenseSeats(game, b.design.packageId), b.design.id).toBe(n);
      expect(defenseLegalityOf(b.design, game), b.design.id).toEqual([]);
      if (n === 11) expect(b).toBe(BASE_DEFENSES.find((x) => x.design.id === b.design.id));
    }
    for (const b of book.filter((_, i) => i % 6 === n % 6)) {
      const { config, play } = lined(b, game);
      expect(play.disks.filter((d) => d.side === 'defense'), b.design.id).toHaveLength(n);
      expect(runPlay({ config, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'curlFlat' } }, { tick: 1, input: { type: 'snap' } }], log: false }).state.result, b.design.id).toBeTruthy();
    }
  });

  it('leaves out a defense whose package the game does not have', () => {
    const game = deepMerge(base, { formation: { defensePackages: base.formation.defensePackages.filter((p) => p.id !== 'dime') } } as DeepPartial<GameConfig>);
    expect(playableDefenses(game).every((b) => b.design.packageId !== 'dime')).toBe(true);
    expect(defenseFor(BASE_DEFENSES.find((b) => b.design.packageId === 'dime')!.design, game)).toBeNull();
  });
});

describe('the kind of a play', () => {
  it('is read off what the play does', () => {
    const kinds = Object.fromEntries([...baseBook(), ...PB_PLAYS.map((e) => conceptProgram(e, `pb.${e.id}`, 'x'))].map((p) => [p.id, playKindOf(p)]));
    expect(kinds).toMatchObject({
      'base.insideZone': 'runInside', 'base.power': 'runInside', 'base.draw': 'runInside', 'base.outsideZone': 'runOutside', 'base.toss': 'runOutside',
      'base.slants': 'quick', 'base.mesh': 'dropback', 'base.fourVerticals': 'deep', 'base.paBoot': 'playAction',
      'pb.readOption': 'option', 'pb.rpoStick': 'option', 'pb.jetSweep': 'runOutside', 'pb.rbScreen': 'screen', 'pb.paPostCross': 'playAction',
    });
  });
});
