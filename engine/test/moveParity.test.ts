/**
 * One physics for a person and the computer (J, 2026-12-28: "a person's moves and the computer's stay identical for now.
 * Same odds, no bonus for a person"). Every move, sent both ways from the same moment: the same carrier and tackler, the
 * same contact and timing, the same draw. A person's goes in as his input; the computer's as the plan its chooser made
 * (`aiMoveTick`). The roll is the play's own, so over many seeds the same result every time is the same chance.
 * (No try through a blocker, for either: runBodies.test.ts.)
 */
import { describe, expect, it } from 'vitest';
import { AI_MOVE_KINDS, aiMoveSide, createPlay, DEFAULT_GAME_CONFIG, deepMerge, resolveConfig, step, threatOf, type DeepPartial, type GameConfig, type PlayState, type Ratings, type ResolvedConfig, type Stone } from '../src';

const configs = (layer: DeepPartial<GameConfig>): { person: ResolvedConfig; computer: ResolvedConfig } => {
  const of = (control: 'player' | 'auto'): ResolvedConfig => resolveConfig(deepMerge(deepMerge(DEFAULT_GAME_CONFIG, layer), { yac: { carrier: { control } } }));
  return { person: of('player'), computer: of('auto') };
};

/** A back at speed, one tackler `ahead` yards up the field and `across` to the side, coming at him; the same for both. */
function moment(cfg: ResolvedConfig, seed: number, ahead: number, across: number): PlayState {
  let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!, at = { x: 26, y: c.pos.y }, len = Math.hypot(across, ahead);
  const disks = s.disks.map((d): Stone =>
    d.id === c.id ? { ...d, pos: at, vel: { x: 0, y: 7.5 }, ratings: { ...d.ratings, agility: 70, elusiveness: 70, strength: 65, jumping: 80 } as Ratings }
      : d.id === 'd8' ? { ...d, role: 'S', pos: { x: at.x + across, y: at.y + ahead }, vel: { x: (-6 * across) / len, y: (-6 * ahead) / len }, block: null, stunUntilMs: null, ratings: { ...d.ratings, tackling: 45, awareness: 45 } as Ratings }
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null });
  return { ...s, disks, line: null, moves: undefined, aiMove: undefined };
}

const NEXT: DeepPartial<GameConfig> = { next: { bc: { enabled: true }, tk: { enabled: true }, st: { enabled: true } } };
const LAYERS: [string, DeepPartial<GameConfig>][] = [
  ['as shipped', {}],
  ['the contact physics on', { moves: { contact: { enabled: true }, ai: { ev: { enabled: true } } }, run: { bodies: { enabled: true } } }],
  ['all of it, with the next features', deepMerge(NEXT, { moves: { contact: { enabled: true }, ai: { ev: { enabled: true } } }, run: { bodies: { enabled: true } } } as DeepPartial<GameConfig>)],
];

describe('a person\'s move and the computer\'s are one move', () => {
  for (const [name, layer] of LAYERS) for (const kind of AI_MOVE_KINDS)
    it(`${kind}, ${name}: same man, same contact, same timing, same result`, () => {
      const { person, computer } = configs(layer);
      const seen = { beat: 0, held: 0, whiff: 0, clear: 0 };
      // Early, on time and late; square on and off to a side.
      for (const [ahead, across] of [[2.2, 0], [3.5, 0], [5, 0], [2.5, 2.5], [2, -3]] as const) for (let seed = 1; seed <= 40; seed++) {
        const s = moment(person, seed, ahead, across), threat = threatOf(s, person)!;
        expect(threatOf(s, computer)).toEqual(threat);
        const c = s.disks.find((d) => d.id === s.yac!.carrierId)!, t = s.disks.find((d) => d.id === threat.defenderId)!;
        const dir = aiMoveSide(kind, c, t, computer);
        const mine = step(s, [{ type: 'move', move: kind, ...(dir ? { dir } : {}) }], person);
        // His chooser has looked at this man already and made up his mind: this move, now.
        const his = step({ ...s, aiMove: { carrierId: c.id, seen: [t.id], plan: { defenderId: t.id, move: kind, fireAtMs: threat.contactMs } } }, [], computer);
        const of = (n: PlayState) => n.events.filter((e) => e.type === 'move' || (e.type === 'brokenTackle' && e.defenderId === t.id));
        const e = mine.events.find((x) => x.type === 'move');
        expect(e, `${ahead}/${across} seed ${seed}`).toMatchObject({ type: 'move', move: kind });
        expect(of(his), `${ahead}/${across} seed ${seed}`).toEqual(of(mine));
        // What it leaves behind is the same too: how long the man is out, how exposed the carrier is, his wind.
        expect(his.moves).toEqual(mine.moves);
        expect(his.disks.find((d) => d.id === t.id)!.stunUntilMs).toBe(mine.disks.find((d) => d.id === t.id)!.stunUntilMs);
        if (e?.type === 'move') seen[e.outcome]++;
      }
      // Both ends of the roll were seen, so the same result is the same chance and not a sure thing.
      expect(seen.beat).toBeGreaterThan(0);
      expect(seen.held).toBeGreaterThan(0);
    });
});
