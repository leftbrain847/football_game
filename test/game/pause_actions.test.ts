/** The pause menu's buttons on the real game screen (the headless harness of the tap to pass tests). */
import { describe, expect, it } from 'vitest';
import { dom, hooks, key, lineUp, rec, wait } from './tap_screen_harness';

type El = InstanceType<typeof dom.FakeElement>;
const all = (e: El): El[] => [e, ...e.children.filter((c): c is El => c instanceof dom.FakeElement).flatMap(all)];
const sheet = () => rec.sheet as { title: string; body: El[] } | null;
const actions = (): El[] => sheet()!.body.flatMap(all).filter((e) => e.className.startsWith('pm-act '));
const names = () => actions().map((e) => e.className.replace('pm-act pm-act-', ''));
const press = (name: string) => actions().find((e) => e.className === `pm-act pm-act-${name}`)!.listeners.get('click')![0]!(undefined);

describe('the pause menu on the game screen', () => {
  it('lined up: ❚❚ holds leave, Controls, sound and settings; ? is not put on the screen', async () => {
    rec.helpOnScreen = false;
    await lineUp();
    key('m');
    expect(sheet()!.title).toBe('Paused');
    expect(names()).toEqual(['help', 'sound', 'settings', 'leave']);
    expect(rec.helpOnScreen).toBe(false);
  });

  it('Settings closes the menu and opens its sheet', async () => {
    await lineUp();
    key('m');
    press('settings');
    expect(sheet()!.title).not.toBe('Paused');
    expect(sheet()!.body.length).toBeGreaterThan(5);
  });

  it('Sound keeps the menu up', async () => {
    await lineUp();
    key('m');
    press('sound');
    expect(sheet()!.title).toBe('Paused');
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
});
