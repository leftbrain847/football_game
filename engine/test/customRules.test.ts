import { describe, expect, it } from 'vitest';
import {
  applyPlay,
  conditionHolds,
  customRuleWords,
  matchCustomRule,
  playFacts,
  resolveConfig,
  ruleProblems,
  runPlay,
  startSeries,
  RULE_CONDITIONS,
  RULE_OUTCOMES,
  DEFAULT_GAME_CONFIG,
  deepMerge,
  type CustomRule,
  type DriveState,
  type GameConfig,
  type PlayFacts,
  type PlayState,
  type ResolvedConfig,
  type RuleCondition,
  type SeriesState,
  type SimEvent,
} from '../src';
import { fullConfig, SETUP } from './helpers';

const cfg = fullConfig();
const NONE: PlayFacts = {
  lateral: false, lateralCaught: false, droppedLateral: false, forwardPass: false, backwardPass: false, caughtBy: [], catchBehindLine: false,
  run: false, scramble: false, sack: false, brokenTackle: false, moves: [], movesBeat: [], incomplete: false, throwaway: false, fumble: false, fumbleLost: false,
  interception: false, touchdown: false, outOfBounds: false, gained: 3, carrier: 'WR', tackler: 'LB',
};
const DRIVE: DriveState = { offense: 0, down: 2, distance: 7, yardsToGoal: 60, spotX: 26.65, plays: 1 };

type Case = { c: RuleCondition; yes: [Partial<PlayFacts>, Partial<DriveState>?]; no: [Partial<PlayFacts>, Partial<DriveState>?] };
/** Per condition: facts and drive where it holds, and where it doesn't. */
const CASES: Record<string, Case> = {
  lateral: { c: { id: 'lateral' }, yes: [{ lateral: true }], no: [{}] },
  lateralCaught: { c: { id: 'lateralCaught' }, yes: [{ lateral: true, lateralCaught: true }], no: [{ lateral: true }] },
  forwardPass: { c: { id: 'forwardPass' }, yes: [{ forwardPass: true }], no: [{ backwardPass: true }] },
  backwardPass: { c: { id: 'backwardPass' }, yes: [{ backwardPass: true }], no: [{ forwardPass: true }] },
  catch: { c: { id: 'catch' }, yes: [{ caughtBy: ['WR'] }], no: [{ incomplete: true }] },
  catchBehindLine: { c: { id: 'catchBehindLine' }, yes: [{ caughtBy: ['RB'], catchBehindLine: true }], no: [{ caughtBy: ['RB'] }] },
  run: { c: { id: 'run' }, yes: [{ run: true }], no: [{ forwardPass: true }] },
  scramble: { c: { id: 'scramble' }, yes: [{ scramble: true }], no: [{}] },
  sack: { c: { id: 'sack' }, yes: [{ sack: true }], no: [{}] },
  brokenTackle: { c: { id: 'brokenTackle' }, yes: [{ brokenTackle: true }], no: [{}] },
  move: { c: { id: 'move', n: 4 }, yes: [{ moves: ['juke', 'truck'] }], no: [{ moves: ['juke'] }] },
  // The truck itself has to beat its man: one held, with a tackle broken some other way, is not it.
  moveBeat: { c: { id: 'moveBeat', n: 4 }, yes: [{ moves: ['truck'], movesBeat: ['truck'], brokenTackle: true }], no: [{ moves: ['truck', 'juke'], movesBeat: ['juke'], brokenTackle: true }] },
  groundBall: { c: { id: 'groundBall' }, yes: [{ droppedLateral: true }], no: [{ lateral: true, lateralCaught: true }] },
  incomplete: { c: { id: 'incomplete' }, yes: [{ incomplete: true }], no: [{ caughtBy: ['WR'] }] },
  droppedLateral: { c: { id: 'droppedLateral' }, yes: [{ droppedLateral: true }], no: [{ lateral: true }] },
  fumble: { c: { id: 'fumble' }, yes: [{ fumble: true }], no: [{}] },
  fumbleLost: { c: { id: 'fumbleLost' }, yes: [{ fumble: true, fumbleLost: true }], no: [{ fumble: true }] },
  interception: { c: { id: 'interception' }, yes: [{ interception: true }], no: [{ incomplete: true }] },
  touchdown: { c: { id: 'touchdown' }, yes: [{ touchdown: true }], no: [{}] },
  outOfBounds: { c: { id: 'outOfBounds' }, yes: [{ outOfBounds: true }], no: [{}] },
  lossOfYards: { c: { id: 'lossOfYards' }, yes: [{ gained: -2 }], no: [{ gained: 0 }] },
  gainAtLeast: { c: { id: 'gainAtLeast', n: 15 }, yes: [{ gained: 15 }], no: [{ gained: 14 }] },
  firstDownGained: { c: { id: 'firstDownGained' }, yes: [{ gained: 7 }], no: [{ gained: 6 }] },
  down: { c: { id: 'down', n: 3 }, yes: [{}, { down: 3 }], no: [{}, { down: 2 }] },
  distanceAtLeast: { c: { id: 'distanceAtLeast', n: 10 }, yes: [{}, { distance: 12 }], no: [{}, { distance: 9 }] },
  redZone: { c: { id: 'redZone' }, yes: [{}, { yardsToGoal: 20 }], no: [{}, { yardsToGoal: 21 }] },
  ownHalf: { c: { id: 'ownHalf' }, yes: [{}, { yardsToGoal: 75 }], no: [{}, { yardsToGoal: 50 }] },
  goalToGo: { c: { id: 'goalToGo' }, yes: [{}, { distance: 6, yardsToGoal: 6 }], no: [{}, { distance: 6, yardsToGoal: 16 }] },
  carrierIs: { c: { id: 'carrierIs', role: 'OL' }, yes: [{ carrier: 'OL' }], no: [{ carrier: 'RB' }] },
  caughtBy: { c: { id: 'caughtBy', role: 'TE' }, yes: [{ caughtBy: ['TE'] }], no: [{ caughtBy: ['WR'] }] },
  tackledBy: { c: { id: 'tackledBy', role: 'CB' }, yes: [{ tackler: 'CB' }], no: [{ tackler: 'S' }] },
};

