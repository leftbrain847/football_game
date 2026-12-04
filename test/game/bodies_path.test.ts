/**
 * Bodies on every game-screen path: when a team has a franchise roster, each snap the screen plays, defends, watches
 * or sims gives the engine every player's own height and weight (`nextPlay` → `withPersonnel` → `setup.bodies` →
 * `createPlay`), and the figures are drawn from exactly those bodies (`figureBodiesOf`). A heavier carrier changes the
 * engine's tackles on the screen's own path (same seeds, two weights), and the league sim plays its rosters' bodies too.
 *
 * Paths: franchise hub games and quick play / the Daily Drive (`matchLineups` of the franchise or the league's
 * generated rosters: the same function), your snaps (YOU_PLAY), defending, Watch, Sim drive (`simTheirPlay`), the
 * tutorial (no lineups, on purpose: its lessons are scripted against neutral players), and the league (`playGame`).
 */
import { describe, expect, it } from 'vitest';
import { createPlay, runPlay, callDefense, type PlayState, type SimEvent } from '../../engine/src';
import { figureBodiesOf, generateFranchise, matchLineups, type FranchiseState } from '../../src/franchise';
import { DEFAULT_SCREEN, newGame, nextPlay, simTheirDrive, type GameState, type Lineups } from '../../src/game';
import { generateLeague } from '../../src/teams';
import { playGame } from '../../src/league';
import { base } from './difficulty_harness';

const FLOW = { ...DEFAULT_SCREEN.flow, drivesPerTeam: 3 };
const fr = generateFranchise(7);
const [H, A] = fr.league.teams.map((t) => t.id) as [string, string];

const withBall = (seed: number, offense: 0 | 1): GameState => {
  const g = newGame(seed, base);
  return { ...g, series: { ...g.series, drive: { ...g.series.drive, offense, down: 1, distance: 10, yardsToGoal: 60 } } };
};

/** Every disk the engine creates for this snap carries the body of the player on its spot, and the figures get the same. */
function expectBodies(state: FranchiseState, lineups: Lineups, g: GameState, mode: 'play' | 'defend' | 'watch'): void {
  const yourCall = mode === 'defend' ? callDefense(nextPlay(g, base).setup, base, 3) : null;
  const np = nextPlay(g, base, yourCall, lineups, [], mode === 'watch');
  const disks = createPlay(np.config, np.setup).disks;
  expect(disks).toHaveLength(22);
  const figs = figureBodiesOf(np.setup, np.onField);
  for (const d of disks) {
    const p = state.players[np.onField[d.id]!.id]!;
    expect(d.body, `${mode} ${d.id}`).toEqual({ heightIn: p.heightIn, weightLb: p.weightLb });
    expect(figs[d.id]).toEqual({ heightIn: p.heightIn, weightLb: p.weightLb, position: p.position });
  }
}

describe('bodies reach the engine and the figures on every game-screen path', () => {
  it('franchise hub games: your snaps, defending and Watch', () => {
    const l = matchLineups(fr, H, A);
    for (const mode of ['play', 'watch'] as const) expectBodies(fr, l, withBall(11, 0), mode);
    for (const mode of ['defend', 'watch'] as const) expectBodies(fr, l, withBall(12, 1), mode);
  });

  it('quick play and the Daily Drive: the league\'s generated rosters (pick.ts / daily.ts leagueRosters)', () => {
    // leagueRosters(): generateFranchise(EDITOR.leagueSeed, { leagueSpec: generateLeague(EDITOR.leagueSeed) }); any seed's league plays the same way.
    const seed = 2026, league = generateFranchise(seed, { leagueSpec: generateLeague(seed) });
    const [h, a] = league.league.teams.map((t) => t.id) as [string, string];
    const l = matchLineups(league, h, a);
    expectBodies(league, l, withBall(21, 0), 'play');
    expectBodies(league, l, withBall(22, 1), 'defend');
  });

  it('a team without a roster stays neutral; the tutorial (no lineups) draws and plays everyone neutral', () => {
    const np = nextPlay(withBall(5, 0), base, null, null);
    expect(np.setup.bodies).toBeUndefined();
    expect(figureBodiesOf(np.setup, np.onField)).toEqual({});
    expect(createPlay(np.config, np.setup).disks.every((d) => d.body === undefined)).toBe(true);
    // One rostered team against a team without one: only the rostered side has bodies.
    const half = matchLineups(fr, H, 'nobody');
    const n2 = nextPlay(withBall(5, 0), base, null, half);
    const disks = createPlay(n2.config, n2.setup).disks;
    expect(disks.filter((d) => d.side === 'offense').every((d) => d.body)).toBe(true);
    expect(disks.filter((d) => d.side === 'defense').every((d) => !d.body)).toBe(true);
  });
});

