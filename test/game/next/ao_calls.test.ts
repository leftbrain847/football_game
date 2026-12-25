import { describe, expect, it } from 'vitest';
import { aoBook, DEFAULT_GAME_CONFIG, createPlay, resolveConfig, runPlay, type AoMan, type DefenseCall, type PlayState, type SimEvent } from '../../../engine/src';
import { DEFAULT_DEFENSE_CALLS, yourDefenseCall } from '../../../src/game/defense';
import { LiveLog } from '../../../src/game/live_log';
import { aoConfig, aoHistory, biteLayer, checkPlay, theirCheckOf, menOf, shapeOfProgram, smartPlay, staffBook, theirPlayOf, theirKicks } from '../../../src/game/next/ao_calls';
import { NEXT_AO } from '../../../src/game/next/ao';
import { DEFAULT_SCREEN } from '../../../src/game';
import { aiPlayOf, aiSnapOf, finishPlay, newGame, nextPlay, playSeed, simTheirDrive, theirCall, type AiPlay, type GameState, type Lineups, aiKick } from '../../../src/game/session';
import { staffCaller, type LiveStaff } from '../../../src/game/staff_calls';
import { generateFranchise, matchLineups } from '../../../src/franchise';
import { newAdaptState } from '../../../src/league/adapt/learn';
import { baseBook } from '../../../src/league/adapt/program';
import { COL, stateCheck } from '../../../src/league/playlog';
import { replayPlay } from '../../../src/league/replay';

const base = DEFAULT_GAME_CONFIG, F = DEFAULT_SCREEN.flow;

/** Their snaps with the feature on, as the screen runs them (its layer on the snap), your calls from `defense`; `n` of them. */
function play(seed: number, n: number, defense: (i: number) => string, staff: LiveStaff | null = null): { g: GameState; log: LiveLog; calls: string[]; checks: number[] } {
  let g = newGame(seed, base, true);
  const log = new LiveLog({ seed, home: 'a', away: 'b', engine: [] }), calls: string[] = [], checks: number[] = [];
  while (calls.length < n && !g.over) {
    if (g.series.drive.offense === 0) { g = { ...g, series: { ...g.series, plays: g.series.plays + 1, drive: { ...g.series.drive, offense: 1 } } }; continue; }
    const p = smartPlay(g, base, staff, log.wh), id = defense(calls.length);
    const call: DefenseCall = yourDefenseCall(DEFAULT_DEFENSE_CALLS.plays.find((x) => x.id === id)!, g.series.drive, base, playSeed(g));
    const np = nextPlay(g, base, call, null, [NEXT_AO.layer], false, staff ? { offense: p } : {}), events: SimEvent[] = [];
    log.begin();
    const r = runPlay({ config: np.config, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: p.playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s) => { events.push(...s.events); return []; }, log: false });
    const tape = [...events, ...r.state.events], done = finishPlay(g, r.state, p.playId, np.config, F, { events: tape, onField: {} });
    log.snap(g, np, p.playId, r.state, tape, done.game);
    calls.push(p.playId);
    checks.push(stateCheck(r.state));
    g = done.game;
  }
  return { g, log, calls, checks };
}

const f = generateFranchise(11), adapt = newAdaptState(f), them = f.league.teams[1]!.id;
const staffOf = (): LiveStaff => ({ staff: adapt.staffs[them]!, opponentMix: {} });

