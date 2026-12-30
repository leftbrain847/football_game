import { describe, expect, it } from 'vitest';
import {
  applyPlay,
  applyTwoPoint,
  conversionCall,
  createPlay,
  extraPoint,
  fieldGoal,
  fieldGoalDistance,
  fourthDownCall,
  kickChance,
  kickoff,
  newDrive,
  punt,
  runPlay,
  startSeries,
  twoPointSetup,
  type SeriesState,
} from '../src';
import { fullConfig } from './helpers';

const cfg = fullConfig();
/** Team 0 on offense: `down` and `distance` at `yardsToGoal`, score as given. */
function at(down: number, distance: number, yardsToGoal: number, score: [number, number] = [0, 0]): SeriesState {
  const s = startSeries(cfg);
  return { ...s, score, drive: { ...newDrive(0, yardsToGoal, cfg), down, distance } };
}

describe('field goals and extra points', () => {
  it('a kick is the yards to goal plus the end zone plus the snap', () => {
    expect(fieldGoalDistance(20, cfg)).toBe(20 + cfg.sport.field.endZoneYds + cfg.specialTeams.fieldGoal.snapYds);
  });

  it('make chance falls with distance (sure inside 30, a coin flip at `midYds`), and moves with the kicker', () => {
    const f = cfg.specialTeams.fieldGoal;
    expect(kickChance(25, cfg)).toBeGreaterThan(0.97);
    expect(kickChance(f.midYds, cfg)).toBeCloseTo(0.5);
    expect(kickChance(45, cfg)).toBeGreaterThan(kickChance(55, cfg));
    expect(kickChance(cfg.specialTeams.extraPoint.distanceYds, cfg)).toBeGreaterThan(0.93);
    // A big leg moves the 50% line out; a sure kicker makes more of the long ones he's favoured on.
    expect(kickChance(55, cfg, { ratings: { kickPower: 100 } })).toBeGreaterThan(kickChance(55, cfg));
    expect(kickChance(40, cfg, { ratings: { kickAccuracy: 100 } })).toBeGreaterThan(kickChance(40, cfg));
  });

  it('good: three points and the other team receives; a miss: they take over at the spot of the kick (never inside their 20); blocked: at the line', () => {
    const s = at(4, 8, 20);
    const good = fieldGoal(s, fullConfig({ specialTeams: { fieldGoal: { midYds: 999, blockChance: 0 } } }), 1);
    expect(good.kick).toMatchObject({ kind: 'fieldGoal', good: true, points: 3, scoredBy: 0 });
    expect(good.series.score).toEqual([3, 0]);
    expect(good.series.drive).toMatchObject({ offense: 1, down: 1, yardsToGoal: cfg.specialTeams.kickoff.touchbackYardsToGoal });
    const miss = fieldGoal(s, fullConfig({ specialTeams: { fieldGoal: { midYds: -999, blockChance: 0 } } }), 1);
    expect(miss.kick.good).toBe(false);
    expect(miss.series.drive).toMatchObject({ offense: 1, yardsToGoal: 100 - (20 + 7) });
    expect(fieldGoal(at(4, 3, 5), fullConfig({ specialTeams: { fieldGoal: { midYds: -999, blockChance: 0 } } }), 1).series.drive.yardsToGoal).toBe(80);
    const blocked = fieldGoal(s, fullConfig({ specialTeams: { fieldGoal: { blockChance: 1 } } }), 1);
    expect(blocked.kick.blocked).toBe(true);
    expect(blocked.series.drive).toMatchObject({ offense: 1, yardsToGoal: 80 });
  });

  it('an extra point goes to the team that just scored', () => {
    const scored = { ...at(1, 10, 75, [6, 0]), drive: newDrive(1, 75, cfg) };
    const x = extraPoint(scored, fullConfig({ specialTeams: { fieldGoal: { midYds: 999, blockChance: 0 } } }), 3);
    expect(x.series.score).toEqual([7, 0]);
    expect(x.series.drive.offense).toBe(1);
    expect(extraPoint(scored, fullConfig({ specialTeams: { fieldGoal: { blockChance: 1 } } }), 3).series.score).toEqual([6, 0]);
  });
});

