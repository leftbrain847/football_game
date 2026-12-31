/**
 * The defense design model (Q9 part 3a-iii PR 4, #241): the codec, the legality check, the program the engine reads
 * (`formation.defenseSpots`, `defense.duties`, `defense.areas`: #301) and the snap's layer, only for a team that has a design.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, assignCoverage, createPlay, deepMerge, dutiesOf, coverageDefenders, resolveConfig, snapshot, type DeepPartial, type GameConfig } from '../../engine/src';
import {
  DEFENSE_DESIGN_LIMITS, DEFENSE_RULES, decodeDefenseDesign, defenseDesignLayer, defenseProgramOf, defenseViolationsOf, encodeDefenseDesign, isDefenseLegal, newDefenseDesign, readDefenseDesign,
  type DefenseDesign,
} from '../../src/league/adapt/defense_design';
import { BASE_DEFENSES } from '../../src/league/adapt/defense_base';
import { COL, coachingOf, newSeason, replayPlay, stateCheck, weekJobs } from '../../src/league';
import { playGame, type GameStaff } from '../../src/league/match';
import { staffsOf } from '../../src/league/season';
import { TINY, adaptedWorld, fingerprint } from './stepper_fixtures';

const FRESH = { seed: 1, down: 1, distance: 10, yardsToGoal: 60 } as const;
const ruled = (rules: Record<string, number | 'on' | 'off'>): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, { formationRules: { rules } } as DeepPartial<GameConfig>);

/** A design that moves two men and gives four jobs (one of each kind), legal under the standard rules. */
function sample(): DefenseDesign {
  const d = newDefenseDesign('def.1', 'Spy and shade');
  d.men[4] = { at: { x: -3, y: 4 }, duty: { kind: 'guard', targetId: 'o2' } };
  d.men[5] = { at: { x: 6, y: 5 }, duty: { kind: 'cover', area: 'hookMiddle' } };
  d.men[6] = { at: null, duty: { kind: 'watch' } };
  d.men[1] = { at: { x: 0, y: 1 }, duty: { kind: 'pressure' } };
  d.men[9] = { at: { x: 0, y: 20 }, duty: { kind: 'cover', area: 'deepMiddle' } };
  return d;
}

describe('a whole defense', () => {
  const whole = (): DefenseDesign => ({ ...sample(), packageId: 'dime', call: { coverage: 'quarters', blitzers: 2 } });
  it('carries its own coverage and blitzers through the codec, and a bad one is dropped with a word', () => {
    expect(decodeDefenseDesign(encodeDefenseDesign(whole()))).toEqual({ design: whole(), problems: [] });
    for (const call of [{ coverage: 'cover9', blitzers: 1 }, { coverage: 'man', blitzers: 99 }, { coverage: 'man', blitzers: 1.5 }, { coverage: 'man', blitzers: -1 }, { coverage: 'man' }, 'man', null]) {
      const r = readDefenseDesign({ ...whole(), call });
      expect(r.design!.call).toBeUndefined();
      expect(r.problems).toHaveLength(1);
      if (call && typeof call === 'object') expect(isDefenseLegal({ ...whole(), call } as DefenseDesign)).toBe(false);
    }
  });
  it('plays them: they are in its layer; a design without a call leaves the call alone, as ever', () => {
    const on = resolveConfig(DEFAULT_GAME_CONFIG, defenseDesignLayer(defenseProgramOf(whole()))!);
    expect([on.formation.defensePackageId, on.defense.coverage, on.defense.rush.blitzers]).toEqual(['dime', 'quarters', 2]);
    expect(defenseDesignLayer(defenseProgramOf({ ...newDefenseDesign('def.2'), call: { coverage: 'sink', blitzers: 0 } }))).toEqual({ defense: { coverage: 'sink', rush: { blitzers: 0 } } });
    expect(Object.keys(defenseDesignLayer(defenseProgramOf(sample()))!['defense']!)).toEqual(['duties']);
  });
  it('every defense in the starting book is one, and is legal', () => {
    expect(new Set(BASE_DEFENSES.map((b) => b.design.id)).size).toBe(BASE_DEFENSES.length);
    for (const { design } of BASE_DEFENSES) {
      expect(design.packageId && design.call, design.id).toBeTruthy();
      expect(defenseViolationsOf(design), design.id).toEqual([]);
    }
  });
});