describe('smarter offense: your weak man', () => {
  const you = f.league.teams[0]!.id, lineups: Lineups = matchLineups(f, you, them), theirs = newGame(3, base, true);
  const g: GameState = { ...theirs, series: { ...theirs.series, plays: 12, drive: { ...theirs.series.drive, offense: 1 } } };
  /** Their receivers against your lineup, with every cornerback's speed, coverage and awareness set to `r`. */
  const men = (l: Lineups, r: number | null = null, call: DefenseCall | null = null): AoMan[] => {
    const np = nextPlay(g, base, call, l), ratings = { ...np.setup.ratings };
    if (r !== null) for (const d of createPlay(np.config, np.setup).disks) if (d.role === 'CB') ratings[d.id] = { ...ratings[d.id], speed: r, coverage: r, awareness: r };
    return menOf(np.config, { ...np.setup, ratings }, np.onField, aoConfig(base));
  };
  it('reads each receiver against the man he would draw; a weaker corner makes his man worth more', () => {
    const good = men(lineups, 90), bad = men(lineups, 10);
    expect(bad.map((m) => m.id)).toEqual(good.map((m) => m.id));
    expect(new Set(bad.map((m) => m.slot))).toEqual(new Set(['X', 'Z', 'Y', 'H', 'RB']));
    expect(bad.every((m, i) => m.weak >= good[i]!.weak && m.star === good[i]!.star)).toBe(true);
    expect(bad.filter((m, i) => m.weak > good[i]!.weak + 0.5).length).toBeGreaterThanOrEqual(2);
    // No rosters: spots for names, nobody better than anybody.
    expect(men(null).every((m) => m.star === 0 && m.weak === 0 && /^o\d+$/.test(m.id))).toBe(true);
  });
  it('is the same whatever coverage and blitz the snap was lined up in', () => {
    const call = nextPlay(g, base, null, lineups).call!, usual = men(lineups, 10);
    for (const coverage of ['man', 'cover3'] as const) for (const blitzers of [0, 1, 2]) expect(men(lineups, 10, { ...call, coverage, blitzers })).toEqual(usual);
  });
  it('names who each pass went to', () => {
    const { log } = play(21, 24, () => 'cover3'), h = aoHistory(log.wh, 1, base);
    expect(h.some((x) => x.target !== undefined)).toBe(true);
    expect(h.filter((x) => x.kind === 'run').every((x) => x.target === undefined)).toBe(true);
  });
});

describe('smarter offense: play action', () => {
  it('its snap carries the bite its runs earned, and replays; no other play carries anything', () => {
    let g = newGame(8, base, true);
    const log = new LiveLog({ seed: 8, home: 'a', away: 'b', engine: [] }), bites: number[] = [];
    for (const id of ['paBoot', 'outsideZone', 'outsideZone', 'outsideZone', 'paBoot']) {
      g = { ...g, series: { ...g.series, drive: { offense: 1, down: 1, distance: 10, yardsToGoal: 70, spotX: 26, plays: 1 } } };
      const layers = biteLayer(id, base, base, log.wh, 1), np = nextPlay(g, base, null, null, [NEXT_AO.layer, ...layers], true);
      expect(layers).toHaveLength(id === 'paBoot' ? 1 : 0);
      if (id === 'paBoot') bites.push(np.config.plays.biteMs); else expect(np.config.plays.biteMs).toBe(base.plays.biteMs);
      log.begin();
      const r = runPlay({ config: np.config, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'snap' } }], log: false }), done = finishPlay(g, r.state, id, np.config, F);
      const row = log.snap(g, np, id, r.state, r.state.events, done.game);
      expect(stateCheck(replayPlay(log.wh, row).state)).toBe(stateCheck(r.state));
      g = done.game;
    }
    expect(bites[0]).toBeLessThan(base.plays.biteMs);
    expect(bites[1]).toBeGreaterThan(bites[0]!);
  });
});

