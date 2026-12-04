import { describe, expect, it } from 'vitest';
import { MOVE_KINDS } from '../../engine/src';
import { controlsHelp, DEFAULT_CONTROLS, DEFAULT_DEFENSE_CONTROLS, DEFAULT_MOVE_CONTROLS, keyLabel } from '../../src/game';

const text = (mode: 'touch' | 'keys'): string => controlsHelp(mode).flatMap((s) => [s.title, ...s.rows.flatMap((r) => [r.action, r.how])]).join('\n');

describe('the Controls sheet', () => {
  it('prints keys as they read on the keyboard', () => {
    expect(keyLabel(' ')).toBe('Space');
    expect(keyLabel('shift')).toBe('Shift');
    expect(keyLabel('escape')).toBe('Esc');
    expect(keyLabel('arrowleft')).toBe('←');
    expect(keyLabel('q')).toBe('Q');
  });

  it('on touch, never names a key', () => {
    const t = text('touch');
    for (const k of [...Object.keys(DEFAULT_MOVE_CONTROLS.keys), ...DEFAULT_CONTROLS.receivers, ...DEFAULT_CONTROLS.throwAway, ...DEFAULT_CONTROLS.hike, ...DEFAULT_CONTROLS.next, ...DEFAULT_CONTROLS.back, ...DEFAULT_DEFENSE_CONTROLS.switchKeys, ...DEFAULT_DEFENSE_CONTROLS.cycle].map(keyLabel))
      expect(t).not.toMatch(new RegExp(`(^|[\\s(/+])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([\\s)/,]|$)`));
    expect(t).not.toMatch(/\bkey\b|keyboard|mouse/i);
  });

  it('on a keyboard, lists every bound key: each move, the receivers, the defense', () => {
    const t = text('keys');
    for (const k of Object.keys(DEFAULT_MOVE_CONTROLS.keys)) expect(t).toContain(keyLabel(k));
    expect(t).toContain(DEFAULT_CONTROLS.receivers.map(keyLabel).join(' '));
    for (const k of [...DEFAULT_DEFENSE_CONTROLS.action, ...DEFAULT_DEFENSE_CONTROLS.switchKeys]) expect(t).toContain(keyLabel(k));
  });

  it('covers every carrier move on touch', () => {
    const rows = controlsHelp('touch').find((s) => s.title === 'With the ball')!.rows.map((r) => r.action);
    expect(rows.length).toBeGreaterThanOrEqual(MOVE_KINDS.length);
  });
});