describe('punts', () => {
  it('flips the field by about the gross distance less the return; same seed, same punt', () => {
    let net = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const p = punt(at(4, 8, 75), cfg, seed);
      expect(p.series.drive.offense).toBe(1);
      net += 75 - (100 - p.series.drive.yardsToGoal);
      expect(punt(at(4, 8, 75), cfg, seed)).toEqual(p);
    }
    expect(net / 200).toBeGreaterThan(35);
    expect(net / 200).toBeLessThan(46);
  });

  it('into the end zone is a touchback; downed deep, no return; blocked, they take over at the line', () => {
    const long = fullConfig({ specialTeams: { punt: { grossYds: 70, spreadYds: 0, blockChance: 0 } } });
    const tb = punt(at(4, 8, 45), long, 1);
    expect(tb.kick.touchback).toBe(true);
    expect(tb.series.drive.yardsToGoal).toBe(cfg.sport.series.touchbackYardsToGoal);
    const pinned = punt(at(4, 8, 45), fullConfig({ specialTeams: { punt: { grossYds: 38, spreadYds: 0, blockChance: 0, fairCatchChance: 0 } } }), 1);
    expect(pinned.kick.returnYds).toBe(0);
    expect(pinned.series.drive.yardsToGoal).toBe(93);
    const blocked = punt(at(4, 8, 60), fullConfig({ specialTeams: { punt: { blockChance: 1 } } }), 1);
    expect(blocked.kick.blocked).toBe(true);
    expect(blocked.series.drive).toMatchObject({ offense: 1, yardsToGoal: 40 });
  });

  it('a big leg punts further', () => {
    const avg = (power: number) => {
      let sum = 0;
      for (let seed = 1; seed <= 100; seed++) sum += punt(at(4, 8, 80), fullConfig({ specialTeams: { punt: { blockChance: 0 } } }), seed, { ratings: { kickPower: power } }).kick.distanceYds;
      return sum / 100;
    };
    expect(avg(95)).toBeGreaterThan(avg(20) + 4);
  });
});

describe('the fourth-down call', () => {
  it('goes for it on short yardage in the right part of the field, kicks in range, punts otherwise', () => {
    expect(fourthDownCall(at(3, 8, 75), cfg)).toBe('go');
    expect(fourthDownCall(at(4, 1, 50), cfg)).toBe('go');
    expect(fourthDownCall(at(4, 8, 70), cfg)).toBe('punt');
    expect(fourthDownCall(at(4, 6, 20), cfg)).toBe('fieldGoal');
    expect(fourthDownCall(at(4, 2, 40), cfg)).toBe('go');
    expect(fourthDownCall(at(4, 2, 2), cfg)).toBe('go');
    expect(fourthDownCall(at(4, 1, 85), cfg)).toBe('punt');
  });

  it('too close to punt and out of range: goes for it', () => {
    const noLeg = fullConfig({ specialTeams: { fieldGoal: { midYds: 30 } } });
    expect(fourthDownCall(at(4, 9, 30), noLeg)).toBe('go');
  });

  it('late and behind, it goes for it; a field goal only if it is enough', () => {
    const late = { secondsLeft: 60 };
    expect(fourthDownCall(at(4, 7, 70, [0, 10]), cfg, late)).toBe('go');
    expect(fourthDownCall(at(4, 7, 70, [0, 10]), cfg)).toBe('punt');
    expect(fourthDownCall(at(4, 7, 20, [0, 2]), cfg, late)).toBe('fieldGoal');
    expect(fourthDownCall(at(4, 7, 20, [0, 10]), cfg, late)).toBe('go');
  });

  it('behind in overtime it never gives the ball up without a chance to tie or win', () => {
    const ot = { secondsLeft: 500, overtime: true as const }, on = fullConfig({ specialTeams: { fourthDown: { overtimeLastBall: true } } });
    // Off.
    expect(fourthDownCall(at(4, 15, 70, [0, 7]), fullConfig({ specialTeams: { fourthDown: { overtimeLastBall: false } } }), ot)).toBe('punt');
    // The same downs with the clock alone: a punt, and a field goal that leaves it behind.
    expect(fourthDownCall(at(4, 15, 70, [0, 7]), cfg, { secondsLeft: 500 })).toBe('punt');
    expect(fourthDownCall(at(4, 15, 70, [0, 7]), on, ot)).toBe('go');
    expect(fourthDownCall(at(4, 15, 20, [0, 7]), on, ot)).toBe('go');
    // Three behind, the kick ties it; level, a punt loses nothing.
    expect(fourthDownCall(at(4, 15, 20, [0, 3]), on, ot)).toBe('fieldGoal');
    expect(fourthDownCall(at(4, 15, 70, [7, 7]), on, ot)).toBe('punt');
  });
});