describe('smarter offense: the check at the line', () => {
  const at = (seed: number): GameState => { const g = newGame(seed, base, true); return { ...g, series: { ...g.series, plays: 9, drive: { ...g.series.drive, offense: 1 } } }; };
  const lined = (g: GameState, called: AiPlay, id: string, staff: LiveStaff | null): PlayState => {
    const call = yourDefenseCall(DEFAULT_DEFENSE_CALLS.plays.find((x) => x.id === id)!, g.series.drive, base, playSeed(g)), np = nextPlay(g, base, call, null, [], false, staff ? { offense: called } : {});
    return createPlay(np.config, np.setup);
  };
  it('a run against a run blitz becomes a pass about half the time; against anything else it stands', () => {
    for (const staff of [null, staffOf()]) {
      let runs = 0, checks = 0;
      for (let s = 1; s < 120; s++) {
        const g = at(s), called = smartPlay(g, base, staff, null), kind = called.entry?.program.kind ?? base.plays.entries.find((p) => p.id === called.playId)!.type;
        const seen = checkPlay(g, base, staff, null, null, called, lined(g, called, 'runBlitz', staff)), to = seen.play;
        expect(seen.saw).toBe(true);
        for (const id of ['cover3', 'zeroBlitz']) expect(checkPlay(g, base, staff, null, null, called, lined(g, called, id, staff))).toEqual({ saw: false, play: null });
        if (kind === 'pass') { expect(to).toBeNull(); continue; }
        runs++;
        if (!to) continue;
        checks++;
        expect(to.entry?.program.kind ?? base.plays.entries.find((p) => p.id === to.playId)!.type).toBe('pass');
        if (called.entry) expect(to.entry!.program.formation).toEqual(called.entry.program.formation);
      }
      expect(runs).toBeGreaterThan(20);
      expect(checks / runs).toBeGreaterThan(0.25);
      expect(checks / runs).toBeLessThan(0.75);
    }
  });
  it('checks to any pass in the book, as often as it means to', () => {
    const plays = aoBook(base.plays.entries, 10, base.offenseCaller, base.defenseCaller), got = new Map<string, number>(), want = new Map<string, number>();
    let checks = 0;
    for (let s = 1; s < 3000; s++) {
      const g = at(s), called = smartPlay(g, base, null, null);
      const to = base.plays.entries.find((p) => p.id === called.playId)!.type === 'run' ? checkPlay(g, base, null, null, null, called, lined(g, called, 'runBlitz', null)).play as ReturnType<typeof smartPlay> | null : null;
      if (!to) continue;
      checks++;
      got.set(to.playId, (got.get(to.playId) ?? 0) + 1);
      plays.forEach((p, i) => want.set(p.id, (want.get(p.id) ?? 0) + to.decision!.weights[i]!));
    }
    expect(checks).toBeGreaterThan(300);
    for (const p of plays) expect((got.get(p.id) ?? 0) / checks, p.id).toBeCloseTo((want.get(p.id) ?? 0) / checks, 1);
    expect(plays.filter((p) => p.kind === 'pass').every((p) => (got.get(p.id) ?? 0) > 0)).toBe(true);
  }, 60000);
  it.each([['on the script', 1], ['off it', 9]] as const)('once they have seen it, a changed defense gets a fresh call: the words tell you nothing about it (%s)', (_name, plays) => {
    const at2 = (s: number): GameState => { const g = at(s); return { ...g, series: { ...g.series, plays } }; };
    let runs = 0, n = 0, usual = 0;
    for (let s = 1; s < 4000; s++) {
      const g = at2(s), called = smartPlay(g, base, null, null), first = checkPlay(g, base, null, null, null, called, lined(g, called, 'runBlitz', null));
      expect(first.saw).toBe(true);
      if (!first.play) continue;
      // They checked, so it was a run. Changed after that, their call is a run no more often than any first call.
      n++;
      if (base.plays.entries.find((p) => p.id === smartPlay(g, base, null, null, null, 1).playId)!.type === 'run') runs++;
    }
    // Against the same fresh call when they had not checked.
    for (let s = 1; s < 4000; s++) if (base.plays.entries.find((p) => p.id === smartPlay(at2(s), base, null, null, null, 1).playId)!.type === 'run') usual++;
    expect(n).toBeGreaterThan(400);
    expect(Math.abs(runs / n - usual / 3999)).toBeLessThan(0.06);
  }, 60000);
  it('a checked snap replays bit for bit from the log', () => {
    let played = 0;
    for (const staff of [null, staffOf()]) for (let s = 1; s < 60 && played < (staff ? 6 : 3); s++) {
      const g = at(s), called = smartPlay(g, base, staff, null), to = checkPlay(g, base, staff, null, null, called, lined(g, called, 'runBlitz', staff)).play;
      if (!to) continue;
      const call = yourDefenseCall(DEFAULT_DEFENSE_CALLS.plays.find((x) => x.id === 'runBlitz')!, g.series.drive, base, playSeed(g)), np = nextPlay(g, base, call, null, [NEXT_AO.layer], false, staff ? { offense: to } : {});
      const log = new LiveLog({ seed: s, home: 'a', away: 'b', engine: [] }), r = runPlay({ config: np.config, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: to.playId } }, { tick: 1, input: { type: 'snap' } }], log: false });
      log.begin();
      const row = log.snap(g, np, to.playId, r.state, r.state.events, finishPlay(g, r.state, to.playId, np.config, F).game);
      expect(stateCheck(replayPlay(log.wh, row).state)).toBe(stateCheck(r.state));
      played++;
    }
    expect(played).toBe(6);
  });
  it('on the screen, only a call of its own is checked: not the usual caller\'s, not with the switch off, not on a try', () => {
    let checked = 0;
    const on = { on: true, off: [] };
    for (let s = 1; s < 60; s++) {
      const g = at(s), called = smartPlay(g, base, null, null), state = lined(g, called, 'runBlitz', null), look = theirCheckOf(on, g, base, null, null, null, called, state);
      expect(look).toEqual(checkPlay(g, base, null, null, null, called, state));
      if (!look!.play) continue;
      checked++;
      // The same play as the usual caller would hand it over, as when the switch goes on with the picker up.
      expect(theirCheckOf(on, g, base, null, null, null, { playId: called.playId }, state)).toBeNull();
      expect(theirCheckOf({ on: true, off: ['ao'] }, g, base, null, null, null, called, state)).toBeNull();
      expect(theirCheckOf(on, { ...g, try: { team: 'a' } } as unknown as GameState, base, null, null, null, called, state)).toBeNull();
    }
    expect(checked).toBeGreaterThan(3);
  });
  it('keeps a late lead on the ground', () => {
    const late = (s: number): GameState => { const g = at(s); return { ...g, series: { ...g.series, score: [0, 4] }, clock: { ...g.clock!, quarter: 4, secondsLeft: 60 } }; };
    for (let s = 1; s < 80; s++) { const g = late(s), called = smartPlay(g, base, null, null); expect(checkPlay(g, base, null, null, null, called, lined(g, called, 'runBlitz', null)).play).toBeNull(); }
  });
});

