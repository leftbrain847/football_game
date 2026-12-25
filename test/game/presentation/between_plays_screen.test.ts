/** The cards between plays on the game screen, run headless (../tap_screen_harness.ts): when they come, and that they never tell a play before it is drawn. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hooks, key, lineUp, rec, start, stop, wait } from '../tap_screen_harness';
import { CardDeck } from '../../../src/client/game/presentation/deck';
import type { GameState } from '../../../src/game';
import type { PlayState } from '../../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, startJob } from '../../../src/league';
import { smallFranchise } from '../../league/fixtures';
import { NEXT_FEATURES } from '../../../src/game/next';

/** Every other lane's feature, off: only this lane's is switched here. */
const others = NEXT_FEATURES.map((f) => f.id);
/** Every step taken, state and inputs. Compare with ===: a printed mismatch would list megabytes. */
const played = (): string => JSON.stringify(rec.steps);

type H = { play: () => PlayState; game: () => GameState; stage: () => { kind: string; step?: string } };
const h = () => hooks as unknown as H;
let shown: { cards: number; down: number; offense: number; plays: number }[] = [];
let up = false;

beforeEach(() => {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
  shown = [];
  up = false;
  vi.spyOn(CardDeck.prototype, 'play').mockImplementation((cards) => {
    up = true;
    const d = hooks ? h().game().series.drive : { down: 0, offense: 0, plays: 0 };
    shown.push({ cards: cards.length, down: d.down, offense: d.offense, plays: d.plays });
  });
  vi.spyOn(CardDeck.prototype, 'clear').mockImplementation(() => { up = false; });
});
afterEach(() => vi.restoreAllMocks());
const next = (on: boolean) => localStorage.setItem('football-game.next-gameplay.v1', JSON.stringify({ on, off: others }));

/** `n` snaps of a run, each played to its whistle and on. */
async function downs(n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    if (h().stage().kind === 'call') { key('r'); key('1'); await wait(200); key(' '); } else if (h().stage().kind === 'theirs' && h().stage().step === 'call') { key('1'); }
    for (let k = 0; k < 400 && h().play().phase !== 'resolved'; k++) await wait(50);
    await wait(1500);
    key('Enter');
    await wait(1500);
  }
}

describe('cards between plays on the screen', () => {
  it('off: none, and the snaps are the same snaps with them on', async () => {
    const sent: string[] = [];
    for (const on of [false, true]) {
      next(on);
      rec.steps.length = 0;
      await lineUp(390, 844, 'run', { clocked: true });
      key(' ');
      for (let k = 0; k < 400 && h().play().phase !== 'resolved'; k++) await wait(50);
      sent.push(played());
      if (!on) expect(shown).toEqual([]);
      stop();
    }
    expect(sent[1] === sent[0]).toBe(true);
  });
  it('on: a third down gets its card, calling the play takes it down, the hurry-up gets none', async () => {
    next(true);
    await start({ clocked: true });
    for (let i = 0; i < 12 && !shown.some((s) => s.down === 3); i++) await downs(1);
    expect(shown.some((s) => s.down === 3 && s.cards === 1)).toBe(true);
    // Ordinary downs inside a drive never do.
    expect(shown.filter((s) => s.down === 2 && s.plays > 0 && s.cards > 1)).toEqual([]);
    expect(up).toBe(true);
    // A timeout's words go up where the card is, so the card makes way.
    key('o');
    expect(up).toBe(false);
    up = true;
    key('1');
    await wait(100);
    expect(up).toBe(false);
  });
  it('on: a card still up at the end of a quarter is gone when the quarter report comes', async () => {
    next(true);
    await lineUp(390, 844, 'run', { clocked: true });
    (h().game().clock as { secondsLeft: number }).secondsLeft = 1;
    key(' ');
    for (let k = 0; k < 400 && h().play().phase !== 'resolved'; k++) await wait(50);
    await wait(1500);
    up = true;
    for (let k = 0; k < 40 && h().stage().kind !== 'call'; k++) { key('Enter'); await wait(100); }
    expect(h().game().clock!.quarter).toBe(2);
    expect(up).toBe(false);
  });
  it('watching a league game: none, because its log runs ahead of the picture', async () => {
    next(true);
    const franchise = smallFranchise(11), [a, b] = franchise.league.teams;
    const run = startJob({ franchise, game: DEFAULT_LEAGUE_SIM_CONFIG.game, log: true }, { home: a!.id, away: b!.id, seed: 5, injuries: [] });
    await start({ run });
    // The pause menu's Watch ▸.
    key('m');
    type El = { className?: string; children?: El[]; listeners?: Map<string, ((e: unknown) => void)[]> };
    const find = (es: El[]): El | undefined => { for (const e of es) { const f = e.className?.includes('pm-act-watch') ? e : find(e.children ?? []); if (f) return f; } return undefined; };
    find((rec.sheet as { body: El[] }).body)!.listeners!.get('click')![0]!({});
    const before = shown.length;
    for (let i = 0; i < 6; i++) { await wait(9000); key('Enter'); }
    expect(run.view().log!.plays.length).toBeGreaterThan(2);
    expect(shown.length).toBe(before);
  });
});
