/** What the other team changed, end to end: a quarter of one run after another on the real game screen (./tap_screen_harness.ts), then its card. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dom, hooks, key, rec, start, wait } from './tap_screen_harness';
import { startJob } from '../../src/league';
import { DEFAULT_GAME_SCREEN } from '../../src/client/game/screen';
import type { GameState } from '../../src/game';
import type { QuarterTally } from '../../src/game/quarter_report';
import { standardGames } from '../league/stepper_fixtures';

vi.setConfig({ testTimeout: 90_000 });
type FakeEl = InstanceType<typeof dom.FakeElement>;
const all = (n: unknown): FakeEl[] => (n && typeof n === 'object' ? [n as FakeEl, ...((n as { children?: unknown[] }).children ?? []).flatMap(all)] : []);
const h = () => hooks as unknown as { stage(): { kind: string; step?: string }; report(): QuarterTally; kneel(): void; watch(): void; game(): GameState; theirBall(): void; holdSnap(): void };
beforeEach(() => {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
});

/** Your ball: the same run every time. Theirs: the first call on the card. Until the quarter's card is up. */
async function quarterOf(run: string): Promise<FakeEl[]> {
  await start({ clocked: true });
  for (let i = 0; i < 1500; i++) {
    const card = rec.controls.flatMap(all).find((e) => e.className === 'qr-card');
    if (card) return all(card);
    const s = h().stage();
    if (s.kind === 'call') { key('r'); key(run); await wait(50); }
    else if (s.kind === 'presnap') key(' ');
    else if (s.kind === 'theirs' && s.step === 'call') key('1');
    else if (s.kind === 'result' || (s.kind === 'theirs' && s.step === 'result')) key('Enter');
    await wait(200);
  }
  throw new Error('no quarter ended');
}

describe('the quarter report on the screen', () => {
  it('the same run all quarter: the card says what they changed because of it', async () => {
    const text = (await quarterOf('1')).map((e) => e.textContent), at = text.indexOf('Sat on the run');
    expect(text).toContain('What they changed because of you');
    expect(at).toBeGreaterThan(0);
    expect(text[at + 1]).toMatch(/^\d+ of \d+ snaps$/);
  });

  /** Snaps of yours in Q1 so far, and what they changed. */
  const q1 = () => ({ yours: h().report()[1]?.offense.snaps ?? 0, theirs: h().report()[1]?.defense.snaps ?? 0, they: h().report()[1]?.they });
  /** On to your next call, their snaps played on the way; false once the quarter is over. */
  async function yourCall(): Promise<boolean> {
    for (let i = 0; i < 300; i++) {
      const s = h().stage();
      if (rec.controls.flatMap(all).some((e) => e.className === 'qr-card') || h().report()[2]) return false;
      if (s.kind === 'call') return true;
      if (s.kind === 'theirs' && s.step === 'call') key('1');
      else if (s.kind === 'result' || (s.kind === 'theirs' && s.step === 'result')) key('Enter');
      await wait(200);
    }
    return false;
  }
  const hike = async () => { const n = q1().yours; key(' '); for (let i = 0; i < 400 && q1().yours === n; i++) await wait(100); expect(q1().yours).toBe(n + 1); };

  it.each(['a quick game', 'a league game'])('%s: a kneel after they have read you is a snap, not one of their answers', async (mode) => {
    const g = standardGames().find((x) => x.name === 'standard full length')!;
    let run: ReturnType<typeof startJob> | null = null;
    if (mode === 'a league game') { run = startJob(g.ctx, g.job); while (run.view().series.drive.offense !== 0) run.step(); }
    await start(run ? { clocked: true, run, lineups: run.view().lineups, leagueRules: true } : { clocked: true });
    let kneels = 0;
    // A run, then two kneels (fourth down is your staff's in a league game).
    for (let k = 0; k < 3 && (await yourCall()); k++) {
      const read = q1().they?.read ?? 0;
      expect(h().game().series.drive.down).toBeLessThan(4);
      if (k > 0) { h().kneel(); await wait(100); await hike(); kneels++; expect(q1().they?.read ?? 0).toBe(read); }
      else { key('r'); key('1'); await wait(100); await hike(); expect(q1().they!.read).toBe(read + 1); }
    }
    expect(kneels).toBe(2);
  });

  it('a play changed on your loaded box is told once, not again on a snap you only watched until you took over', async () => {
    const D = DEFAULT_GAME_SCREEN.defense, plays = [...D.plays].sort((a, b) => Number(b.id === 'runBlitz') - Number(a.id === 'runBlitz'));
    await start({ clocked: true, seed: 2, config: { ...DEFAULT_GAME_SCREEN, realPlayers: false, defense: { ...D, plays } } });
    h().theirBall();
    await wait(2500);
    rec.hints.length = 0;
    key('1');
    await wait(100);
    expect(rec.hints).toContain('They check the play');
    for (let i = 0; i < 200 && q1().theirs === 0; i++) await wait(100);
    expect(q1()).toMatchObject({ theirs: 1, they: { checked: 1 } });
    h().watch();
    const live = () => h().stage().kind === 'theirs' && h().stage().step === 'live' && (hooks.play().tick ?? 0) > 5;
    for (let i = 0; i < 400 && !live(); i++) await wait(50);
    expect(live()).toBe(true);
    key('t');
    for (let i = 0; i < 200 && q1().theirs === 1; i++) await wait(100);
    expect(q1().theirs).toBe(2);
    expect(q1().they!.checked).toBe(1);
  });

  it('a snap of yours you only watched until you took over tells nothing of the read before it', async () => {
    await start({ clocked: true });
    key('r'); key('1');
    await wait(100);
    await hike();
    const before = q1();
    expect(before.they!.read).toBe(1);
    h().watch();
    const live = () => h().stage().kind === 'live' && hooks.play().tick > 5;
    for (let i = 0; i < 400 && !live(); i++) await wait(50);
    expect(live()).toBe(true);
    key('t');
    for (let i = 0; i < 400 && q1().yours === before.yours; i++) await wait(100);
    expect(q1().yours).toBe(before.yours + 1);
    expect(q1().they!.read).toBe(1);
  });
});