describe('smarter offense: kicks', () => {
  const OFF = { on: false, off: [] }, ON = { on: true, off: [] };
  const at = (down: number, distance: number, yardsToGoal: number, secondsLeft = 200, quarter = 1, score: [number, number] = [0, 0]): GameState => {
    const g = newGame(7, base, true);
    return { ...g, series: { ...g.series, score, drive: { ...g.series.drive, offense: 1, down, distance, yardsToGoal } }, clock: { ...g.clock!, quarter, secondsLeft } };
  };
  it('without a staff it punts and kicks by the league’s chart; off, it goes for it as before', () => {
    const kick = (g: GameState, next: typeof ON): string | undefined => aiKick(g, base, F, theirKicks(next, base, null))?.call;
    expect(kick(at(4, 12, 75), ON)).toBe('punt');
    expect(kick(at(4, 8, 15), ON)).toBe('fieldGoal');
    expect(kick(at(4, 1, 50), ON)).toBeUndefined();
    for (const g of [at(4, 12, 75), at(4, 8, 15), at(2, 8, 15, 4, 2)]) expect(kick(g, OFF)).toBeUndefined();
    const punted = aiKick(at(4, 12, 75), base, F, theirKicks(ON, base, null))!;
    expect(punted.game.series.drive.offense).toBe(0);
    expect(punted.record.headline).toMatch(/Punt/);
  });
  it('kicks on any down as the half runs out, only in range', () => {
    const kicks = theirKicks(ON, base, null);
    expect(aiKick(at(2, 8, 15, 5, 2), base, F, kicks)?.call).toBe('fieldGoal');
    expect(aiKick(at(2, 8, 75, 5, 2), base, F, kicks)).toBeNull();
    expect(aiKick(at(2, 8, 15, 60, 2), base, F, kicks)).toBeNull();
    expect(aiKick(at(1, 10, 20, 5, 4, [2, 0]), base, F, kicks)?.call).toBe('fieldGoal');
    expect(aiKick(at(1, 10, 20, 5, 4, [6, 0]), base, F, kicks)).toBeNull();
  });
  it('on the last down with seconds left: the points when they help, never a punt when behind', () => {
    const kick = (g: GameState): string | undefined => aiKick(g, base, F, theirKicks(ON, base, null))?.call;
    expect(kick(at(4, 1, 20, 3, 4))).toBe('fieldGoal');
    expect(kick(at(4, 1, 20, 3, 2))).toBe('fieldGoal');
    expect(kick(at(4, 1, 20, 200, 2))).toBeUndefined();
    expect(kick(at(4, 25, 60, 5, 4, [7, 0]))).toBeUndefined();
    expect(kick(at(4, 25, 60, 5, 4, [0, 7]))).toBe('punt');
    // Overtime, level: the kick that wins it.
    expect(kick(at(2, 8, 20, 4, 5))).toBe('fieldGoal');
  });
  it('with a staff, fourth down is still its staff’s', () => {
    const ai = staffCaller(staffOf()), g = at(4, 12, 75), cfg = resolveConfig(base);
    expect(theirKicks(OFF, base, ai)).toBe(ai);
    expect(theirKicks(ON, base, ai)!.fourth(g, cfg)).toBe(ai.fourth(g, cfg));
  });
});

