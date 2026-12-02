import { describe, expect, it } from 'vitest';
import { advance, onField, START, youHaveIt, type FlowEvent, type Stage } from '../../src/game';

const run = (events: FlowEvent[], from: Stage = START) => events.reduce(advance, from);

describe('the flow', () => {
  it('pick team → opponent → call → line up → snap → play → result → next call', () => {
    const s = run([{ type: 'teamChosen' }, { type: 'opponentChosen', next: 'yours' }]);
    expect(s).toEqual({ kind: 'call' });
    expect(run([{ type: 'called' }], s)).toEqual({ kind: 'presnap' });
    expect(run([{ type: 'called' }, { type: 'snapped' }, { type: 'whistle' }], s)).toEqual({ kind: 'result' });
    expect(run([{ type: 'called' }, { type: 'snapped' }, { type: 'whistle' }, { type: 'continue', next: 'yours' }], s)).toEqual({ kind: 'call' });
  });

  it('a called play can be taken back before the snap, not after', () => {
    expect(run([{ type: 'recall' }], { kind: 'presnap' })).toEqual({ kind: 'call' });
    expect(run([{ type: 'recall' }], { kind: 'live' })).toEqual({ kind: 'live' });
  });

  it('their ball: call the defense, play each snap (line up, run, result), or sim the drive', () => {
    const theirs = run([{ type: 'continue', next: 'theirs' }], { kind: 'result' });
    expect(theirs).toEqual({ kind: 'theirs', step: 'call' });
    expect(run([{ type: 'snapped' }], theirs)).toEqual(theirs);
    const lined = run([{ type: 'called' }], theirs);
    expect(lined).toEqual({ kind: 'theirs', step: 'presnap' });
    expect(run([{ type: 'recall' }], lined)).toEqual(theirs);
    const one = run([{ type: 'snapped' }, { type: 'whistle' }], lined);
    expect(one).toEqual({ kind: 'theirs', step: 'result' });
    expect(run([{ type: 'continue', next: 'theirs' }], one)).toEqual({ kind: 'theirs', step: 'call' });
    expect(run([{ type: 'skipped', next: 'yours' }], theirs)).toEqual({ kind: 'call' });
    expect(run([{ type: 'continue', next: 'yours' }], one)).toEqual({ kind: 'call' });
    expect(run([{ type: 'skipped', next: 'yours' }], { kind: 'theirs', step: 'live' })).toEqual({ kind: 'call' });
  });

  it('the last possession ends the game; restart goes back to picking teams', () => {
    expect(run([{ type: 'continue', next: 'over' }], { kind: 'result' })).toEqual({ kind: 'final' });
    expect(run([{ type: 'skipped', next: 'over' }], { kind: 'theirs', step: 'presnap' })).toEqual({ kind: 'final' });
    expect(run([{ type: 'restart' }], { kind: 'final' })).toEqual(START);
  });

  it('events out of turn are ignored', () => {
    expect(run([{ type: 'snapped' }], { kind: 'call' })).toEqual({ kind: 'call' });
    expect(run([{ type: 'whistle' }], { kind: 'presnap' })).toEqual({ kind: 'presnap' });
    expect(run([{ type: 'called' }], START)).toEqual(START);
    expect(run([{ type: 'continue', next: 'yours' }], { kind: 'theirs', step: 'live' })).toEqual({ kind: 'theirs', step: 'live' });
  });

  it('who has it, and whether a play is on the field', () => {
    expect(youHaveIt({ kind: 'presnap' })).toBe(true);
    expect(youHaveIt({ kind: 'theirs', step: 'live' })).toBe(false);
    expect(onField({ kind: 'call' })).toBe(false);
    expect(onField({ kind: 'theirs', step: 'presnap' })).toBe(true);
    expect(onField({ kind: 'theirs', step: 'call' })).toBe(false);
  });
});
