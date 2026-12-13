// J (2026-12-07): "L and R stick / d pad to flip. All game modes." and "Some tackles still spawn the playbook
// immediately — like before I even know what happened."
import { describe, expect, it } from 'vitest';
import {
  controlSpots,
  controlsHelp,
  DEFAULT_CONTROLS_LAYOUT,
  DEFAULT_MOVE_CONTROLS,
  DEFAULT_SCREEN,
  DEFAULT_TWO_THUMBS,
  endingSeen,
  mayGoOn,
  sideWords,
  thumbSides,
  thumbsLine,
} from '../../src/game';
import { twoThumbsSvg } from '../../src/client/game/thumbs';
import { CONTROLS_SIDE, parseControlsSide } from '../../src/client/controls_side';

describe('the stick and the flick pad flip sides', () => {
  it('stickLeft mirrors both across the screen, either way up; the default is today’s layout', () => {
    for (const [w, h] of [[390, 844], [844, 390]] as const) {
      const a = controlSpots(w, h);
      expect(controlSpots(w, h, DEFAULT_CONTROLS_LAYOUT, 'stickRight')).toEqual(a);
      const b = controlSpots(w, h, DEFAULT_CONTROLS_LAYOUT, 'stickLeft');
      expect(b.stick).toEqual({ x: w - a.stick.x, y: a.stick.y });
      expect(b.pad).toEqual({ x: w - a.pad.x, y: a.pad.y });
      expect(b.stick.x).toBeLessThan(w / 2);
      expect(b.pad.x).toBeGreaterThan(w / 2);
      // The thumbs follow the stick: the drawing and the words too.
      const sides = thumbSides(w > h, 'stickLeft');
      expect(sides).toEqual({ steer: 'left', flick: 'right' });
      expect(thumbsLine(sides)).toBe('Left thumb steers. Right thumb flicks a move.');
      expect(twoThumbsSvg(sides).attrs['class']).toContain('flick-right');
    }
  });

  it('the controls words swap right and left with the stick, and only then', () => {
    expect(sideWords(DEFAULT_MOVE_CONTROLS.hint.touch, 'stickLeft')).toBe('Left thumb steers · right thumb flicks moves: the pad shows how');
    expect(sideWords(DEFAULT_TWO_THUMBS.more, 'stickLeft')).toContain('the pad bottom right');
    expect(sideWords(DEFAULT_TWO_THUMBS.more)).toBe(DEFAULT_TWO_THUMBS.more);
    const how = (side?: 'stickLeft') => controlsHelp('touch', undefined, undefined, undefined, side ? { side, throwControl: 'flick' } : { throwControl: 'flick' }).flatMap((s) => s.rows).find((r) => r.action === 'Move or throw')!.how;
    expect(how()).toMatch(/^Right thumb/);
    expect(how('stickLeft')).toMatch(/^Left thumb/);
  });

  it('stored: anything unreadable is the default', () => {
    expect(CONTROLS_SIDE.key).toBe('football-game.controls-side.v1');
    expect(parseControlsSide('stickLeft')).toBe('stickLeft');
    expect(parseControlsSide(null)).toBe('stickRight');
    expect(parseControlsSide('{"x":1}')).toBe('stickRight');
  });
});

describe('the picker never comes before the play’s ending has been seen', () => {
  const F = DEFAULT_SCREEN.flow;
  const at = (sinceMs: number, clipLeftS = 0, speed = 1) => ({ sinceMs, speed, clipLeftS });

  it('a tap or key right after the whistle (the old instant picker) does nothing, first downs included', () => {
    expect(F.endSeenMs).toBeGreaterThan(0);
    expect(mayGoOn({ ...at(50), tapped: true, holdMs: F.resultHoldMs }, F)).toBe(false);
    expect(mayGoOn({ ...at(F.endSeenMs - 1), tapped: true, holdMs: F.resultHoldMs }, F)).toBe(false);
    expect(mayGoOn({ ...at(F.endSeenMs), tapped: true, holdMs: F.resultHoldMs }, F)).toBe(true);
    // By itself only after the hold.
    expect(mayGoOn({ ...at(F.endSeenMs), tapped: false, holdMs: F.resultHoldMs }, F)).toBe(false);
    expect(mayGoOn({ ...at(F.resultHoldMs), tapped: false, holdMs: F.resultHoldMs }, F)).toBe(true);
  });

  it('waits while the tackle clip still plays, capped', () => {
    expect(endingSeen(at(F.resultHoldMs, 0.4), F)).toBe(false);
    expect(mayGoOn({ ...at(F.resultHoldMs, 0.4), tapped: false, holdMs: F.resultHoldMs }, F)).toBe(false);
    expect(endingSeen(at(F.endSettleMaxMs - 1, 0.4), F)).toBe(false);
    expect(endingSeen(at(F.endSettleMaxMs, 0.4), F)).toBe(true);
    expect(F.endSettleMaxMs).toBeGreaterThan(F.resultHoldMs);
  });

  it('game time: at half speed the ending takes twice as long to see', () => {
    expect(endingSeen(at(F.endSeenMs, 0, 0.5), F)).toBe(false);
    expect(endingSeen(at(2 * F.endSeenMs, 0, 0.5), F)).toBe(true);
    expect(endingSeen(at(2 * F.endSettleMaxMs - 1, 1, 0.5), F)).toBe(false);
  });
});
