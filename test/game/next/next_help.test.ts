/** The Controls sheet's rows for the pump fake, the look-off, the catch and the runner's tricks: there when on, true to the config. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, resolveConfig } from '../../../engine/src';
import { controlsHelp, DEFAULT_CONTROLS, DEFAULT_MOVE_CONTROLS, keyLabel } from '../../../src/game';
import { NEXT_FEATURES } from '../../../src/game/next';
import { DEFAULT_CATCH_PAD } from '../../../src/game/next/ct_pad';
import { nextHelp, type NextHelpOptions } from '../../../src/game/next/next_help';

const cfg = (...ids: string[]) => resolveConfig(DEFAULT_GAME_CONFIG, ...NEXT_FEATURES.filter((f) => ids.includes(f.id)).map((f) => f.layer));
const T: NextHelpOptions = { touch: true, twoSpeed: true, side: 'stickLeft', fakes: true }, K: NextHelpOptions = { ...T, touch: false };
const help = (o: NextHelpOptions, ...ids: string[]) => nextHelp(controlsHelp(o.touch ? 'touch' : 'keys'), cfg(...ids), o);
const rows = (o: NextHelpOptions, ...ids: string[]) => Object.fromEntries(help(o, ...ids).flatMap((s) => s.rows).map((r) => [r.action, r.how]));

describe('what Next gameplay adds to the Controls sheet', () => {
  it('lists each trick only while its feature is on', () => {
    const TRICKS: [string, string[]][] = [
      ['qb', ['Pump fake']], ['cv', ['Look them off']], ['ct', ['Go up and get it', 'Secure it', 'Catch it on the run', 'Do nothing']],
      ['bc', ['Chain moves', 'Freeze a man', 'Save a stumble', 'Dive for the line']],
    ];
    const none = rows(T);
    for (const [id, names] of TRICKS) for (const n of names) {
      expect(none[n], n).toBeUndefined();
      expect(rows(T, id)[n], n).toBeTruthy();
    }
  });

  it('no pump fake in a lesson, where the d-pad does not fake', () => {
    expect(rows({ ...T, fakes: false }, 'qb')['Pump fake']).toBeUndefined();
  });

  it('keeps every row the sheet had, in its section and order', () => {
    const base = controlsHelp('touch'), full = help(T, 'qb', 'cv', 'ct', 'bc');
    for (const s of base) expect(full.find((x) => x.title === s.title)!.rows.filter((r) => s.rows.some((b) => b.action === r.action))).toEqual(s.rows);
  });

  it('its numbers are the config\'s', () => {
    const c = cfg('bc'), said = rows(T, 'bc');
    expect(said['Dive for the line']).toContain(`${c.next.bc.reach.fumbleFactor} times likelier`);
    expect(said['Chain moves']).toContain(`up to ${c.next.bc.chain.maxLinks + 1} in a row`);
    expect(said['Energy for moves']).toContain(`${Math.round(c.moves.moves.truck.cost * 100)}%`);
    expect(rows({ ...T, twoSpeed: false }, 'bc')['Freeze a man']).toBeUndefined();
  });

  it('names keys on a keyboard, and never on touch', () => {
    const k = rows(K, 'qb', 'cv', 'ct', 'bc'), text = help(T, 'qb', 'cv', 'ct', 'bc').flatMap((s) => s.rows.flatMap((r) => [r.action, r.how])).join('\n');
    expect(k['Go up and get it']).toContain('I');
    expect(k['Dive for the line']).toContain('T');
    expect(k['Freeze a man']).toBeUndefined();
    for (const key of [...Object.keys(DEFAULT_CATCH_PAD.keys), ...Object.keys(DEFAULT_MOVE_CONTROLS.keys), ...DEFAULT_CONTROLS.receivers].map(keyLabel))
      expect(text).not.toMatch(new RegExp(`(^|[\\s(/+])${key}([\\s)/,:]|$)`, 'm'));
  });
});
