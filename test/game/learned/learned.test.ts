/** The learned Oklahoma drill (src/game/learned/, docs/decisions/learned_matchups.md). */
import { describe, expect, it } from 'vitest';
import { step, type PlayerInput, type PlayState } from '../../../engine/src';
import { BACK_OPTIONS, decide, mirrorOf, openOptions, rollFor } from '../../../src/game/learned/brain';
import { drawPair, idsOf, lineUpRep, MATCHUP, matchupSetup, type Pair } from '../../../src/game/learned/matchup';
import { learnedConfig } from '../../../src/game/learned/mode';
import { packNet, unpackNet } from '../../../src/game/learned/net';
import { brainDriver, playRep, type Chooser } from '../../../src/game/learned/rep';
import { DEFAULT_LEARNED, LearnedSession, Practice, PRACTICE, readLearned, replayRep, trainedNets, type RepRecord, type Trained } from '../../../src/game/learned/session';
import trainedFile from '../../../src/game/learned/trained.json';

const cfg = learnedConfig(), trained = trainedFile as Trained, nets = trainedNets(trained);
const snapped = (seed: number, pair: Pair = drawPair(seed)): PlayState => step(lineUpRep(cfg, matchupSetup(cfg, seed, pair)), [{ type: 'snap' }], cfg);

/** A session's rep, `you` pressing what it is given. */
function play(S: LearnedSession, you: (s: PlayState, tick: number) => PlayerInput[] = () => []): PlayState {
  let s = snapped(S.seed, S.pair);
  for (let k = 0; k < 400 && s.phase !== 'resolved'; k++) s = step(s, S.inputs(s, s.phase === 'live' ? you(s, k) : []), cfg);
  return s;
}

describe('the matchup', () => {
  it('is one back and one tackler in the lane, every rating and body drawn on its own', () => {
    const s = snapped(1);
    expect(s.disks.filter((d) => d.side === 'defense').length).toBe(1);
    expect(s.yac?.carrierId).toBe(idsOf(s).back);
    const many = Array.from({ length: 300 }, (_, i) => drawPair(i));
    const w = many.map((p) => p.back.body.weightLb), e = many.map((p) => p.back.ratings.elusiveness!);
    expect(Math.min(...w)).toBeLessThan(MATCHUP.backBody.weightLb.lo + 10);
    expect(Math.max(...w)).toBeGreaterThan(MATCHUP.backBody.weightLb.hi - 10);
    // No types: a man's weight says nothing of his elusiveness.
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, mw = avg(w), me = avg(e);
    const r = avg(w.map((x, i) => (x - mw) * (e[i]! - me))) / Math.sqrt(avg(w.map((x) => (x - mw) ** 2)) * avg(e.map((x) => (x - me) ** 2)));
    expect(Math.abs(r)).toBeLessThan(0.15);
  });

  it('plays the same rep twice the same', () => {
    const run = () => playRep(cfg, 42, drawPair(42), { back: brainDriver(nets.back, cfg, 42), tackler: brainDriver(nets.tackler, cfg, 42) });
    const a = run(), b = run();
    expect(a.state).toEqual(b.state);
    expect(a.driver.traces.back.did).toEqual(b.driver.traces.back.did);
  });
});

