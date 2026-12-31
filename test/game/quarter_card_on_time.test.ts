/** A league game's quarter report comes as the quarter ends, before the next quarter's first snap (./tap_screen_harness.ts). */
import { beforeEach, expect, it, vi } from 'vitest';
import { dom, hooks, key, rec, start, wait } from './tap_screen_harness';
import { startJob } from '../../src/league';
import { standardGames } from '../league/stepper_fixtures';

vi.setConfig({ testTimeout: 90_000 });
type FakeEl = InstanceType<typeof dom.FakeElement>;
const all = (n: unknown): FakeEl[] => (n && typeof n === 'object' ? [n as FakeEl, ...((n as { children?: unknown[] }).children ?? []).flatMap(all)] : []);
const cardUp = (): FakeEl | undefined => rec.controls.flatMap(all).find((e) => e.className === 'qr-card');
const stage = () => (hooks as unknown as { stage(): { kind: string; step?: string } }).stage();
beforeEach(() => {
  (window as unknown as { localStorage: Storage }).localStorage = localStorage;
});

it('the run-off that ends the quarter brings its card, and Continue goes on to the snap', async () => {
  const g = standardGames().find((x) => x.name === 'standard full length')!, run = startJob(g.ctx, g.job);
  while (run.view().clock.secondsLeft > 150) run.step();
  expect(run.view().clock.quarter).toBe(1);
  await start({ clocked: true, run, lineups: run.view().lineups, leagueRules: true });
  let played = 0;
  /** Run one snap or one button on; the clock as each snap goes. */
  const on = async (): Promise<void> => {
    const s = stage(), theirs = s.kind === 'theirs';
    if (s.kind === 'call') { key('r'); key('1'); await wait(50); }
    else if (s.kind === 'presnap') key(' ');
    else if (theirs && s.step === 'call') key('1');
    else if (s.kind === 'result' || (theirs && s.step === 'result')) { played++; key('Enter'); }
    await wait(200);
  };
  for (let i = 0; i < 1500 && !cardUp(); i++) await on();
  expect(played).toBeGreaterThan(0);
  expect(all(cardUp()).map((e) => e.textContent)).toContain('End of Q1');
  // Nothing of the second quarter has been played: its clock is still full.
  const clock = run.view().clock;
  expect(clock.quarter === 1 || clock.secondsLeft === 900, `Q${clock.quarter} ${clock.secondsLeft}`).toBe(true);
  all(cardUp()).find((e) => e.className.includes('qr-go'))!.listeners.get('click')![0]!({ stopPropagation() {}, preventDefault() {} } as never);
  await wait(1500);
  expect(!!cardUp()).toBe(false);
  expect(stage().kind === 'call' || stage().step === 'call').toBe(true);
});
