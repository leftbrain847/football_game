/**
 * Sim drive in a quick game plays the same football as its played and watched snaps (J, 2026-12-26: every Next
 * gameplay feature works played, watched and simmed): each simmed snap runs under run realism's and Next gameplay's
 * layers, kept with its row so the log replays bit for bit. A shared-level game's simmed drive stays the plain game.
 */
import { describe, expect, it } from 'vitest';
import { resolveConfig, type DeepPartial, type LayeredConfig } from '../../engine/src';
import { DEFAULT_SCREEN, LiveLog, newGame, simTheirDrive, type GameState } from '../../src/game';
import { DEFAULT_NEXT_SETTINGS, NEXT_NONE, nextLayers } from '../../src/game/next';
import { COL, isKickRow, replayPlay, snapOf, stateCheck, type Warehouse } from '../../src/league';
import { base } from './difficulty_harness';
import { hooks, key, lineUp, stop, wait } from './tap_screen_harness';

type H = { game: () => GameState; stage: () => { kind: string }; theirBall: () => void; wh: () => Warehouse | null };
const h = () => hooks as unknown as H;
const layersOf = (wh: Warehouse, i: number): DeepPartial<LayeredConfig>[] => { const k = wh.plays[i]![COL.layer]!; return k >= 0 ? JSON.parse(wh.layers[k]!) : []; };
const replays = (wh: Warehouse, i: number): void => {
  const { state } = replayPlay(wh, i);
  expect(state.tick, `row ${i} ticks`).toBe(wh.plays[i]![COL.ticks]);
  expect(stateCheck(state), `row ${i} final state`).toBe(wh.plays[i]![COL.check]);
};

/** A quick game on the screen, their ball, Sim drive pressed: the log, and the rows of the simmed snaps. */
async function simmed(opts: Record<string, unknown>): Promise<{ wh: Warehouse; snaps: number[] }> {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
  localStorage.removeItem('football-game.next-gameplay.v1');
  await lineUp(390, 844, 'run', opts);
  h().theirBall();
  await wait(1500);
  expect(h().stage().kind).toBe('theirs');
  const before = h().wh()?.plays.length ?? 0;
  key('s');
  await wait(100);
  const wh = h().wh()!;
  const snaps = wh.plays.map((_, i) => i).filter((i) => i >= before && !isKickRow(wh.plays[i]!));
  expect(snaps.length).toBeGreaterThan(0);
  stop();
  return { wh, snaps };
}

describe('Sim drive in a quick game', () => {
  it('on the screen: every simmed snap is played with the features in force, and its row replays bit for bit', { timeout: 120_000 }, async () => {
    const { wh, snaps } = await simmed({});
    for (const i of snaps) {
      expect(snapOf(wh, i).config.next.tk.enabled, `row ${i} tackling`).toBe(true);
      expect(layersOf(wh, i).some((l) => l.next?.tk?.enabled), `row ${i} layer`).toBe(true);
      // Nobody plays a simmed snap: no pace layer, no inputs.
      expect(wh.plays[i]![COL.inputs]).toBe(0);
      replays(wh, i);
    }
  });
  it('a shared-level game: its simmed drive is the plain game, no layer on its rows', { timeout: 120_000 }, async () => {
    const { wh, snaps } = await simmed({ sharedScore: 'the Daily Drive' });
    for (const i of snaps) {
      expect(wh.plays[i]![COL.layer], `row ${i} layer`).toBe(-1);
      expect(snapOf(wh, i).config.next.tk.enabled).toBe(false);
      replays(wh, i);
    }
  });
});

describe('simTheirDrive', () => {
  const their = (seed: number): GameState => { const g = newGame(seed, base); return { ...g, series: { ...g.series, drive: { ...g.series.drive, offense: 1 } } }; };
  const run = (seed: number, layers?: readonly DeepPartial<LayeredConfig>[]) => {
    const g = their(seed), log = new LiveLog({ seed, home: 'HOME', away: 'AWAY', engine: [{}] });
    const r = layers ? simTheirDrive(g, base, DEFAULT_SCREEN.flow, null, log, null, null, null, layers) : simTheirDrive(g, base, DEFAULT_SCREEN.flow, null, log);
    return { ...r, wh: log.wh };
  };
  it('with layers: each snap runs under them, logs them and replays; they change the football', () => {
    const on = nextLayers(DEFAULT_NEXT_SETTINGS);
    expect(resolveConfig(base, ...on).next.tk.enabled).toBe(true);
    let differ = 0;
    for (const seed of [3, 5, 8, 13]) {
      const plain = run(seed), r = run(seed, on);
      expect(r.wh.plays.length).toBe(r.records.length);
      for (let i = 0; i < r.wh.plays.length; i++) {
        expect(layersOf(r.wh, i)).toEqual(on);
        expect(snapOf(r.wh, i).config.next.tk.enabled).toBe(true);
        replays(r.wh, i);
      }
      if (JSON.stringify(r.records) !== JSON.stringify(plain.records)) differ++;
    }
    expect(differ).toBeGreaterThan(0);
  });
  it('without them, or with none: the drive as it always was', () => {
    for (const seed of [3, 5]) {
      const plain = run(seed), none = run(seed, []);
      expect(JSON.stringify(none.game)).toBe(JSON.stringify(plain.game));
      expect(JSON.stringify(none.wh)).toBe(JSON.stringify(plain.wh));
      for (const r of plain.wh.plays) expect(r[COL.layer]).toBe(-1);
      // (A shared level's NEXT_NONE is not "no layers": it is switches turned off, which the screen never hands a shared sim.)
      expect(nextLayers(NEXT_NONE).length).toBeGreaterThan(0);
    }
  });
});
