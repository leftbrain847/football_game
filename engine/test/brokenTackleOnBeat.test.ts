import { describe, expect, it } from 'vitest';
import { diskParams, playFacts, step, type DeepPartial, type GameConfig, type MoveKind, type PlayState, type PlayerInput, type ResolvedConfig, type Stone } from '../src';
import { disk, feed, fullConfig, play, SETUP } from './helpers';

const CARRIER = 'o5';
const TACKLER = 'd8';

/** A run handed off to the back (o5). */
function handedOff(cfg: ResolvedConfig): PlayState {
  let s = feed(play(cfg, { ...SETUP, seed: 3, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  if (!s.yac) throw new Error('no handoff');
  return s;
}

/** The back running straight upfield at 7 yd/s, one tackler `gapYds` dead ahead coming at full speed (a hurdle is for a man coming in); everyone else out of the way. */
function oneOnOne(cfg: ResolvedConfig, gapYds: number): PlayState {
  const s = handedOff(cfg);
  const c = disk(s, CARRIER);
  const at = { x: 26, y: c.pos.y };
  const disks = s.disks.map((d): Stone => {
    if (d.id === CARRIER) return { ...d, pos: at, vel: { x: 0, y: 7 }, facing: Math.PI / 2, block: null };
    if (d.id === TACKLER) return { ...d, pos: { x: at.x, y: at.y + gapYds }, vel: { x: 0, y: -diskParams(cfg, d).maxSpeed }, block: null, stunUntilMs: null };
    return { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null };
  });
  return { ...s, disks, line: null };
}

const cfgWith = (over: DeepPartial<GameConfig> = {}) => fullConfig({ yac: { carrier: { control: 'player' } }, ...over });
/** A config where a timed move always beats the tackler. */
const sure = (kind: MoveKind) => cfgWith({ moves: { moves: { [kind]: { base: 1, minChance: 1, maxChance: 1 } } } });
const move = (kind: MoveKind, dir?: -1 | 1): PlayerInput => ({ type: 'move', move: kind, ...(dir ? { dir } : {}) });

describe('a move that beats its tackler also reports a broken tackle', () => {
  for (const kind of ['hurdle', 'juke'] as const) {
    it(`a winning ${kind} emits the move (beat) and one brokenTackle for that defender, in the same tick`, () => {
      const cfg = sure(kind);
      const after = step(oneOnOne(cfg, kind === 'juke' ? 5 : 4), [move(kind, 1)], cfg);
      const moves = after.events.filter((e) => e.type === 'move');
      expect(moves[0]).toMatchObject({ move: kind, outcome: 'beat', defenderId: TACKLER });
      const broke = after.events.filter((e) => e.type === 'brokenTackle' && e.defenderId === TACKLER);
      expect(broke).toEqual([{ type: 'brokenTackle', defenderId: TACKLER, timeMs: moves[0]!.timeMs }]);
      // A house rule can read it: the play's facts show the broken tackle and the move.
      const facts = playFacts(after, cfg, after.events);
      expect(facts.brokenTackle).toBe(true);
      expect(facts.moves).toContain(kind);
    });
  }

  it('a move that is held (not beaten) emits no brokenTackle', () => {
    const cfg = cfgWith({ moves: { moves: { hurdle: { base: 0, minChance: 0, maxChance: 0 } } } });
    const after = step(oneOnOne(cfg, 4), [move('hurdle', 1)], cfg);
    expect(after.events.filter((e) => e.type === 'move')[0]).toMatchObject({ outcome: 'held' });
    expect(after.events.some((e) => e.type === 'brokenTackle' && e.defenderId === TACKLER)).toBe(false);
  });

  it('a beaten tackler stays stunned as before (the existing carrier move behaviour is unchanged)', () => {
    const cfg = sure('hurdle');
    const after = step(oneOnOne(cfg, 4), [move('hurdle', 1)], cfg);
    expect(disk(after, TACKLER).stunUntilMs).toBeGreaterThan(after.timeMs);
  });
});