describe('house-rule conditions: one case per catalogue entry', () => {
  it('every catalogue condition has a case here', () => expect(Object.keys(CASES).sort()).toEqual(RULE_CONDITIONS.map((c) => c.id).sort()));
  for (const spec of RULE_CONDITIONS) {
    it(`${spec.id}: holds when it happened, not when it didn't`, () => {
      const k = CASES[spec.id]!;
      expect(conditionHolds(k.c, { ...NONE, ...k.yes[0] }, { ...DRIVE, ...k.yes[1] })).toBe(true);
      expect(conditionHolds(k.c, { ...NONE, ...k.no[0] }, { ...DRIVE, ...k.no[1] })).toBe(false);
    });
  }
});

type Snap = PlayState & { all: SimEvent[] };
/** A snap with every event it emitted (a finished state keeps only its last tick's). */
const snapOf = (c: ResolvedConfig, playId: string, seed: number, setup = SETUP): Snap => {
  const all: SimEvent[] = [];
  const r = runPlay({ config: c, setup: { ...setup, seed }, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { all.push(...s.events); return []; }, log: false });
  return { ...r.state, all: [...all, ...r.state.events] };
};

const withRules = (list: CustomRule[], extra: object = {}): ResolvedConfig => resolveConfig(deepMerge<GameConfig>(DEFAULT_GAME_CONFIG, { customRules: { list }, ...extra }));