describe('after a touchdown', () => {
  /** Team 0 just scored: `applyPlay` gave team 1 the ball. */
  const scored = (score: [number, number]): SeriesState => ({ ...at(1, 10, 75, score), drive: newDrive(1, 75, cfg) });

  it('the AI goes for two when the chart says so, late or with no clock; otherwise it kicks', () => {
    expect(conversionCall(scored([6, 8]), cfg)).toBe('two');
    expect(conversionCall(scored([6, 7]), cfg)).toBe('kick');
    expect(conversionCall(scored([6, 8]), cfg, { secondsLeft: 3000 })).toBe('kick');
    expect(conversionCall(scored([6, 8]), cfg, { secondsLeft: 300 })).toBe('two');
  });

  it('a two-point try is one snap from the 2; in the end zone it is worth two', () => {
    const s = scored([6, 0]);
    const setup = twoPointSetup(s, cfg, 5);
    expect(setup).toMatchObject({ yardsToGoal: 2, distance: 2 });
    const { state } = runPlay({ config: cfg, setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'insideZone' } }, { tick: 1, input: { type: 'snap' } }], log: false });
    const r = applyTwoPoint(s, state, cfg);
    const td = state.result!.outcome === cfg.sport.outcomeMapping.receiverWinsInGoal;
    expect(r.series.score).toEqual(td ? [8, 0] : [6, 0]);
    expect(r.kick).toMatchObject({ kind: 'twoPoint', good: td, team: 0 });
    expect(r.series.drive.offense).toBe(1);
  });
});

describe('kickoffs', () => {
  it('a touchback by default; a return mode spots the ball where the return ends', () => {
    const s = { ...startSeries(cfg), drive: newDrive(1, 50, cfg) };
    expect(kickoff(s, cfg, 1).series.drive).toMatchObject({ offense: 1, yardsToGoal: cfg.specialTeams.kickoff.touchbackYardsToGoal, down: 1 });
    const ret = fullConfig({ specialTeams: { kickoff: { mode: 'return', returnTdChance: 0 } } });
    for (let seed = 1; seed <= 30; seed++) {
      const k = kickoff(s, ret, seed);
      const start = 100 - k.series.drive.yardsToGoal;
      expect(start).toBeGreaterThanOrEqual(ret.specialTeams.kickoff.returnStartYds - ret.specialTeams.kickoff.spreadYds - 1e-9);
      expect(start).toBeLessThanOrEqual(ret.specialTeams.kickoff.returnStartYds + ret.specialTeams.kickoff.spreadYds + 1e-9);
    }
  });

  it('scrimmage plays still flow through `applyPlay` unchanged (a touchdown hands the ball over at the kickoff spot)', () => {
    const s = at(1, 10, 75);
    const play = createPlay(cfg, { seed: 1, down: 1, distance: 10, yardsToGoal: 75 });
    const done = { ...play, phase: 'resolved' as const, result: { kind: 'receiverWins' as const, outcome: 'touchdown', reason: 'touchdown' as const, points: 6, timeMs: 0, yards: 75, yacYards: 0, targetId: null, winnerId: null, tacklerId: null, odds: null, missYds: null } };
    expect(applyPlay(s, done, cfg).drive).toMatchObject({ offense: 1, yardsToGoal: cfg.sport.series.kickoffYardsToGoal });
  });
});
