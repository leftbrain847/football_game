/**
 * Flip play (src/game/flip.ts): your call run to the other side, through the one game loop (`LeagueGame.lineUp` with
 * `flip`, a layer on `SnapOverride.layers`) and the screen's own loop (`nextPlay`'s extra layers). A flipped snap's
 * offense stands on the other side of the ball, its row carries the flip in `dim_layer` and replays bit for bit; a
 * snap nobody flipped is the row it always was.
 */
import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, slotsOf, step, type PlayerInput, type PlayState, type SimEvent } from '../../engine/src';
import { COL, PLAY_KINDS, playJob, replayPlay, startJob, stateCheck } from '../../src/league';
import { isRefused, LeagueGame, TakenInputs, type YourLineup } from '../../src/game/league_game';
import { FLIP_PLAY, flippedConfig, flipLayers, flipOnEnter } from '../../src/game/flip';
import { readFileSync } from 'node:fs';
import { DEFAULT_SCREEN, LiveLog, finishPlay, newGame, nextPlay } from '../../src/game';
import { base } from './difficulty_harness';
import { parityGames, type ParityGame } from '../league/stepper_fixtures';
import { beforeEv } from '../../engine/test/before_ev';

const games = parityGames();
const byName = (n: string): ParityGame => games.find((g) => g.name === n)!;

/** The screen's frame loop on a lined-up snap: the call at once, a snap at tick 6, a throw away later; inputs taken down. */
function playLocally(l: YourLineup): { state: PlayState; taken: TakenInputs } {
  const cfg = l.snap.config, taken = new TakenInputs();
  taken.begin();
  const call: PlayerInput = { type: 'callPlay', playId: l.snap.playId };
  let curr = applyPresnapInputs(createPlay(cfg, l.snap.setup), [call], cfg).state;
  let pending: PlayerInput[] = [call];
  const script: Record<number, PlayerInput[]> = { 6: [{ type: 'snap' }], 18: [{ type: 'steer', x: -0.4, y: 1 }], 40: [{ type: 'throwAway' }] };
  for (let guard = 0; curr.phase !== 'resolved' && guard < 5000; guard++) {
    pending.push(...(script[curr.tick] ?? []));
    taken.add(curr.tick, pending);
    curr = step(curr, pending, cfg);
    pending = [];
  }
  return { state: curr, taken };
}

/** Each receiver's side of the ball (−1 left, +1 right), by id. */
const sides = (s: PlayState): Record<string, number> =>
  Object.fromEntries(s.disks.filter((d) => d.side === 'offense' && d.role !== 'QB' && d.role !== 'OL').map((d) => [d.id, Math.sign(d.pos.x - s.spotX)]));

