/** The pause menu's buttons on the real game screen (the headless harness of the tap to pass tests). */
import { describe, expect, it, vi } from 'vitest';
import { dom, hooks, key, lineUp, rec, wait } from './tap_screen_harness';

const replays = vi.hoisted(() => ({ opened: 0 }));
vi.mock('../../src/client/game/replay3d', () => ({ openReplay3d: () => { replays.opened++; } }));

type El = InstanceType<typeof dom.FakeElement>;
const all = (e: El): El[] => [e, ...e.children.filter((c): c is El => c instanceof dom.FakeElement).flatMap(all)];
const sheet = () => rec.sheet as { title: string; body: El[] } | null;
const actions = (): El[] => sheet()!.body.flatMap(all).filter((e) => e.className.startsWith('pm-act '));
const names = () => actions().map((e) => e.className.replace('pm-act pm-act-', ''));
const click = (e: El) => e.listeners.get('click')![0]!(undefined);
const action = (name: string) => actions().find((e) => e.className === `pm-act pm-act-${name}`)!;
const press = (name: string) => click(action(name));
const find = (test: (e: El) => boolean): El => sheet()!.body.flatMap(all).find(test)!;

describe('the pause menu on the game screen', () => {
  it('lined up: ❚❚ holds leave, Controls, sound and settings; ? is not put on the screen', async () => {
    rec.helpOnScreen = false;
    await lineUp();
    key('m');
    expect(sheet()!.title).toBe('Paused');
    expect(names()).toEqual(['changePlay', 'help', 'sound', 'settings', 'leave']);
    expect(rec.helpOnScreen).toBe(false);
  });

  it('Settings closes the menu and opens its sheet', async () => {
    await lineUp();
    key('m');
    press('settings');
    expect(sheet()!.title).not.toBe('Paused');
    expect(sheet()!.body.length).toBeGreaterThan(5);
  });

  it('Sound keeps the menu up, the same button with its new label (no aria-pressed beside it)', async () => {
    await lineUp();
    key('m');
    const b = action('sound');
    const before = b.textContent;
    press('sound');
    expect(sheet()!.title).toBe('Paused');
    expect(action('sound')).toBe(b);
    // The harness's sound is a stand-in that reads unmuted: the label is rewritten from it.
    expect(b.textContent).toBe(before);
  });

  it('Timeout at the whistle is there but disabled; on your picker it can be pressed', async () => {
    await lineUp(390, 844, 'run', { clocked: true });
    key(' ');
    for (let i = 0; i < 60 && hooks.play().phase !== 'resolved'; i++) await wait(500);
    expect(hooks.play().phase).toBe('resolved');
    await wait(100);
    key('m');
    expect(action('timeout').disabled).toBe(true);
    key('Escape');
    key('Enter');
    // Your next picker, however long this run's result is shown.
    for (let i = 0; i < 12 && hooks.play().phase !== 'presnap'; i++) await wait(1000);
    key('m');
    expect(action('timeout').disabled).toBe(false);
  });

  /** A run played to its whistle, the menu up on the play-by-play with its one snap to watch. */
  async function watchable(): Promise<El> {
    await lineUp(390, 844, 'run');
    key(' ');
    for (let i = 0; i < 60 && hooks.play().phase !== 'resolved'; i++) await wait(500);
    await wait(100);
    key('m');
    return find((e) => e.className === 'pm-watch');
  }
  const loaded = async () => {
    await import('../../src/client/game/replay3d');
    await vi.dynamicImportSettled();
    await wait(100);
  };

  it('a replay that loads with the menu still up opens', async () => {
    replays.opened = 0;
    click(await watchable());
    await loaded();
    expect(replays.opened).toBe(1);
  });

  it('a replay that loads after Settings was opened from the menu does not replace it', async () => {
    replays.opened = 0;
    click(await watchable());
    press('settings');
    const title = sheet()!.title;
    await loaded();
    expect(replays.opened).toBe(0);
    expect(sheet()!.title).toBe(title);
    expect(title).not.toBe('Paused');
  });

  it('a depth chart save that finishes after Settings was opened does not replace it', async () => {
    const { matchLineups } = await import('../../src/franchise');
    const { generateLeague } = await import('../../src/teams');
    const { EDITOR } = await import('../../src/client/teams/editor');
    const { leagueRosters } = await import('../../src/client/game/pick');
    const [home, away] = generateLeague(EDITOR.leagueSeed).teams;
    let done: () => void = () => {};
    await lineUp(390, 844, 'pass', { lineups: matchLineups(leagueRosters(), home!.id, away!.id), saveDepth: () => new Promise<void>((r) => { done = r; }) });
    key('m');
    click(find((e) => e.className === 'pm-tab' && e.textContent === 'Depth chart'));
    click(find((e) => e.className === 'pm-str' && e.textContent === '2nd'));
    click(find((e) => e.className === 'pm-save'));
    click(find((e) => e.className === 'pm-save danger'));
    key('Escape');
    key('m');
    press('settings');
    const title = sheet()!.title;
    done();
    await wait(100);
    expect(sheet()!.title).toBe(title);
    expect(title).not.toBe('Paused');
  });

  it('Watch from your picker, then Take over while watching: each closes the menu first', async () => {
    await lineUp();
    // Back to the picker (Change play's key).
    key('Escape');
    await wait(200);
    key('m');
    expect(names()).toContain('watch');
    press('watch');
    expect(sheet()).toBeNull();
    await wait(200);
    expect(hooks.play().phase).toBe('presnap');
    key('m');
    expect(names()).toContain('takeOver');
    expect(names()).not.toContain('watch');
    press('takeOver');
    expect(sheet()).toBeNull();
    await wait(3000);
    key('m');
    expect(names()).not.toContain('takeOver');
  });

  it('Play rep: the defense it faces is on the situation line before every rep, one defense or several', async () => {
    const { baseBook } = await import('../../src/league/adapt/program');
    const { leagueBase } = await import('../../src/league/playview');
    // The book's first play is its inside zone (a run: `lineUp` checks it).
    const play = baseBook()[0]!;
    const call = (label: string) => ({ label, call: { coverage: 'cover3' as const, blitz: false } });
    const situation = () => rec.situation as { text: string; clock: string };
    const start = (calls: unknown[]) => lineUp(390, 844, 'run', { base: leagueBase({}), rep: { play, name: play.name, side: 'offense', calls, players: () => Promise.resolve([]) } });
    await start([call('Cover 3')]);
    expect(situation().clock).toBe('vs Cover 3');
    key('m');
    expect(names()).not.toContain('nextDefense');
    rec.leave!();
    await start([call('Cover 3'), call('Man')]);
    key('m');
    press('nextDefense');
    await wait(200);
    expect(situation().clock).toBe('vs Man');
  });
});
