import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, runPlay, type PlaySetup } from '../../engine/src';
import {
  BRIDGE, creditLine, emptyLineup, generateFranchise, jerseysOf, kickersOf, lineupOf, matchLineups, personnelFor, shortName, toEngineRatings,
  slotFit, withPersonnel, type FranchiseState, type TeamLineup,
} from '../../src/franchise';
import { newGame, nextPlay, simTheirDrive } from '../../src/game';

const F = generateFranchise(5);
const [T0, T1] = [F.league.teams[0]!.id, F.league.teams[1]!.id];
const L0 = lineupOf(F, T0), L1 = lineupOf(F, T1);
const config = resolveConfig(DEFAULT_GAME_CONFIG);
const setup: PlaySetup = { seed: 9, down: 1, distance: 10, yardsToGoal: 70 };
const play = createPlay(config, setup);

describe('lineups', () => {
  it('follow the depth chart, with ratings on the engine scale', () => {
    const qb = F.players[F.depthCharts[T0]!.slots.QB[0]!]!;
    expect(L0.slots.QB[0]!.id).toBe(qb.id);
    expect(L0.slots.QB[0]!.ratings).toEqual(slotFit(F, qb.id, 'QB').engine);
    expect(L0.slots.QB[0]!.ratings).toEqual(toEngineRatings('QB', qb.ratings));
    expect(L0.pool).toHaveLength(53);
  });

  it('leave injured players out', () => {
    const id = F.depthCharts[T0]!.slots.QB[0]!;
    const hurt: FranchiseState = { ...F, players: { ...F.players, [id]: { ...F.players[id]!, injury: { kind: 'ankle_sprain', weeksOut: 2, year: 2027, week: 1 } } } };
    const l = lineupOf(hurt, T0);
    expect(l.slots.QB.map((p) => p.id)).not.toContain(id);
    expect(l.pool.map((p) => p.id)).not.toContain(id);
  });

  it('kickers come from the K and P slots', () => {
    const k = kickersOf(L0);
    expect(k.kicker.ratings).toEqual(L0.slots.K[0]!.ratings);
    expect(k.punter.ratings).toEqual(L0.slots.P[0]!.ratings);
    expect(kickersOf(emptyLineup('x'))).toEqual({ kicker: {}, punter: {} });
  });
});