describe('flip play through the one game loop', () => {
  // 'adaptive 3' (was 'adaptive 1'): once defenses learn the offense's side (docs/decisions/side_tendency.md), the
  // fixture world's 'adaptive 1' game ends before you get more than 3 flipped snaps.
  for (const name of ['standard 2', 'adaptive 3']) {
    it(`${name}: a flipped snap you play lines up mirrored, is logged with the flip, and replays bit for bit`, () => {
      const g = byName(name), lg = new LeagueGame(startJob(g.ctx, g.job));
      const ids = lg.view().base.plays.entries.map((p) => p.id);
      const flippedRows: number[] = [], plainRows: number[] = [];
      let k = 0;
      for (let i = 0; i < 3000 && !lg.done && k < 12; i++) {
        const pre = lg.upcoming();
        if (!pre || pre.kind !== 'snap' || pre.snap.offense !== 0) { lg.step(); continue; }
        const flip = k % 2 === 0;
        let l: ReturnType<LeagueGame['lineUp']> = null, plain: ReturnType<LeagueGame['lineUp']> = null;
        for (let t = 0; t < ids.length; t++) {
          l = lg.lineUp({ play: ids[(k + t) % ids.length]!, flip });
          plain = lg.lineUp({ play: ids[(k + t) % ids.length]! });
          if (l && !isRefused(l) && 'ov' in l) break;
        }
        if (!l || isRefused(l) || !('ov' in l) || !plain || isRefused(plain) || !('ov' in plain)) throw new Error('no snap lined up');
        k++;
        expect(l.snap.config.formation.mirror).toBe(flip);
        if (flip) {
          // Every man stands on the other side of the ball, and keeps his slot (so his route).
          const a = createPlay(plain.snap.config, plain.snap.setup), b = createPlay(l.snap.config, l.snap.setup);
          for (const [id, side] of Object.entries(sides(a))) if (side !== 0) expect(sides(b)[id], id).toBe(-side);
          expect(slotsOf(b)).toEqual(slotsOf(a));
          // The same players on the field, each receiver at his own spot (the line stays left to right: the left
          // tackle is still on the left; the defense lines up to what it sees).
          const who = (x: YourLineup): string[] => Object.values(x.snap.onField).map((p) => p.id).sort();
          expect(who(l)).toEqual(who(plain));
          for (const id of Object.keys(sides(a))) expect(l.snap.onField[id]?.id, id).toBe(plain.snap.onField[id]?.id);
          // The line's engine ids are reflected (o6, left unflipped, is the right end flipped), but the line is filled by
          // where each spot stands: the same player at each spot left to right (the left tackle still on the left).
          const line = (x: YourLineup, st: PlayState): (string | undefined)[] => st.disks.filter((d) => d.role === 'OL').sort((p, q) => p.pos.x - q.pos.x).map((d) => x.snap.onField[d.id]?.id);
          const olA = a.disks.filter((d) => d.role === 'OL').sort((p, q) => p.pos.x - q.pos.x).map((d) => d.id);
          const olB = b.disks.filter((d) => d.role === 'OL').sort((p, q) => p.pos.x - q.pos.x).map((d) => d.id);
          expect(olB).toEqual([...olA].reverse());
          expect(line(l, b)).toEqual(line(plain, a));
        } else expect(JSON.stringify(l.ov)).toBe(JSON.stringify(plain.ov));
        const local = playLocally(l);
        const scored = lg.yourTouchdown(l, local.state);
        const r = lg.playYours(l, local.taken.all, local.state, scored ? lg.tryOf(0) : undefined);
        if (isRefused(r)) throw new Error(r.refused);
        expect(r.matched).toBe(true);
        (flip ? flippedRows : plainRows).push(r.row!);
      }
      expect(flippedRows.length).toBeGreaterThan(3);
      const wh = lg.view().log!;
      const layerOf = (i: number): string => { const x = wh.plays[i]![COL.layer]!; return x >= 0 ? wh.layers[x]! : ''; };
      for (const i of flippedRows) expect(layerOf(i)).toContain('"mirror":true');
      for (const i of plainRows) expect(layerOf(i)).not.toContain('mirror');
      for (const i of wh.plays.keys()) {
        const row = wh.plays[i]!;
        if (!['scrimmage', 'twoPoint'].includes(PLAY_KINDS[row[COL.kind]!]!)) continue;
        const re = replayPlay(wh, i);
        expect(re.state.tick, `row ${i}`).toBe(row[COL.ticks]);
        expect(stateCheck(re.state), `row ${i}`).toBe(row[COL.check]);
        // Yours: mirrored exactly when you flipped. The rest: the AI's own side of the call (ai_flip.md), as logged.
        const ai = !flippedRows.includes(i) && !plainRows.includes(i) && layerOf(i).includes('"mirror":true');
        expect(re.state.mirror === true, `row ${i}`).toBe(flippedRows.includes(i) || ai);
      }
    });
  }

  it('lining up flipped and never playing it changes nothing: the game is playGame\'s', () => {
    const g = byName('adaptive 2'), lg = new LeagueGame(startJob(g.ctx, g.job));
    for (let i = 0; i < 3000 && !lg.done; i++) {
      lg.lineUp({ play: 'inside_zone', flip: true });
      lg.lineUp({ flip: true });
      lg.step();
    }
    expect(JSON.stringify(lg.finish())).toBe(JSON.stringify(playJob(g.ctx, g.job)));
  });

  // States its config (docs/decisions/switch_on_3.md): written against the engine before carriers chose by expected points and the move and tackle physics that came with it.
  it('a flip on their ball does nothing: it is your offense\'s call only', () => beforeEv(() => {
    const g = byName('standard 1'), lg = new LeagueGame(startJob(g.ctx, g.job));
    let l = lg.lineUp({});
    while (!l || isRefused(l) || !('ov' in l) || l.snap.offense !== 1) { lg.step(); l = lg.lineUp({}); }
    const f = lg.lineUp({ flip: true }) as YourLineup;
    expect(f.snap.config.formation.mirror).toBe(false);
    expect(JSON.stringify(f.ov)).toBe(JSON.stringify(l.ov));
  }));
});