describe('the codec', () => {
  it('a design round-trips through JSON exactly, as an object and as text', () => {
    const d = { ...sample(), packageId: 'nickel', rev: 3, areas: { shortSeam: { x: 4, y: 9, deep: false } } };
    expect(JSON.parse(JSON.stringify(d))).toEqual(d);
    const r = readDefenseDesign(JSON.parse(JSON.stringify(d)));
    expect(r.problems).toEqual([]);
    expect(r.design).toEqual(d);
    const t = decodeDefenseDesign(encodeDefenseDesign(d));
    expect(t.problems).toEqual([]);
    expect(t.design).toEqual(d);
  });

  it('an unknown job or a bad spot is flagged, not thrown; the rest is read', () => {
    const raw = JSON.parse(JSON.stringify(sample())) as { men: unknown[] };
    raw.men[2] = { at: { x: 1, y: 2 }, duty: { kind: 'blitzAndSing' } };
    raw.men[3] = { at: { x: Number.NaN, y: 2 }, duty: { kind: 'guard' } };
    raw.men[7] = { at: 'left', duty: { kind: 'cover', area: 'hookMiddle' } };
    const r = readDefenseDesign(raw);
    expect(r.design).not.toBeNull();
    expect(r.design!.men[2]).toEqual({ at: { x: 1, y: 2 }, duty: null });
    expect(r.design!.men[3]!.duty).toBeNull();
    expect(r.design!.men[7]).toEqual({ at: null, duty: { kind: 'cover', area: 'hookMiddle' } });
    expect(r.design!.men[4]).toEqual(sample().men[4]);
    expect(r.problems.length).toBe(4);
    expect(r.problems.join(' ')).toContain('blitzAndSing');
  });

  it('unreadable input comes back as null with a reason', () => {
    for (const bad of [null, 7, 'x', [], {}, { id: 'def.1', v: 1 }, { id: 'def.1', v: 99, men: [] }]) {
      const r = readDefenseDesign(bad);
      expect(r.design).toBeNull();
      expect(r.problems.length).toBeGreaterThan(0);
    }
    expect(decodeDefenseDesign('{nope').design).toBeNull();
  });

  it('an area the design adds is read; a bad one is flagged', () => {
    const r = readDefenseDesign({ ...sample(), areas: { good: { x: 1, y: 2, deep: true }, bad: { x: 'a' } } });
    expect(r.design!.areas).toEqual({ good: { x: 1, y: 2, deep: true } });
    expect(r.problems).toHaveLength(1);
  });
});