describe('personnel per play', () => {
  const who = personnelFor(play, L0, L1);

  it('puts a different player on every one of the 22 spots', () => {
    expect(Object.keys(who).sort()).toEqual(play.disks.map((d) => d.id).sort());
    for (const side of ['offense', 'defense'] as const) {
      const ids = play.disks.filter((d) => d.side === side).map((d) => who[d.id]!.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('starters take their spots: QB, the line left to right, receivers by letter', () => {
    const byRole = (side: 'offense' | 'defense', role: string) => play.disks.filter((d) => d.side === side && d.role === role).sort((a, b) => a.pos.x - b.pos.x);
    expect(who[byRole('offense', 'QB')[0]!.id]!.id).toBe(L0.slots.QB[0]!.id);
    expect(byRole('offense', 'OL').map((d) => who[d.id]!.id)).toEqual(BRIDGE.offense.OL.map((s) => L0.slots[s][0]!.id));
    const rb = byRole('offense', 'RB')[0]!, te = byRole('offense', 'TE')[0]!;
    expect(who[rb.id]!.id).toBe(L0.slots.RB[0]!.id);
    expect(who[te.id]!.id).toBe(L0.slots.Y[0]!.id);
    expect(byRole('defense', 'DL').map((d) => who[d.id]!.position).every((p) => p === 'DE' || p === 'DT')).toBe(true);
    for (const d of byRole('defense', 'CB')) expect(who[d.id]!.position).toBe('CB');
  });

  it('fills every package (base, nickel, dime)', () => {
    for (const pkg of ['base43', 'nickel', 'dime']) {
      const c = resolveConfig(DEFAULT_GAME_CONFIG, { formation: { defensePackageId: pkg } });
      const p = createPlay(c, setup), w = personnelFor(p, L0, L1);
      expect(Object.keys(w)).toHaveLength(p.disks.length);
    }
  });

  it('a lineup that runs out of a position falls back to the nearest one', () => {
    const thin: TeamLineup = { ...L0, slots: { ...L0.slots, CB1: [], CB2: [], NB: [] }, pool: L0.pool.filter((p) => p.position !== 'CB') };
    const w = personnelFor(play, L1, thin);
    for (const d of play.disks.filter((x) => x.role === 'CB')) expect(['S', 'CB']).toContain(w[d.id]!.position);
  });

  it('withPersonnel writes ratings for every spot; an empty lineup leaves them neutral', () => {
    const p = withPersonnel(config, setup, L0, L1);
    expect(Object.keys(p.setup.ratings!)).toHaveLength(play.disks.length);
    expect(p.setup.ratings![play.disks[0]!.id]).toEqual(p.onField[play.disks[0]!.id]!.ratings);
    const none = withPersonnel(config, setup, emptyLineup('a'), emptyLineup('b'));
    expect(none.setup.ratings).toEqual({});
    expect(runPlay({ config, setup: none.setup, inputs: [{ tick: 1, input: { type: 'snap' } }], log: false }).state.result)
      .toEqual(runPlay({ config, setup, inputs: [{ tick: 1, input: { type: 'snap' } }], log: false }).state.result);
  });

  it('names and numbers for the HUD', () => {
    const p = L0.slots.X[0]!;
    expect(shortName(p)).toBe(`#${p.jersey} ${p.firstName[0]}. ${p.lastName}`);
    expect(jerseysOf(who)[play.disks[0]!.id]).toBe(who[play.disks[0]!.id]!.jersey);
    const [o, d] = [play.disks.find((x) => x.role === 'WR')!.id, play.disks.find((x) => x.role === 'LB')!.id];
    expect(creditLine({ outcome: 'catch', targetId: o, winnerId: o, tacklerId: d }, who)).toBe(`Caught by ${shortName(who[o]!)}, stopped by ${shortName(who[d]!)}`);
    expect(creditLine({ outcome: 'interception', targetId: o, winnerId: d, tacklerId: null }, who)).toBe(`Picked by ${shortName(who[d]!)}`);
    expect(creditLine({ kind: 'run', outcome: 'touchdown', targetId: o, winnerId: o, tacklerId: d }, who)).toBe(`Carried by ${shortName(who[o]!)}, stopped by ${shortName(who[d]!)}`);
    expect(creditLine({ outcome: 'incomplete', targetId: null, winnerId: null, tacklerId: null }, who)).toBe('');
  });
});

describe('a game with franchise rosters', () => {
  it('match lineups: franchise teams get rosters, others play neutral, none means quick play', () => {
    const m = matchLineups(F, T0, 'my_custom_team')!;
    expect(m[0].pool.length).toBe(53);
    expect(m[1].pool).toEqual([]);
    expect(matchLineups(F, 'a', 'b')).toBeNull();
    expect(matchLineups(null, T0, T1)).toBeNull();
  });

  it('every snap uses the rosters, and a simmed drive is deterministic', () => {
    const lineups = matchLineups(F, T0, T1)!;
    const g = newGame(3, DEFAULT_GAME_CONFIG);
    const n = nextPlay(g, DEFAULT_GAME_CONFIG, null, lineups);
    expect(Object.keys(n.setup.ratings ?? {}).length).toBe(22);
    expect(n.onField['o0']!.position).toBe('QB');
    expect(nextPlay(g, DEFAULT_GAME_CONFIG).onField).toEqual({});
    const them = { ...g, series: { ...g.series, drive: { ...g.series.drive, offense: 1 as const } } };
    const a = simTheirDrive(them, DEFAULT_GAME_CONFIG, { drivesPerTeam: 4, maxPlaysPerDrive: 30 }, lineups);
    const b = simTheirDrive(them, DEFAULT_GAME_CONFIG, { drivesPerTeam: 4, maxPlaysPerDrive: 30 }, lineups);
    expect(a).toEqual(b);
    expect(a.records.length).toBeGreaterThan(0);
  });

  it('better players gain more: a stacked offence against a weak defence, and the reverse', () => {
    const shift = (l: TeamLineup, by: number): TeamLineup => {
      const s = (p: TeamLineup['pool'][number]) => ({ ...p, ratings: Object.fromEntries(Object.entries(p.ratings).map(([k, v]) => [k, Math.max(0, Math.min(100, v + by))])) as unknown as typeof p.ratings });
      const slots = Object.fromEntries(Object.entries(l.slots).map(([k, v]) => [k, v.map(s)])) as TeamLineup['slots'];
      return { ...l, slots, pool: l.pool.map(s) };
    };
    const yards = (off: TeamLineup, def: TeamLineup): number => {
      let total = 0;
      for (let i = 0; i < 80; i++) {
        const st: PlaySetup = { seed: 1000 + i, down: 1, distance: 10, yardsToGoal: 70 };
        const p = withPersonnel(config, st, off, def);
        const r = runPlay({ config, setup: p.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: config.plays.entries[i % config.plays.entries.length]!.id } }, { tick: 1, input: { type: 'snap' } }], log: false });
        total += r.state.result?.yards ?? 0;
      }
      return total / 80;
    };
    expect(yards(shift(L0, 25), shift(L1, -25))).toBeGreaterThan(yards(shift(L0, -25), shift(L1, 25)) + 2);
  }, 30000);
});