describe('smarter offense on the game screen', () => {
  it('off, their calls are the usual caller’s, snap for snap; on, they change, but never on a try; Sim drive never uses it', () => {
    const { log } = play(17, 12, () => 'cover3'), staff = staffOf(), ai = staffCaller(staff), OFF = { on: false, off: [] }, PART = { on: true, off: ['ao'] }, ON = { on: true, off: [] };
    let changed = 0, tries = 0;
    for (let s = 1; s < 60; s++) {
      const g1 = newGame(s, base, true), g: GameState = { ...g1, series: { ...g1.series, plays: 12, drive: { ...g1.series.drive, offense: 1 } } };
      for (const [caller, st] of [[null, null], [ai, staff]] as const) {
        const usual = aiPlayOf(g, base, caller);
        for (const next of [OFF, PART]) expect(theirPlayOf(next, g, base, caller, st, log.wh)).toEqual(usual);
        if (theirPlayOf(ON, g, base, caller, st, log.wh).playId !== usual.playId) changed++;
        const t: GameState = { ...g, try: { team: 1, after: g.series, option: { points: 2, yardsToGoal: 2 } } };
        expect(theirPlayOf(ON, t, base, caller, st, log.wh)).toEqual(aiPlayOf(t, base, caller));
        tries++;
      }
    }
    expect(changed).toBeGreaterThan(30);
    expect(tries).toBe(118);
    expect(resolveConfig(base).next.ao.enabled).toBe(false);
    const g0 = newGame(5, base), g = { ...g0, series: { ...g0.series, drive: { ...g0.series.drive, offense: 1 as const } } };
    expect(simTheirDrive(g, base, F).records[0]!.playId).toBe(theirCall(g, base));
  });
  it('its layer changes nothing in a snap: only which play is called', () => {
    for (const id of ['insideZone', 'smash', 'paBoot']) {
      const g = newGame(11, base), run = (layers: Parameters<typeof nextPlay>[4]): number => {
        const np = nextPlay(g, base, null, null, layers, true);
        return stateCheck(runPlay({ config: np.config, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId: id } }, { tick: 1, input: { type: 'snap' } }], log: false }).state);
      };
      expect(run([NEXT_AO.layer])).toBe(run([]));
    }
  });
  it('reads its own finished snaps from the log, with the coverage you showed', () => {
    const { log, calls } = play(21, 14, (i) => (i % 2 ? 'cover1' : 'runBlitz')), h = aoHistory(log.wh, 1, base);
    expect(h.map((x) => x.id)).toEqual(calls);
    expect(h.map((x) => x.coverage)).toEqual(calls.map((_, i) => (i % 2 ? 'cover1' : 'runBlitz')));
    expect(aoHistory(log.wh, 0, base)).toEqual([]);
    expect(aoHistory(null, 1, base)).toEqual([]);
  });
  it('is fair: the call it makes is settled before yours, and only past snaps can change it', () => {
    // Two games alike until snap 10, then different calls from you: the same plays up to and including snap 10.
    const a = play(33, 11, () => 'cover3'), b = play(33, 11, (i) => (i < 10 ? 'cover3' : 'zeroBlitz'));
    expect(b.calls.slice(0, 11)).toEqual(a.calls.slice(0, 11));
  });
  it('every snap replays bit for bit from the log: engine plays and a staff’s book', () => {
    for (const staff of [null, staffOf()]) {
      const { log, checks } = play(44, 16, (i) => ['cover2', 'fireZone', 'twoMan'][i % 3]!, staff);
      expect(checks).toHaveLength(16);
      checks.forEach((c, i) => {
        expect(log.wh.plays[i]![COL.check]).toBe(c);
        expect(stateCheck(replayPlay(log.wh, i).state)).toBe(c);
      });
    }
  });
  it('calls from the staff’s own book, and a standard play keeps its row', () => {
    const s = staffOf(), { calls } = play(9, 12, () => 'quarters', s);
    expect(calls.every((id) => s.staff.book.some((e) => e.program.id === id))).toBe(true);
    expect(shapeOfProgram(baseBook().find((p) => p.id === 'base.mesh')!)).toMatchObject({ id: 'base.mesh', key: 'mesh', kind: 'pass', depth: 'medium' });
    expect(staffBook(s.staff, { down: 1, distance: 10, yardsToGoal: 70 }, base).reduce((x, p) => x + p.prior, 0)).toBeCloseTo(1, 6);
    // The usual path still works with the same staff.
    const g = newGame(9, base, true);
    expect(aiSnapOf(g, base, [null, null], null)).toEqual({});
  });
});