describe('the brains', () => {
  it('only pick what is open', () => {
    for (let seed = 1; seed < 12; seed++) {
      let s = snapped(seed);
      for (let k = 0; k < 60 && s.phase === 'live'; k++) {
        if (s.yac) for (const side of ['back', 'tackler'] as const) expect(openOptions(s, cfg, side) & (1 << decide(nets[side], s, cfg, side, rollFor(seed, s.tick, side), null).option)).not.toBe(0);
        s = step(s, [{ type: 'steer', x: 0, y: 1 }], cfg);
      }
    }
  });

  it('see a rep and its mirror the same way', () => {
    const s = snapped(9);
    const W = MATCHUP.lane.widthYds;
    const flip: PlayState = { ...s, disks: s.disks.map((d) => ({ ...d, pos: { x: W - d.pos.x, y: d.pos.y }, vel: { x: -d.vel.x, y: d.vel.y } })) };
    const off = { ...s, disks: s.disks.map((d) => (d.side === 'defense' ? { ...d, pos: { x: d.pos.x + 1, y: d.pos.y } } : d)) };
    const offFlip = { ...flip, disks: flip.disks.map((d) => (d.side === 'defense' ? { ...d, pos: { x: d.pos.x - 1, y: d.pos.y } } : d)) };
    expect(mirrorOf(off)).toBe(-mirrorOf(offFlip));
    const a = decide(nets.back, off, cfg, 'back', 0.5, null).worth, b = decide(nets.back, offFlip, cfg, 'back', 0.5, null).worth;
    a.forEach((v, i) => { if (!Number.isNaN(v)) expect(b[i]).toBeCloseTo(v, 3); });
  });

  it('learned to use the body they have: a big back trucks small men, a quick one jukes big men', () => {
    const use = (b: { weightLb: number; strength: number; elusiveness: number; agility: number }, t: { weightLb: number; strength: number }) => {
      const n = { truck: 0, juke: 0 };
      for (let i = 0; i < 80; i++) {
        const p = drawPair(6000 + i);
        const pair: Pair = {
          back: { ratings: { ...p.back.ratings, strength: b.strength, elusiveness: b.elusiveness, agility: b.agility }, body: { ...p.back.body, weightLb: b.weightLb } },
          tackler: { ratings: { ...p.tackler.ratings, strength: t.strength }, body: { ...p.tackler.body, weightLb: t.weightLb } },
        };
        const tr = playRep(cfg, 6000 + i, pair, { back: brainDriver(nets.back, cfg, i), tackler: brainDriver(nets.tackler, cfg, i) }).driver.traces.back;
        for (let k = 0; k < tr.n; k++) { const m = BACK_OPTIONS[tr.did[k]!]!.move; if (m === 'truck' || m === 'juke') n[m]++; }
      }
      return n;
    };
    const big = use({ weightLb: 260, strength: 90, elusiveness: 25, agility: 25 }, { weightLb: 185, strength: 25 });
    const quick = use({ weightLb: 180, strength: 25, elusiveness: 90, agility: 90 }, { weightLb: 290, strength: 80 });
    expect(big.truck).toBeGreaterThan(big.juke);
    expect(quick.juke).toBeGreaterThan(quick.truck);
  }, 60_000);

  it('beat an untaught man on both sides', () => {
    const one: Chooser = () => 2, book: Chooser = () => 0;
    let taught = 0, plain = 0, held = 0;
    for (let i = 0; i < 150; i++) {
      const s = 7000 + i, p = drawPair(s), T = brainDriver(nets.tackler, cfg, s);
      taught += playRep(cfg, s, p, { back: brainDriver(nets.back, cfg, s), tackler: book }).yards;
      plain += playRep(cfg, s, p, { back: one, tackler: book }).yards;
      held += playRep(cfg, s, p, { back: one, tackler: T }).yards;
    }
    expect(taught).toBeGreaterThan(plain);
    expect(held / 150).toBeLessThan(6);
  }, 60_000);

  it('pack to text and back; a broken save is refused', () => {
    const p = packNet(nets.back), n = unpackNet(p)!;
    n.w.forEach((v, i) => expect(Math.abs(v - nets.back.w[i]!)).toBeLessThanOrEqual(p.scale));
    expect(unpackNet({ ...p, data: p.data.slice(8) })).toBeNull();
    expect(unpackNet({ ...p, data: '!!' })).toBeNull();
  });
});

describe('a session', () => {
  it('a rep you played replays exactly from what would be sent', () => {
    const S = new LearnedSession(cfg, trained, { ...DEFAULT_LEARNED, learn: { back: true, tackler: true } }, 5);
    S.begin();
    const s = play(S, (x, k) => (k % 7 === 0 ? [{ type: 'steer', x: 0.4, y: 0.9 }] : k === 22 ? [{ type: 'move', move: 'juke', dir: 1 }] : []));
    S.end(s);
    const r = JSON.parse(JSON.stringify(S.toSend())).reps[0] as RepRecord;
    expect(JSON.stringify(r).length).toBeLessThan(3000);
    const again = replayRep(cfg, r);
    expect(again.state.result).toEqual(s.result);
    expect(again.state.disks).toEqual(s.disks);
    expect(r.yards).toBe(s.result!.yards);
  });

  it('sends nothing when you only watched', () => {
    const S = new LearnedSession(cfg, trained, { ...DEFAULT_LEARNED, seat: 'watch' }, 5);
    S.begin();
    S.end(play(S));
    expect(S.toSend()).toBeNull();
  });

  it('a side with learning off never changes, and what is learned is only kept when it checks out better', () => {
    const S = new LearnedSession(cfg, trained, { ...DEFAULT_LEARNED, learn: { back: false, tackler: true } }, 5), C = { ...PRACTICE, most: 24, warm: 2, checkEvery: 12, checkReps: 4, passes: 3 };
    const P = new Practice(cfg, trained, null, 3, C);
    for (let i = 0; i < 2; i++) { S.begin(); P.saw(S.end(play(S)).traces, S.yours, S.settings.learn); P.run(() => false); }
    expect(P.practiced).toBeGreaterThan(0);
    expect(P.busy).toBe(false);
    expect(P.nets.back.w).toEqual(nets.back.w);
    expect(P.adopted.back).toBe(0);
    if (P.adopted.tackler === 0) expect(P.nets.tackler.w).toEqual(nets.tackler.w);
    else expect(P.nets.tackler.w).not.toEqual(nets.tackler.w);
    P.reset();
    expect(P.nets.tackler.w).toEqual(nets.tackler.w);
  }, 30_000);

  it('reads stored settings and brains safely', () => {
    expect(readLearned(null)).toEqual(DEFAULT_LEARNED);
    expect(readLearned({ seat: 'x', level: 'toString', learn: { back: 1 }, speed: 99 })).toEqual(DEFAULT_LEARNED);
    const bad = { trained: trained.version, back: { inputs: 1, hidden: 1, outputs: 1, scale: 1, data: '' }, tackler: null } as never;
    const S = new LearnedSession(cfg, trained, { ...DEFAULT_LEARNED }, 1, bad);
    expect(S.nets.back.w).toEqual(nets.back.w);
  });
});