/** The franchise with every running back and fullback on team `t` at `lb` pounds. */
function backsAt(state: FranchiseState, t: string, lb: number): FranchiseState {
  const players = { ...state.players };
  for (const id of state.rosters[t]!.active) if (players[id]!.position === 'RB') players[id] = { ...players[id]!, weightLb: lb };
  return { ...state, players };
}

/** Run plays: the yards where the carrier was tackled, tackles and broken tackles, on the screen's path (the AI's ball). */
function runs(state: FranchiseState, seeds: number): { yards: number; tackles: number; missed: number; fingerprint: string } {
  const lineups = matchLineups(state, A, H); // team 1 (H) has the ball: the AI's offense, as on Watch, Sim drive or when you defend
  const runIds = base.plays.entries.filter((p) => p.type === 'run').map((p) => p.id);
  let yards = 0, tackles = 0, missed = 0, fingerprint = '';
  for (let i = 0; i < seeds; i++) {
    const np = nextPlay(withBall(1000 + i, 1), base, null, lineups, [], true);
    const playId = runIds[i % runIds.length]!;
    const events: SimEvent[] = [];
    const r = runPlay({ config: np.config, setup: np.setup, inputs: [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 1, input: { type: 'snap' } }], inputsAt: (s: PlayState) => { events.push(...s.events); return []; }, log: false });
    events.push(...r.state.events);
    for (const e of events) {
      if (e.type === 'tackle') { tackles++; yards += e.yards; fingerprint += `${e.yards.toFixed(2)},`; }
      if (e.type === 'brokenTackle') missed++;
    }
  }
  return { yards, tackles, missed, fingerprint };
}

describe('a heavier carrier changes the engine\'s outcomes on the screen\'s path', () => {
  it('same seeds, 190 lb backs against 300 lb backs: the heavy back gains more and breaks more tackles', () => {
    const light = runs(backsAt(fr, H, 190), 120), heavy = runs(backsAt(fr, H, 300), 120);
    expect(heavy.fingerprint).not.toBe(light.fingerprint);
    expect(heavy.yards).toBeGreaterThan(light.yards);
    expect(heavy.missed + light.missed).toBeGreaterThan(0);
  });

  it('Sim drive plays the bodies too', () => {
    const a = simTheirDrive(withBall(77, 1), base, FLOW, matchLineups(backsAt(fr, H, 190), A, H));
    const b = simTheirDrive(withBall(77, 1), base, FLOW, matchLineups(backsAt(fr, H, 330), A, H));
    expect(JSON.stringify(b.records)).not.toBe(JSON.stringify(a.records));
  });
});

describe('the league sim plays its rosters\' bodies', () => {
  it('the same game with every player on one team 60 lb heavier comes out differently', () => {
    const heavy = { ...fr, players: { ...fr.players } };
    for (const id of fr.rosters[H]!.active) heavy.players[id] = { ...heavy.players[id]!, weightLb: heavy.players[id]!.weightLb + 60 };
    const a = playGame(fr, H, A, 99), b = playGame(heavy, H, A, 99);
    expect(JSON.stringify(b.box)).not.toBe(JSON.stringify(a.box));
  });
});