describe('playFacts reads real snaps', () => {
  it("matches each play's own result", () => {
    for (let seed = 1; seed <= 12; seed++) {
      for (const id of ['slants', 'smash', 'power', 'draw']) {
        const p = snapOf(cfg, id, seed);
        const f = playFacts(p, cfg, p.all);
        expect(f.run).toBe(p.call.type === 'run');
        expect(f.interception).toBe(p.result!.kind === 'defenderWins');
        expect(f.sack).toBe(p.result!.kind === 'sack');
        if (p.result!.kind === 'receiverWins') expect(f.caughtBy.length).toBeGreaterThan(0);
        if (f.run) expect(f.forwardPass || f.caughtBy.length > 0).toBe(false);
      }
    }
  });

  it('a screen caught behind the line is a forward pass (forward from the passer, not from the line)', () => {
    // Real snaps: the back's flat on smash and slants is often thrown and caught behind the line of scrimmage.
    let screens = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (const id of ['smash', 'slants', 'curlFlat']) {
        const p = snapOf(cfg, id, seed);
        const t = p.all.find((e): e is Extract<SimEvent, { type: 'throw' }> => e.type === 'throw');
        if (!t || t.target.y >= p.losY || !p.all.some((e) => e.type === 'catch' && e.yards < 0)) continue;
        screens++;
        const f = playFacts(p, cfg, p.all);
        expect(f.catchBehindLine).toBe(true);
        expect(f.forwardPass).toBe(true);
        expect(f.backwardPass).toBe(false);
      }
    }
    expect(screens).toBeGreaterThan(0);
    // The same play's facts with the throw moved: behind the line but ahead of the passer is forward; level with or
    // behind him is backward.
    const p = snapOf(cfg, 'smash', 1);
    const qbY = p.disks.find((d) => d.role === 'QB')!.pos.y;
    const throwAt = (y: number): SimEvent[] => [{ type: 'throw', receiverId: 'RB', timeMs: 900, target: { x: 30, y }, arriveMs: 1300, style: 'touch' }];
    expect(qbY).toBeLessThan(p.losY);
    expect(playFacts(p, cfg, throwAt((qbY + p.losY) / 2))).toMatchObject({ forwardPass: true, backwardPass: false });
    expect(playFacts(p, cfg, throwAt(qbY - 1))).toMatchObject({ forwardPass: false, backwardPass: true });
    expect(playFacts(p, cfg, throwAt(qbY))).toMatchObject({ forwardPass: false, backwardPass: true });
  });
});

const ALWAYS: RuleCondition = { id: 'down', n: 1 };
const series0 = (c: ResolvedConfig): SeriesState => ({ ...startSeries(c), drive: { offense: 0, down: 1, distance: 10, yardsToGoal: 70, spotX: 26.65, plays: 0 } });
const setup70 = { ...SETUP, down: 1, distance: 10, yardsToGoal: 70 };

describe('house-rule outcomes: one case per catalogue entry', () => {
  const pass = (c: ResolvedConfig): Snap => {
    for (let seed = 1; seed < 80; seed++) {
      const p = snapOf(c, 'slants', seed, setup70);
      if (p.result!.kind === 'receiverWins' && p.result!.yards > 0 && p.result!.yards < 10) return p;
    }
    throw new Error('no short completion');
  };
  const run = (then: CustomRule['then']) => {
    const c = withRules([{ when: [ALWAYS], then }]);
    const p = pass(c), s = series0(c);
    return { c, p, s, out: applyPlay(s, p, c, p.all), std: applyPlay(s, p, cfg, p.all) };
  };
  const EXPECT: Record<string, (r: ReturnType<typeof run>) => void> = {
    incomplete: ({ out }) => expect(out.drive).toMatchObject({ offense: 0, down: 2, distance: 10, yardsToGoal: 70 }),
    deadBall: ({ out, std }) => expect(out.drive).toMatchObject({ offense: 0, down: 2, yardsToGoal: std.drive.yardsToGoal }),
    turnover: ({ out, std, c }) => { expect(out.drive.offense).toBe(1); expect(out.drive.yardsToGoal).toBe(c.sport.field.lengthYds - std.drive.yardsToGoal); },
    touchback: ({ out, c }) => expect(out.drive).toMatchObject({ offense: 1, yardsToGoal: c.sport.series.touchbackYardsToGoal }),
    touchdown: ({ out }) => { expect(out.score[0]).toBeGreaterThan(0); expect(out.last!.outcome).toBe('touchdown'); expect(out.drive.offense).toBe(1); },
    safety: ({ out, c }) => { expect(out.score[1]).toBe(c.sport.series.safetyPoints); expect(out.last!.outcome).toBe('safety'); },
    firstDown: ({ out, std }) => expect(out.drive).toMatchObject({ offense: 0, down: 1, yardsToGoal: std.drive.yardsToGoal }),
    replayDown: ({ out, s }) => { expect(out.drive).toMatchObject({ down: 1, distance: 10, yardsToGoal: 70 }); expect(out.plays).toBe(s.plays + 1); },
    penalty: ({ out }) => expect(out.drive).toMatchObject({ offense: 0, down: 1, distance: 15, yardsToGoal: 75 }),
    lossOfDown: ({ out, std }) => expect(out.drive).toMatchObject({ offense: 0, down: 2, yardsToGoal: std.drive.yardsToGoal }),
    offensePoints: ({ out, std }) => { expect(out.score).toEqual([std.score[0] + 1, std.score[1]]); expect(out.drive).toEqual(std.drive); },
    defensePoints: ({ out, std }) => { expect(out.score).toEqual([std.score[0], std.score[1] + 2]); expect(out.drive).toEqual(std.drive); },
  };
  it('every catalogue outcome has a case here', () => expect(Object.keys(EXPECT).sort()).toEqual(RULE_OUTCOMES.map((o) => o.id).sort()));
  for (const o of RULE_OUTCOMES) {
    it(o.id, () => {
      const r = run(o.id === 'penalty' ? { id: o.id, n: 5 } : { id: o.id });
      EXPECT[o.id]!(r);
      expect(r.out.last!.houseRule).toBe(0);
    });
  }
  it('a rule that does not match leaves the play as the standard game had it', () => {
    const c = withRules([{ when: [{ id: 'down', n: 4 }], then: { id: 'touchdown' } }]);
    const p = pass(c), s = series0(c);
    expect(applyPlay(s, p, c, p.all)).toEqual(applyPlay(s, p, cfg, p.all));
  });
  it('an off rule never fires; the first matching rule wins', () => {
    const c = withRules([{ when: [ALWAYS], then: { id: 'safety' }, off: true }, { when: [ALWAYS], then: { id: 'touchdown' } }, { when: [ALWAYS], then: { id: 'safety' } }]);
    const p = pass(c);
    expect(matchCustomRule(series0(c).drive, p, c, p.all)).toBe(c.customRules.list[1]);
  });
});