describe('legality', () => {
  const texts = (d: DefenseDesign, base?: GameConfig): string[] => defenseViolationsOf(d, base).map((v) => v.rule);

  it('a blank design and the sample are legal', () => {
    expect(defenseViolationsOf(newDefenseDesign('def.2'))).toEqual([]);
    expect(defenseViolationsOf(sample())).toEqual([]);
    expect(isDefenseLegal(sample())).toBe(true);
  });

  it('only the league rules that speak of a defense are applied (maxMen and offside)', () => {
    expect([...DEFENSE_RULES]).toEqual(['maxMen', 'offside']);
  });

  it('a defender past the ball is offside; the league can turn the rule off, and the engine then sets him on the line', () => {
    const d = sample();
    d.men[2] = { at: { x: 2, y: -3 }, duty: null };
    const v = defenseViolationsOf(d);
    expect(v.map((x) => x.rule)).toEqual(['offside']);
    expect(v[0]!.text).toContain('Defender 3');
    expect(v[0]!.players).toEqual(['d2']);
    expect(texts(d, ruled({ offside: 'off' }))).toEqual([]);
    // The engine's own limit holds either way: he stands on the line, never past it.
    const cfg = resolveConfig(DEFAULT_GAME_CONFIG, defenseDesignLayer(defenseProgramOf(d))!);
    const s = createPlay(cfg, FRESH), base = createPlay(resolveConfig(DEFAULT_GAME_CONFIG), FRESH);
    expect(s.disks.find((x) => x.id === 'd2')!.pos.y).toBe(base.disks.find((x) => x.id === 'd2')!.pos.y);
  });

  it('a league that allows fewer men on the field rules a full defense out (the same maxMen rule as the offense)', () => {
    expect(texts(sample(), ruled({ maxMen: 10 }))).toEqual(['maxMen']);
  });

  it('off the field, too deep, standing on each other, wrong seat count, unknown package', () => {
    const wide = sample(); wide.men[7] = { at: { x: 40, y: 3 }, duty: null };
    expect(texts(wide)).toEqual(['engine.field']);
    const deep = sample(); deep.men[7] = { at: { x: 5, y: DEFENSE_DESIGN_LIMITS.maxDepthYds + 1 }, duty: null };
    expect(texts(deep)).toEqual(['engine.depth']);
    const stack = sample(); stack.men[7] = { at: { x: -3, y: 4.2 }, duty: null };
    expect(texts(stack)).toEqual(['engine.spacing']);
    expect(texts({ ...sample(), men: sample().men.slice(0, 10) })).toEqual(['engine.seats']);
    expect(texts({ ...sample(), packageId: 'no-such-package' })).toEqual(['engine.package']);
    expect(texts({ ...sample(), packageId: 'nickel' })).toEqual([]);
  });

  it('jobs the engine would drop are named: an area that is not there, a guard on a stranger', () => {
    const area = sample(); area.men[5] = { at: null, duty: { kind: 'cover', area: 'nowhere' } };
    expect(texts(area)).toEqual(['engine.duty']);
    const stranger = sample(); stranger.men[4] = { at: null, duty: { kind: 'guard', targetId: 'o0' } };
    expect(texts(stranger)).toEqual(['engine.duty']);
    const ghost = sample(); ghost.men[4] = { at: null, duty: { kind: 'guard', targetId: 'nobody' } };
    expect(texts(ghost)).toEqual(['engine.duty']);
    // A lineman with a valid coverage job is legal now (J, 2026-12-13): he drops out of the rush and plays it; a bad job on him is still named.
    const lineman = sample(); lineman.men[0] = { at: null, duty: { kind: 'cover', area: 'hookMiddle' } };
    expect(defenseViolationsOf(lineman)).toEqual([]);
    const guardsBack = sample(); guardsBack.men[0] = { at: null, duty: { kind: 'guard', targetId: 'o5' } };
    expect(defenseViolationsOf(guardsBack)).toEqual([]);
    const badLineman = sample(); badLineman.men[0] = { at: null, duty: { kind: 'cover', area: 'nowhere' } };
    expect(texts(badLineman)).toEqual(['engine.duty']);
    // A pressure job is any man's, a lineman's included.
    const rush = sample(); rush.men[0] = { at: null, duty: { kind: 'pressure' } };
    expect(defenseViolationsOf(rush)).toEqual([]);
  });

  it('an area the design adds makes its cover job legal', () => {
    const d = sample(); d.men[5] = { at: null, duty: { kind: 'cover', area: 'shortSeam' } };
    expect(texts(d)).toEqual(['engine.duty']);
    expect(texts({ ...d, areas: { shortSeam: { x: 4, y: 9, deep: false } } })).toEqual([]);
  });
});

