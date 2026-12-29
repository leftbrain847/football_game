/**
 * The game screen driven by the league's stepper (src/game/league_game.ts, docs/decisions/one_game_loop.md): a game
 * watched and simmed on the screen is the game `playGame` plays. Driven here through the same calls the screen makes
 * (`next`, the row's `SnapPlayback` tick by tick with the presnap held for the snap, `whistle`, `sim`), every snap the
 * screen draws is its row's replay, and the result and play log are `playGame`'s, bit for bit.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COL, playJob, startJob, stateCheck, type GameResult } from '../../src/league';
import { LeagueGame, SnapPlayback } from '../../src/game/league_game';
import { parityGames, type ParityGame } from '../league/stepper_fixtures';

const games = parityGames();
const byName = (n: string): ParityGame => games.find((g) => g.name === n)!;
const ABBR = ['HOM', 'AWY'] as const;

/** Play a snap back as the screen's frame loop does: a tick at a time, held at the snap until `holdTicks` ticks pass. */
function playBack(p: SnapPlayback, holdTicks = 40): { final: ReturnType<SnapPlayback['next']>; held: number; ticks: number } {
  let final = p.first, held = 0, ticks = 0;
  for (let guard = 0; guard < 10000 && !p.done; guard++) {
    const s = p.next(held >= holdTicks);
    if (!s) { held++; continue; }
    final = s;
    ticks++;
  }
  return { final, held, ticks };
}

/** Watch a game to the end as the screen does; `simEvery`: Sim ▸▸ on every n-th step instead (sometimes mid-snap). */
function watch(g: ParityGame, simEvery = 0): { result: GameResult; shown: number; same: number; game: LeagueGame } {
  const lg = new LeagueGame(startJob(g.ctx, g.job), ABBR);
  let shown = 0, same = 0;
  for (let i = 0; i < 3000; i++) {
    if (simEvery && i % simEvery === simEvery - 1) { lg.sim(); continue; }
    const d = lg.next();
    if (d.kind === 'over') break;
    if (d.kind !== 'snap') continue;
    // Sim ▸▸ pressed while a snap is lined up: the snap's step stands, the drive sims on.
    if (simEvery && i % (simEvery * 3) === 1) { lg.sim(); continue; }
    const b = playBack(d.playback);
    shown++;
    const row = lg.view().log!.plays[d.snap.row]!;
    if (b.final && stateCheck(b.final) === row[COL.check] && b.final.tick === row[COL.ticks] && b.held > 0) same++;
    const w = lg.whistle();
    expect(w.record?.offense).toBe(d.snap.offense);
  }
  return { result: lg.finish(), shown, same, game: lg };
}

describe('a game watched on the screen is the league\'s game', () => {
  // 'adaptive 3' (was 'adaptive 2'): once defenses learn the offense's side (docs/decisions/side_tendency.md), the
  // fixture world's 'adaptive 2' game is 21 rows, 19 of them snaps shown.
  // 'adaptive 1' (was 'adaptive 0'): with contact physics on, 'adaptive 0' is 18 snaps; this one is 41.
  for (const name of ['standard 1', 'standard xfl + house rule', 'adaptive 1', 'adaptive 3']) {
    it(`${name}: every snap the screen draws is its row's replay; the result and log are playGame's`, () => {
      const g = byName(name), w = watch(g);
      expect(w.shown).toBeGreaterThanOrEqual(20);
      expect(w.same).toBe(w.shown);
      expect(JSON.stringify(w.result)).toBe(JSON.stringify(playJob(g.ctx, g.job)));
      // The screen's log has a line for every row the game wrote.
      expect(w.game.state().log.length).toBe(w.result.log!.plays.length);
    });
  }

  it('with Sim drive mixed in (some pressed mid-snap), still playGame; rotation and in-game injuries happen as in the sim', () => {
    const g = byName('adaptive injuries + rotation'), w = watch(g, 5), sim = playJob(g.ctx, g.job);
    expect(w.same).toBe(w.shown);
    expect(w.result.injuries.length).toBeGreaterThan(0);
    expect(w.result.injuries).toEqual(sim.injuries);
    expect(JSON.stringify(w.result)).toBe(JSON.stringify(sim));
  });

  it('the snap holds at tick 1 until the screen shows it, then plays out to the row\'s last state', () => {
    const g = byName('standard 2'), lg = new LeagueGame(startJob(g.ctx, g.job), ABBR);
    let d = lg.next();
    while (d.kind === 'banner') d = lg.next();
    if (d.kind !== 'snap') throw new Error('no snap');
    const p = d.playback;
    expect(p.first.tick).toBe(0);
    expect(p.next(false)!.tick).toBe(1);
    for (let i = 0; i < 50; i++) expect(p.next(false)).toBeNull();
    expect(p.next(true)!.tick).toBe(2);
    let last = p.first;
    for (let s = p.next(false); s; s = p.next(false)) last = s;
    expect(last).toBe(p.last);
    expect(last.phase).toBe('resolved');
  });

  it('Sim ▸▸ stops when the ball changes hands; its banner is the drive\'s; the HUD state is the run\'s', () => {
    const g = byName('standard full length'), lg = new LeagueGame(startJob(g.ctx, g.job), ABBR);
    const team = lg.view().series.drive.offense;
    const r = lg.sim();
    expect(r.records.length).toBeGreaterThan(0);
    expect(r.banner.headline.startsWith(`${ABBR[team]} drive: `)).toBe(true);
    const s = lg.state(), v = lg.view();
    expect(s.series.drive.offense === team && !s.over).toBe(false);
    expect(s.series).toBe(v.series);
    expect(s.box).toBe(v.box);
  });

  it('the seed and first possession are the run\'s; the players drawn are the men in the row', () => {
    const g = byName('adaptive 1'), run = startJob(g.ctx, g.job), lg = new LeagueGame(run, ABBR);
    expect(lg.seed).toBe(g.job.seed);
    expect(lg.state().seed).toBe(g.job.seed);
    const first = run.view().series.drive.offense;
    expect(lg.state().drives[first]).toBe(1);
    expect(lg.state().drives[first === 0 ? 1 : 0]).toBe(0);
    let d = lg.next();
    while (d.kind === 'banner') d = lg.next();
    if (d.kind !== 'snap') throw new Error('no snap');
    const ids = new Set(Object.values(d.snap.next.onField).map((p) => p.id));
    expect(Object.keys(d.snap.next.onField).length).toBe(22);
    expect(ids.size).toBe(22);
  });

  it('a run without its play log is refused', () => {
    const g = byName('standard 1');
    expect(() => new LeagueGame(startJob({ ...g.ctx, log: false }, g.job))).toThrow(/play log/);
  });
});

