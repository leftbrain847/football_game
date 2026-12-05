import { describe, expect, it } from 'vitest';
import {
  classifyGesture,
  controlSpots,
  controlsHelp,
  DEFAULT_CONTROLS,
  DEFAULT_MOVE_CONTROLS,
  DEFAULT_TUTORIAL,
  DEFAULT_TWO_THUMBS,
  flickPath,
  THUMB_FLICKS,
  thumbSides,
  thumbsLine,
} from '../../src/game';
import { svgLabels, twoThumbsSvg } from '../../src/client/game/thumbs';
import { walk } from '../../src/client/teams/svg';

const G = DEFAULT_MOVE_CONTROLS.gestures;
const T = DEFAULT_CONTROLS.touch;

describe('two thumbs: the drawing matches the controls', () => {
  it('each drawn flick is the move classifyGesture reads off the dial', () => {
    for (const f of THUMB_FLICKS) {
      const g = classifyGesture(flickPath(f.way, G), T.tapMaxMs, T.tapMaxMovePx, G);
      expect(g, f.way).not.toBeNull();
      expect(g?.kind, f.way).toBe('move');
      if (g?.kind !== 'move') continue;
      expect(g.move, f.way).toBe(f.move);
      if (f.way === 'left') expect(g.dir).toBe(-1);
      if (f.way === 'right') expect(g.dir).toBe(1);
    }
  });

  it('names each move as the game does: juke, truck / stiff-arm (the power flick), hurdle, protect, slide, spin', () => {
    const byMove = new Map(THUMB_FLICKS.map((f) => [f.move, f.label]));
    expect(byMove.get('juke')).toBe('Juke');
    expect(byMove.get('power')).toBe('Truck / Stiff-arm');
    expect(byMove.get('hurdle')).toBe('Hurdle');
    expect(byMove.get('protect')).toBe('Protect');
    expect(byMove.get('slide')).toBe('Slide');
    expect(byMove.get('spin')).toBe('Spin');
  });

  it("the drawing's words are exactly Steer and the flicks' labels, one arrow group per flick, in either layout", () => {
    for (const landscape of [false, true]) {
      const svg = twoThumbsSvg(thumbSides(landscape));
      expect(svgLabels(svg).sort()).toEqual([DEFAULT_TWO_THUMBS.steer, ...THUMB_FLICKS.map((f) => f.label)].sort());
      const groups = walk(svg).filter((n) => String(n.attrs['class'] ?? '').includes('tt-flick '));
      expect(groups.map((g) => g.attrs['data-way'])).toEqual(THUMB_FLICKS.map((f) => f.way));
      // CSP: no inline styles or handlers.
      for (const n of walk(svg)) for (const k of Object.keys(n.attrs)) expect(k).not.toMatch(/^(style|on)/i);
    }
  });

  it("puts the steering thumb where the screen puts the stick (bottom right, either way up: controlSpots) and the flicks over the pad (bottom left)", () => {
    for (const landscape of [false, true]) {
      expect(thumbSides(landscape)).toEqual({ steer: 'right', flick: 'left' });
      expect(thumbsLine(thumbSides(landscape))).toBe('Right thumb steers. Left thumb flicks a move.');
      expect(twoThumbsSvg(thumbSides(landscape)).attrs['class']).toContain('flick-left');
      const [w, h] = landscape ? [844, 390] : [390, 844];
      const spots = controlSpots(w, h);
      expect(spots.stick.x > w / 2).toBe(thumbSides(landscape).steer === 'right');
      expect(spots.pad.x < w / 2).toBe(thumbSides(landscape).flick === 'left');
    }
  });

  it('the run lesson (and only it) shows the card; the Controls sheet draws it on touch', () => {
    expect(DEFAULT_TUTORIAL.lessons.filter((l) => l.thumbs).map((l) => l.id)).toEqual(['run']);
    const ball = (m: 'touch' | 'keys') => controlsHelp(m).find((s) => s.title === 'With the ball')!;
    expect(ball('touch').figure).toBe('twoThumbs');
    expect(ball('keys').figure).toBeUndefined();
    expect(ball('touch').rows.some((r) => r.action === DEFAULT_TWO_THUMBS.helpAction)).toBe(true);
  });
});