describe('the program the engine reads', () => {
  it('is the engine\'s own shape: spots by seat, jobs by id, areas', () => {
    const p = defenseProgramOf({ ...sample(), packageId: 'nickel', areas: { shortSeam: { x: 4, y: 9, deep: false } } });
    expect(p.spots).toHaveLength(11);
    expect(p.spots[4]).toEqual({ x: -3, y: 4 });
    expect(p.spots[6]).toBeNull();
    expect(Object.keys(p.duties).sort()).toEqual(['d1', 'd4', 'd5', 'd6', 'd9']);
    expect(p.duties['d4']).toEqual({ kind: 'guard', targetId: 'o2' });
    expect(p.areas).toEqual({ shortSeam: { x: 4, y: 9, deep: false } });
    expect(defenseDesignLayer(p)).toEqual({
      formation: { defenseSpots: p.spots, defensePackageId: 'nickel' },
      defense: { duties: p.duties, areas: p.areas },
    });
  });

  it('a design that names nothing is no layer', () => {
    expect(defenseDesignLayer(defenseProgramOf(newDefenseDesign('def.3')))).toBeNull();
  });

  it('the engine accepts all of it: every spot is where the design put him, and dutiesOf keeps every coverage job', () => {
    const d = sample();
    const layer = defenseDesignLayer(defenseProgramOf(d))!;
    const cfg = resolveConfig(DEFAULT_GAME_CONFIG, layer);
    const s = createPlay(cfg, FRESH), base = createPlay(resolveConfig(DEFAULT_GAME_CONFIG), FRESH);
    d.men.forEach((m, i) => {
      const got = s.disks.find((x) => x.id === `d${i}`)!, was = base.disks.find((x) => x.id === `d${i}`)!;
      if (m.at && m.at.y > 0) expect(got.pos).toEqual({ x: s.spotX + m.at.x, y: s.losY + m.at.y });
      else if (!m.at) expect(got.pos).toEqual(was.pos);
    });
    const kept = dutiesOf(s.disks, coverageDefenders(s, cfg), cfg);
    expect([...kept.keys()].sort()).toEqual(['d4', 'd5', 'd6', 'd9']);
    // The jobs are played: the guard is on his man, the area holder is on his landmark, the spy shadows the passer.
    const a = assignCoverage(s, snapshot(s), cfg);
    expect(a['d4']).toEqual({ type: 'man', targetId: 'o2' });
    expect(a['d6']).toEqual({ type: 'man', targetId: 'o0' });
    expect(a['d9']).toMatchObject({ type: 'zone', deep: true });
  });
});

describe('a snap with a defense design', () => {
  const w = adaptedWorld(), c = coachingOf(w)!, season = newSeason(w.franchise, TINY), job = weekJobs(w.franchise, season)[0]!;
  const play = (design: DefenseDesign | null | undefined, hasKey = true) => {
    const [h, a] = staffsOf(c, job.home, job.away, season.tape)!;
    // The away team defends the home team's snaps; the design is its.
    const away: GameStaff = design === undefined && hasKey ? { ...a, defenseDesign: undefined } : design ? { ...a, defenseDesign: design } : a;
    return playGame(w.franchise, job.home, job.away, 11, { config: TINY.game, staffs: [h, away], ep: c.ep, log: { season: 1, week: 1 } });
  };
  const layered = (wh: NonNullable<ReturnType<typeof play>['log']>): number[] => wh.plays.map((_, i) => i).filter((i) => wh.plays[i]![COL.kind] === 0 && wh.plays[i]![COL.layer]! >= 0 && wh.layers[wh.plays[i]![COL.layer]!]!.includes('"defenseSpots"'));

  it('no design, no layer: the game is byte for byte the game without the field, and a blank design is the same', () => {
    const plain = play(null);
    expect(fingerprint(play(undefined))).toBe(fingerprint(plain));
    expect(fingerprint(play(newDefenseDesign('def.9')))).toBe(fingerprint(plain));
    expect(plain.log!.layers.some((t) => t.includes('defenseSpots') || t.includes('duties'))).toBe(false);
  });

  it('the layer is logged on every snap the team defends, the rows replay bit for bit, and the same seed gives the same game', () => {
    const d = sample();
    const a = play(d), wh = a.log!;
    const rows = layered(wh);
    expect(rows.length).toBeGreaterThan(0);
    // Only the away team's defense (the home offense's snaps) wears it.
    for (const i of rows) expect(wh.plays[i]![COL.layer]).toBeGreaterThanOrEqual(0);
    expect(wh.layers.some((t) => t.includes('"duties"') && t.includes('"o2"'))).toBe(true);
    for (const i of rows) expect(stateCheck(replayPlay(wh, i).state)).toBe(wh.plays[i]![COL.check]);
    expect(fingerprint(play(d))).toBe(fingerprint(a));
    expect(fingerprint(a)).not.toBe(fingerprint(play(null)));
  });

  it('an illegal design is never used (as a staff never calls an illegal play)', () => {
    const bad = sample(); bad.men[2] = { at: { x: 2, y: -3 }, duty: null };
    expect(fingerprint(play(bad))).toBe(fingerprint(play(null)));
  });
});
