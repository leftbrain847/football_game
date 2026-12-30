/** Carriers learn from their own moves (engine `moves.ai.ev.record`; docs/decisions/carrier_own_moves.md). */
import { describe, expect, it } from 'vitest';
import { addTendency, createPlay, DECISIONS, DEFAULT_GAME_CONFIG, evChoice, ownWins, resolveConfig, step, threatOf, type PlayState, type Stone, type Tendencies } from '../../engine/src';
import { aiMoveTick } from '../../engine/src/sim/aiMoves';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, playGame } from '../../src/league';
import { DEFAULT_SHARED_FILM, withLeagueFilm } from '../../src/league/shared_film';

const cfg = (enabled: boolean) => resolveConfig(DEFAULT_GAME_CONFIG, { moves: { ai: { ev: { record: { enabled } } } } } as never);
const ON = cfg(true), OFF = cfg(false);
const record = (kind: (typeof DECISIONS.moveWon)[number], tries: number, over: number): Tendencies => addTendency({}, 'moveWon', DECISIONS.moveWon.indexOf(kind), tries, Math.round(100 * tries * over));

/** A back at full speed with a linebacker closing on him, open field behind (as player_learning.test.ts sets it up). */
function contact(rec?: Tendencies): { s: PlayState; c: Stone; d: Stone } {
  let s = step(createPlay(ON, { seed: 3, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], ON);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], ON);
  const id = s.yac!.carrierId, y = s.disks.find((d) => d.id === id)!.pos.y;
  const disks = s.disks.map((d): Stone => d.id === id ? { ...d, pos: { x: 26, y }, vel: { x: 0, y: 7 }, body: { heightIn: 71, weightLb: 222 } }
    : d.id === 'd8' ? { ...d, role: 'LB', pos: { x: 26, y: y + 4 }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null, body: { heightIn: 74, weightLb: 240 } }
      : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null });
  s = { ...s, disks, line: null, moves: undefined, aiMove: undefined, ...(rec ? { tendencies: { [id]: rec } } : {}) } as PlayState;
  return { s, c: s.disks.find((d) => d.id === id)!, d: s.disks.find((d) => d.id === 'd8')! };
}
const choose = (rec: Tendencies | undefined, config = ON) => { const { s, c, d } = contact(rec); return evChoice(s, c, d, threatOf(s, config)!, config); };

describe('a back learns from his own moves', () => {
  it('trucks that keep beating men make him truck; trucks that keep failing are worth less to him', () => {
    const plain = choose(undefined), good = choose(record('truck', 200, 0.3)), bad = choose(record('truck', 200, -0.3)), career = choose(record('truck', 1000, 0.3));
    expect(plain.pick).not.toBe('truck');
    expect(good.ev.truck).toBeGreaterThan(plain.ev.truck);
    // The shipped weight is slow on purpose (250 tries of doubt, measured): a long career of it changes the choice.
    expect(career.pick).toBe('truck');
    expect(bad.ev.truck).toBeLessThan(plain.ev.truck);
    expect(good.ev.juke).toBe(plain.ev.juke);
  });

  it('a few tries move him a little, a career a lot; his record is of what was expected, so an ordinary one moves nothing', () => {
    expect(ownWins(record('truck', 4, 0.5), 'truck', 250)).toBeLessThan(0.05);
    expect(ownWins(record('truck', 400, 0.5), 'truck', 250)).toBeGreaterThan(0.3);
    expect(choose(record('truck', 400, 0)).ev).toEqual(choose(undefined).ev);
    expect(ownWins(undefined, 'truck', 250)).toBe(0);
  });

  it('what every back finds, a back who never tried it starts from; his own tries then move him off it', () => {
    const many = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`b${i}`, record('stiffArm', 100, -0.1)]));
    const players = { ...Object.fromEntries(Object.keys(many).map((id) => [id, 'RB'])), rookie: 'RB', good: 'RB', wr: 'WR' };
    const film = withLeagueFilm({ ...many, good: record('stiffArm', 250, 0.1) }, players, DEFAULT_SHARED_FILM);
    expect(ownWins(film.rookie, 'stiffArm', 250)).toBeCloseTo(-0.09, 2);
    expect(ownWins(film.good, 'stiffArm', 250)).toBeCloseTo(0.005, 2);
    expect(ownWins(film.wr, 'stiffArm', 250)).toBe(0);
  });

  it('with a drop-off set, a second juke in one carry is marked against the lower odds', () => {
    const again = resolveConfig(DEFAULT_GAME_CONFIG, { moves: { ai: { ev: { record: { enabled: true } } } }, next: { bc: { enabled: true, chain: { repeatFactor: 0.5, repeatFloor: 0.2 } } } } as never);
    const score = (uses: number): readonly [won: boolean, score: number] => {
      const { s, c } = contact(), threat = threatOf(s, again)!;
      const end = aiMoveTick({ ...s, bc: { carrierId: c.id, uses: uses ? { juke: uses } : {}, links: 0 }, aiMove: { carrierId: c.id, seen: ['d8'], plan: { defenderId: 'd8', move: 'juke', fireAtMs: threat.contactMs, won: 0.6 } } } as PlayState, again);
      const e = end.events.find((x) => x.type === 'move'), d = end.decisions!.find((x) => x[1] === 'moveWon')!;
      return [e?.type === 'move' && e.outcome === 'beat', d[3]!];
    };
    const [won1, first] = score(0), [won2, second] = score(1);
    expect(first).toBe(won1 ? 40 : -60);
    expect(second).toBe(won2 ? 70 : -30);
  });

  it('off, no record is read', () => {
    expect(choose(record('truck', 400, 0.5), OFF)).toEqual(choose(undefined, OFF));
  });

  it('his record changes his choice, never his odds: a win counts less the more it was expected', () => {
    expect(choose(record('truck', 200, 0.3)).given).toEqual(choose(undefined).given);
  });

  it('a league game writes each man\'s wins against what was expected, and only with it on', { timeout: 60_000 }, () => {
    const f = generateFranchise(2027), [a, b] = f.league.teams;
    const play = (enabled: boolean) => playGame(f, a!.id, b!.id, 11, { config: DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { moves: { ai: { ev: { record: { enabled } } } } } });
    const on = play(true), off = play(false);
    const rows = Object.values(on.learned ?? {}).flatMap((t) => (t.moveWon ? [t.moveWon] : []));
    expect(rows.length).toBeGreaterThan(3);
    for (const r of rows) for (let i = 0; i < r.length; i += 2) expect(Math.abs(r[i + 1] ?? 0)).toBeLessThanOrEqual(100 * r[i]!);
    expect(Object.values(off.learned ?? {}).some((t) => t.moveWon)).toBe(false);
    // Nobody had a record yet, so the game itself is the same one.
    expect(on.score).toEqual(off.score);
    expect(on.box).toEqual(off.box);
  });
});