describe('a lateral that hits the ground is an incomplete pass (laterals in simmed games)', () => {
  it('AI carriers lateral only when the knob is on, and the rule then fires', () => {
    const rule: CustomRule = { when: [{ id: 'lateral' }], then: { id: 'incomplete' } };
    const off = withRules([rule]);
    const on = withRules([rule], { yac: { lateral: { aiChancePerTick: 0.3, aiMaxYds: 20 } } });
    let laterals = 0, fired = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const a = snapOf(off, 'slants', seed, setup70);
      expect(a.all.some((e) => e.type === 'lateral')).toBe(false);
      const b = snapOf(on, 'slants', seed, setup70);
      if (b.all.some((e) => e.type === 'lateral')) laterals++;
      if (matchCustomRule(series0(on).drive, b, on, b.all)) { fired++; expect(applyPlay(series0(on), b, on, b.all).drive).toMatchObject({ offense: 0, down: 2, yardsToGoal: 70 }); }
      for (const st of [a, b]) for (const d of st.disks) expect(Number.isFinite(d.pos.x) && Number.isFinite(d.pos.y)).toBe(true);
    }
    expect(laterals).toBeGreaterThan(0);
    expect(fired).toBeGreaterThan(0);
  });
  it('the standard game has no laterals knob turned on and no rules', () => {
    expect(DEFAULT_GAME_CONFIG.customRules.list).toEqual([]);
    expect(DEFAULT_GAME_CONFIG.yac.lateral.aiChancePerTick).toBe(0);
  });
});

describe('validation in plain words', () => {
  it('a sound rule has no problems and reads as a sentence', () => {
    const r: CustomRule = { when: [{ id: 'lateral' }, { id: 'groundBall' }], then: { id: 'incomplete' } };
    expect(ruleProblems(r, cfg)).toEqual([]);
    expect(customRuleWords(r)).toBe('When a lateral and the ball touches the ground: incomplete pass.');
  });
  it('says why a rule can never fire', () => {
    expect(ruleProblems({ when: [], then: { id: 'incomplete' } }, cfg)[0]).toMatch(/at least one/);
    expect(ruleProblems({ when: [{ id: 'run' }, { id: 'catch' }], then: { id: 'incomplete' } }, cfg).join()).toMatch(/never happen/);
    expect(ruleProblems({ when: [{ id: 'down', n: 5 }], then: { id: 'safety' } }, cfg).join()).toMatch(/no down 5/);
    expect(ruleProblems({ when: [{ id: 'nope' }], then: { id: 'what' } }, cfg)).toHaveLength(2);
  });
});
