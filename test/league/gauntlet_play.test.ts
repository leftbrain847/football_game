import { describe, expect, it } from 'vitest';
import { runPlay } from '../../engine/src';
import { finishPlay, newGame, nextPlay, theirCall } from '../../src/game/session';
import { PICK_ORDER, addAttempt, attemptSeed, dailyGauntlet, emptyGauntletHistory, endRun, newRun, recordRun, runState, shareText } from '../../src/league/gauntlet';
import { draftDone, emptyDraft, snapGame, snapResult, toggleDraft } from '../../src/league/gauntlet/play';

const g = dailyGauntlet('2026-12-07');
const of = (pos: string) => g.pool.filter((p) => p.pos === pos).map((p) => p.id);

describe('playing the Daily Gauntlet', () => {
  it('drafting by tapping: into the open place, off again, a third receiver replaces the first', () => {
    const [w1, w2, w3] = of('WR');
    let d = toggleDraft(g, emptyDraft(), of('QB')[0]!);
    expect(d[0]).toBe(of('QB')[0]);
    d = toggleDraft(g, toggleDraft(g, d, w1!), w2!);
    expect([d[1], d[2]]).toEqual([w1, w2]);
    d = toggleDraft(g, d, w3!);
    expect([d[1], d[2]]).toEqual([w2, w3]);
    d = toggleDraft(g, d, w2!);
    expect([d[1], d[2]]).toEqual(['', w3]);
    expect(draftDone(d)).toBe(false);
    d = [of('QB')[1]!, w1!, w2!, of('TE')[0]!, of('RB')[0]!];
    expect(draftDone(d)).toBe(true);
    expect(d.map((id) => g.pool.find((p) => p.id === id)!.pos)).toEqual([...PICK_ORDER]);
    expect(toggleDraft(g, d, 'nobody')).toBe(d);
  });

  it('a snap stage is a one-snap game from its spot with your five; the game ends after it', () => {
    const picks = [of('QB')[0]!, of('WR')[0]!, of('WR')[1]!, of('TE')[0]!, of('RB')[0]!];
    const stage = g.stages[0]!, { base, lineups, flow } = snapGame(g, stage, picks);
    expect(base.sport.series.startYardsToGoal).toBe(stage.spot!.yardsToGoal);
    expect(lineups![0].slots.QB[0]!.id).toBe(picks[0]);
    const game = newGame(attemptSeed(g, 0, 1), base);
    const n = nextPlay(game, base, null, lineups, [], true), playId = theirCall(game, base);
    expect(Object.values(n.onField).map((p) => p.id)).toContain(picks[0]);
    const r = runPlay({ config: n.config, setup: n.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], log: false });
    const done = finishPlay(game, r.state, playId, n.config, flow);
    expect(done.game.over).toBe(true);
    expect(snapResult(done.game.log).outcome).toBe(done.record.outcome);
    expect(() => snapGame(g, { ...stage, kind: 'season' }, picks)).toThrow();
  });

  it('reads a first down or touchdown as cleared, anything else (or nothing) as a miss', () => {
    expect(snapResult([{ offense: 0, outcome: 'firstDown', yards: 7.4 }])).toEqual({ cleared: true, outcome: 'firstDown', yards: 7 });
    expect(snapResult([{ offense: 0, outcome: 'touchdown', yards: 40 }]).cleared).toBe(true);
    expect(snapResult([{ offense: 0, outcome: 'continue', yards: 3 }]).cleared).toBe(false);
    expect(snapResult([{ offense: 0, outcome: 'interception', yards: 0 }]).cleared).toBe(false);
    expect(snapResult([]).cleared).toBe(false);
  });
});

describe('gauntlet polish (J, 2026-12-06)', () => {
  const picks = [of('QB')[0]!, of('WR')[0]!, of('WR')[1]!, of('TE')[0]!, of('RB')[0]!];
  it('"End this run" ends it where it stands: over, fallen on the stage up, recorded as the day\'s best', () => {
    const run = addAttempt(g, newRun(g, picks), { cleared: true, outcome: 'firstDown' });
    expect(runState(g, run).over).toBe(false);
    const st = runState(g, endRun(run));
    expect([st.over, st.won, st.cleared, st.fell]).toEqual([true, false, 1, 1]);
    expect(shareText(g, st)).toContain(`Stage 1 of ${g.stages.length}`);
    const rec = recordRun(emptyGauntletHistory(), g, endRun(run));
    expect(rec.best).toBe(true);
    expect(Object.values(rec.history.best)[0]!.depth).toBe(1);
  });
  it('a snap stage offers no Watch or Sim: the AI never plays your snap', () => {
    const stage = g.stages.find((s) => s.kind === 'snap')!;
    expect(snapGame(g, stage, picks).noWatch).toBe(true);
  });
});