describe('the screen plays and watches a league game on the stepper', () => {
  // No DOM harness for screen.ts: these read its source for the wiring (the behaviour itself is the module above and
  // test/game/league_game_played.test.ts).
  const src = readFileSync('src/client/game/screen.ts', 'utf8');
  it('T takes over; the pause menu has Take over, and Sim ▸▸ in a league game; a watched league snap plays out first', () => {
    expect(src).toMatch(/if \(key === 't'\) takeOver\(\);/);
    // J, 2026-12-21: both are in the pause menu now; `menuButtons` offers Sim while watching a league game only
    // (test/game/hud_buttons.test.ts), and it goes to `leagueSim`.
    expect(src).toMatch(/takeOver, sim: \(\) => \(watching \? leagueSim\(\) : skipDrive\(\)\),/);
    expect(src).toContain("sim: s.at === 'theirsCall' && !watching ? W.simDrive : W.sim,");
    expect(src).toMatch(/const W = PAUSE_WORDS\.actions, s = menuState\(\);/);
    expect(src).toContain('menuButtons(s).map(make)');
    expect(src).toMatch(/if \(lg && lgPlay && whistledAt === null\) \{\s*lgTakeOver = true;/);
  });
  it('a watched league snap is drawn from its row\'s playback; a snap you play steps the engine with every input taken down', () => {
    expect(src).toMatch(/curr = played \?\? step\(curr, pending, cfg\(\)\);/);
    expect(src).toMatch(/if \(lg && !lgMine\) \{[^}]*played = lgPlay \? lgPlay\.next\(shown\) : null;\s*if \(!played\) return;/);
    expect(src).toMatch(/if \(lgMine && curr\.phase !== 'resolved'\) taken\.add\(curr\.tick, pending\);\s*curr = played \?\? step/);
  });
  it('your league snaps are lined up and taken by the stepper, with the screen\'s layers', () => {
    expect(src).toMatch(/lg\.lineUp\(\{ play: id, flip \}, leagueLayers\)/);
    expect(src).toMatch(/lg\.lineUp\(\{ defense: yourDefenseCall\(p, np\.setup, base, defSeed\(\)\) \}, leagueLayers\)/);
    expect(src).toMatch(/const leagueLayers: LayersFor = \(type, side\) => \[\.\.\.\(type \? \[difficultyLayer\(base, difficulty, axisOfPlay\(type\), side\)\] : \[\]\), \.\.\.paceLayers\(\), \.\.\.realismLayers\(\)\];/);
    expect(src).toMatch(/g\.playYours\(l, taken\.all, state, lgTry, lgPick\)/);
  });
});

describe('Sim pressed while a snap is being drawn', () => {
  it('ends with that snap\'s drive: when the snap ended it, nothing of the next drive is played', () => {
    let ended = 0;
    for (const g of games) for (const seat of [0, 1] as const) {
      const lg = new LeagueGame(startJob(g.ctx, g.job), ['YOU', 'THM'], seat);
      for (let i = 0; i < 400 && !lg.done; i++) {
        const d = lg.next();
        if (d.kind !== 'snap') continue;
        // The step is taken: was it the drive's last?
        if (lg.state().series.drive.offense === d.snap.offense) { lg.whistle(); continue; }
        const rows = lg.view().log!.plays.length, { banner } = lg.sim();
        expect(lg.view().log!.plays.length).toBe(rows);
        expect(banner.headline.startsWith(d.snap.offense === 0 ? 'YOU drive' : 'THM drive')).toBe(true);
        ended++;
      }
    }
    expect(ended).toBeGreaterThan(10);
  });
});
