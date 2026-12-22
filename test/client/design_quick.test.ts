/**
 * Quick games and the device's rules: the question's three answers, what each hands the game screen, Oklahoma Run's
 * bests under adjusted rules, the Daily Gauntlet staying standard, and Design's header saying whose plays these are.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const runGame = vi.hoisted(() => vi.fn());
vi.mock('../../src/client/game/screen', async (real) => ({ ...(await real<Record<string, unknown>>()), runGame, preloadRealPlayers: () => {} }));

import { startFranchise } from '../../src/franchise';
import { newDesign } from '../../src/league/adapt/design';
import { openDesignHome } from '../../src/client/design';
import { ASK_WORDS, askRules } from '../../src/client/design/ask';
import { saveLibraryPlay } from '../../src/client/design/library';
import { showGauntlet } from '../../src/client/gauntlet/screen';
import { startGameFlow } from '../../src/client/game/pick';
import { OKLAHOMA_STORE, startOklahoma } from '../../src/client/oklahoma';
import { SANDBOX_STORE } from '../../src/client/sandbox/store';
import { fakePage, focused, type FakeNode } from './fake_dom';

let page: ReturnType<typeof fakePage>, store: Map<string, string>;
const bend = (): void => { store.set(SANDBOX_STORE.key, JSON.stringify({ aiLaterals: 0.05, physics: { gravity: 2 }, houseRules: [{ when: [{ id: 'touchdown' }], then: { id: 'incomplete' } }] })); };
const kv = () => (globalThis as unknown as { window: { localStorage: Storage } }).window.localStorage;
const sheetNow = (): FakeNode | undefined => page.body.byClass('ui-scrim')[0];
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

beforeEach(() => { store = new Map(); page = fakePage(store); runGame.mockClear(); });
afterEach(() => page.restore());

describe('askRules', () => {
  it('answers standard at once, with no pop-up, when nothing is bent', async () => {
    await expect(askRules(kv())).resolves.toBe('standard');
    expect(sheetNow()).toBeUndefined();
  });

  it('lists the changes and answers the button pressed', async () => {
    bend();
    for (const [label, want] of [[ASK_WORDS.adjusted, 'adjusted'], [ASK_WORDS.standard, 'standard']] as const) {
      const answer = askRules(kv());
      expect(sheetNow()!.textContent).toContain('AI ball carriers lateral');
      expect(sheetNow()!.textContent).toContain('House rule added');
      expect(focused?.textContent).toBe(ASK_WORDS.adjusted);
      sheetNow()!.button(label).click();
      await expect(answer).resolves.toBe(want);
      expect(sheetNow()).toBeUndefined();
    }
  });

  it('answers null when closed: ✕, Escape or a tap outside', async () => {
    bend();
    const close = [
      () => sheetNow()!.button('✕').click(),
      () => page.doc.fire('keydown', { key: 'Escape' }),
      () => sheetNow()!.fire('pointerdown', { target: sheetNow() }),
    ];
    for (const f of close) {
      const answer = askRules(kv());
      f();
      await expect(answer).resolves.toBeNull();
      expect(sheetNow()).toBeUndefined();
    }
  });
});

describe('Quick game', () => {
  const kickoff = async (answer?: string): Promise<void> => {
    startGameFlow(() => {});
    page.app.byClass('team-btn')[0]!.click();
    page.app.byClass('team-btn')[1]!.click();
    await tick();
    if (answer) { sheetNow()!.button(answer).click(); await tick(); }
  };
  const opts = () => runGame.mock.calls.at(-1)![3] as { layer?: unknown; designs: { program: { id: string } }[] };

  it('plays the layer only when you take the adjusted rules, with your library plays', async () => {
    saveLibraryPlay(kv(), newDesign('user.1', 'pass', 'Mine'));
    await kickoff();
    expect(opts().layer).toBeUndefined();
    expect(opts().designs.map((d) => d.program.id)).toEqual(['user.1']);
    bend();
    await kickoff(ASK_WORDS.adjusted);
    expect(opts().layer).toHaveProperty('customRules');
    await kickoff(ASK_WORDS.standard);
    expect(opts().layer).toBeUndefined();
    runGame.mockClear();
    await kickoff('✕');
    expect(runGame).not.toHaveBeenCalled();
  });
});

describe('Oklahoma Run', () => {
  const start = async (answer?: string): Promise<void> => {
    const going = startOklahoma(() => {});
    if (answer) sheetNow()!.button(answer).click();
    await going;
  };
  const opts = () => runGame.mock.calls.at(-1)![3] as { layer?: unknown; drill: { onEnd?: (s: object) => void } };
  const session = { total: 500, bestRep: 90 };

  it('keeps a best on standard rules and none on adjusted ones', async () => {
    await start();
    opts().drill.onEnd!(session);
    expect(JSON.parse(store.get(OKLAHOMA_STORE)!)).toEqual({ total: 500, rep: 90 });
    store.delete(OKLAHOMA_STORE);
    bend();
    await start(ASK_WORDS.adjusted);
    expect(opts().drill.onEnd).toBeUndefined();
    expect(opts().layer).toHaveProperty('customRules');
    expect(page.body.textContent).toContain('this session sets no best');
    expect(store.has(OKLAHOMA_STORE)).toBe(false);
    await start(ASK_WORDS.standard);
    expect(opts().drill.onEnd).toBeTypeOf('function');
    expect(opts().layer).toBeUndefined();
    runGame.mockClear();
    await start('✕');
    expect(runGame).not.toHaveBeenCalled();
  });
});

describe('the Daily Gauntlet', () => {
  /** Draft five, start, play the first snap: what the game screen is handed. */
  const snap = (): Record<string, unknown> => {
    showGauntlet(() => {});
    for (let i = 0; i < 8; i++) {
      if (page.app.byClass('gauntlet-go').some((b) => !b.disabled)) break;
      page.app.buttons().find((b) => b.has('gauntlet-player'))!.click();
    }
    page.app.byClass('gauntlet-go')[0]!.click();
    page.app.byClass('gauntlet-go')[0]!.click();
    const o = runGame.mock.calls.at(-1)![3] as Record<string, unknown>;
    return { base: o['base'], layer: o['layer'], designs: o['designs'], seed: o['seed'], sharedScore: o['sharedScore'] };
  };

  it('hands the game the same standard rules whatever the device has bent', () => {
    const plain = snap();
    bend();
    saveLibraryPlay(kv(), newDesign('user.1', 'pass'));
    vi.resetModules();
    const again = snap();
    expect(again['base']).toEqual(plain['base']);
    expect(again['base']).toBeTruthy(); // a base given: the screen reads neither a layer nor the device's tries
    expect([again['layer'], again['designs']]).toEqual([undefined, undefined]);
    expect(again['sharedScore']).toBeTruthy();
    for (const f of ['screen', 'season']) expect(readFileSync(`src/client/gauntlet/${f}.ts`, 'utf8')).not.toMatch(/sandbox\/store|\/design\/|exhibitionLayer/);
  });
});

describe('Design', () => {
  it('says whose plays and rules these are, with four sections', () => {
    openDesignHome();
    expect(page.app.textContent).toContain('Quick games');
    expect(page.app.byClass('ui-tab').map((t) => t.textContent)).toEqual(['Plays', 'Defenses', 'Teams', 'Rules']);
    const state = startFranchise(5, 'post_draft'), onRules = vi.fn();
    openDesignHome({ franchise: { name: state.league.name, state: () => state, save: () => {}, busy: () => false, onRules }, section: 'rules' });
    expect(page.app.textContent).toContain(state.league.name);
    page.app.button('Open the league').click();
    expect(onRules).toHaveBeenCalled();
  });

  it('draws a play with no league, saved on the device', () => {
    openDesignHome();
    page.app.button('New pass play').click();
    expect(page.app.textContent).toContain('Test it');
    expect(page.app.textContent).not.toContain('Add to playbook');
    expect(store.get('football-game.designs.v1')).toContain('My pass');
  });
});