describe('flip play on the screen\'s own loop', () => {
  it('the flip is one more extra layer: lined up mirrored, kept in the row, replayed bit for bit', () => {
    let game = newGame(7, base);
    const log = new LiveLog({ seed: 7, home: 'HOME', away: 'AWAY', engine: [{}] });
    const rows: { row: number; flip: boolean; state: PlayState }[] = [];
    for (let n = 0; n < 8 && !game.over; n++) {
      if (game.series.drive.offense !== 0) { game = { ...game, series: { ...game.series, drive: { ...game.series.drive, offense: 0 } } }; }
      const flip = n % 2 === 1, playId = base.plays.entries[n % base.plays.entries.length]!.id;
      const np = nextPlay(game, base, null, null, flipLayers(flip));
      expect(np.config.formation.mirror).toBe(flip);
      expect(np.layers?.includes(FLIP_PLAY)).toBe(flip);
      log.begin();
      let curr = applyPresnapInputs(createPlay(np.config, np.setup), [{ type: 'callPlay', playId }], np.config).state;
      let pending: PlayerInput[] = [{ type: 'callPlay', playId }];
      const events: SimEvent[] = [];
      for (let k = 0; curr.phase !== 'resolved' && k < 5000; k++) {
        if (k === 4) pending.push({ type: 'snap' });
        if (k === 30) pending.push({ type: 'throwAway' });
        log.inputs(curr.tick, pending);
        curr = step(curr, pending, np.config);
        pending = [];
        events.push(...curr.events);
      }
      const after = finishPlay(game, curr, playId, np.config, DEFAULT_SCREEN.flow, { events, onField: np.onField }).game;
      rows.push({ row: log.snap(game, np, playId, curr, events, after), flip, state: curr });
      game = after;
    }
    for (const r of rows) {
      const re = replayPlay(log.wh, r.row);
      expect(stateCheck(re.state)).toBe(stateCheck(r.state));
      expect(re.state.mirror === true).toBe(r.flip);
    }
  });

  it('the picker draws a flipped card from the same config each time (the engine\'s formation cache holds)', () => {
    const c = createPlay(flippedConfig(newGameConfig()), { seed: 1, down: 1, distance: 10, yardsToGoal: 60 });
    expect(c.mirror).toBe(true);
    const cfg = newGameConfig();
    expect(flippedConfig(cfg)).toBe(flippedConfig(cfg));
    expect(flippedConfig(flippedConfig(cfg))).toBe(flippedConfig(cfg));
  });
});

describe('a flip is for one snap: the next picker never opens flipped', () => {
  it('entering any stage drops the flip, except Change play back to the same snap\'s picker', () => {
    expect(flipOnEnter(true, false)).toBe(false);
    expect(flipOnEnter(true, true)).toBe(true);
    expect(flipOnEnter(false, true)).toBe(false);
    expect(flipOnEnter(false, false)).toBe(false);
  });

  it('the screen applies it on every stage it enters (new snap, watched snap, side change, staff kick), and at the whistle', () => {
    const src = readFileSync('src/client/game/screen.ts', 'utf8');
    // First thing in enter(), before the quarter card or any branch can return.
    expect(src).toMatch(/function enter\(s: Stage\): void \{\s*(\/\/[^\n]*\n\s*)*flip = flipOnEnter\(flip, recalled\);\s*recalled = false;\s*if \(quarterCardBefore\(s\)\) return;/);
    // Only Change play marks the next enter as the same snap.
    expect(src.match(/recalled = true;/g)?.length).toBe(1);
    expect(src).toMatch(/stage = advance\(stage, \{ type: 'recall' \}\);\s*recalled = true;\s*enter\(stage\);/);
    expect(src).toMatch(/const r = finishPlay\(curr\);[\s\S]{0,200}flip = false;/);
  });
});

let cfgMemo: ReturnType<typeof nextPlay>['config'] | null = null;
function newGameConfig(): ReturnType<typeof nextPlay>['config'] {
  return (cfgMemo ??= nextPlay(newGame(1, base), base).config);
}
