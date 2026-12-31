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
import { DEFENSE_DESIGN_LIMITS, decodeDefenseDesign, defenseLegalityOf, defenseSeats, encodeDefenseDesign } from '../../src/league/adapt/defense_design';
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
      // And it brings every zone it names, so they turn over with it.
      for (const m of d.men) if (m.duty?.kind === 'cover') expect(Object.keys(d.areas ?? {}), d.id).toContain(m.duty.area);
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

  it('lines up the same defense turned over, with nobody it places standing on anyone, from the middle and both hashes', () => {
    for (const b of BASE_DEFENSES) for (const off of [0, -3.08, 3.08]) {
      const both = [false, true].map((m) => {
        const pkg = b.design.packageId!, at = { ...setup, spotX: base.sport.field.widthYds / 2 + (m ? -off : off) }, call = [{ formation: { mirror: m } }, defenseLayer({ packageId: pkg, ...b.design.call! })] as const, plain = createPlay(resolveConfig(base, ...call), at);
        const d = placedOn(b.design, packageSeats(base, pkg), plain), play = createPlay(resolveConfig(base, ...call, placedLayer(b.design, packageSeats(base, pkg), plain) ?? {}), at);
        const men = play.disks.filter((x) => x.side === 'defense').map((x) => { const man = d.men[Number(x.id.slice(1))]!; return { role: x.role, x: (x.home.x - play.spotX) * (m ? -1 : 1), y: x.home.y - play.losY, placed: !!man.at, job: man.duty?.kind ?? '' }; });
        for (const a of men) if (a.placed) for (const c of men) if (c !== a) expect(Math.hypot(a.x - c.x, a.y - c.y), `${b.design.id} ${m} ${off}`).toBeGreaterThanOrEqual(DEFENSE_DESIGN_LIMITS.minGapYds);
        return men.filter((x) => x.placed || x.role === 'S').map((x) => `${x.role} ${x.x.toFixed(1)} ${x.y.toFixed(1)} ${x.job}`).sort();
      });
      expect(both[1], `${b.design.id} ${off}`).toEqual(both[0]);
    }
  });

  it('sends its blitzing corner from the slot whichever way it is turned, wherever the ball is', () => {
    for (const id of ['nickel_slot_fire', 'nickel_slot_man']) for (const off of [0, -3.08, 3.08]) {
      const b = BASE_DEFENSES.find((x) => x.design.id === `def.base.${id}`)!, play = createPlay(resolveConfig(base, { formation: { mirror: true } }, defenseLayer({ packageId: 'nickel', ...b.design.call! })), { ...setup, spotX: base.sport.field.widthYds / 2 + off });
      const corners = seatsOf(play).filter((x) => x.role === 'CB').sort((x, y) => x.x - y.x), seat = placedOn(b.design, packageSeats(base, 'nickel'), play).men.findIndex((m) => m.duty?.kind === 'pressure');
      expect(seat).toBe(corners[1]!.seat);
    }
  });

  it('loses nobody\'s job when there are fewer men on the field than it was drawn for', () => {
    const b = BASE_DEFENSES.find((x) => x.design.id === 'def.base.goal_line')!, play = createPlay(resolveConfig(withMen(9), { formation: { mirror: true } }, defenseLayer({ packageId: 'base43', ...b.design.call! })), setup), men = seatsOf(play);
    const turned = placedOn({ ...b.design, areas: {} }, packageSeats(base, 'base43'), play), placed = turned.men.flatMap((m, seat) => (m.at ? [seat] : []));
    for (const role of ['DL', 'LB', 'CB', 'S']) { const drawn = packageSeats(base, 'base43').filter((s) => s.role === role && b.design.men[s.seat]!.at).length, there = men.filter((s) => s.role === role); expect(placed.filter((s) => there.some((x) => x.seat === s)).length, role).toBe(Math.min(drawn, there.length)); }
  });

  it('counts the men a package has, and falls back to eleven where that says nothing', () => {
    const nine = withMen(9), mixed = deepMerge(base, { formation: { defensePackages: [{ id: 'a', label: 'a', counts: { DL: 3, LB: 2, CB: 2, S: 1 } }, { id: 'b', label: 'b', counts: { DL: 3, LB: 2, CB: 2, S: 2 } }] } } as DeepPartial<GameConfig>);
    expect([defenseSeats(base, 'dime'), defenseSeats(base, undefined), defenseSeats(base, 'none'), defenseSeats(nine, undefined), defenseSeats(mixed, 'a'), defenseSeats(mixed, undefined)]).toEqual([11, 11, 11, 9, 8, 11]);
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
    for (const b of book) {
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
