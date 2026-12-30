/** What the other team changed, end to end: a quarter of one run after another on the real game screen (./tap_screen_harness.ts), then its card. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dom, hooks, key, rec, start, wait } from './tap_screen_harness';

vi.setConfig({ testTimeout: 90_000 });
type FakeEl = InstanceType<typeof dom.FakeElement>;
const all = (n: unknown): FakeEl[] => (n && typeof n === 'object' ? [n as FakeEl, ...((n as { children?: unknown[] }).children ?? []).flatMap(all)] : []);
const h = () => hooks as unknown as { stage(): { kind: string; step?: string } };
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
});
