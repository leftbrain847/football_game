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
  it('each drawn flick is the move classifyGesture reads off the dial, with its side', () => {
    for (const f of THUMB_FLICKS) {
      const g = classifyGesture(flickPath(f.way, G), T.tapMaxMs, T.tapMaxMovePx, G);
      expect(g, f.way).toEqual({ kind: 'move', move: f.move, ...(f.dir ? { dir: f.dir } : {}) });
    }
  });

  it('names each move as the game does, the whole map (J, 2026-12-05)', () => {
    const byWay = Object.fromEntries(THUMB_FLICKS.map((f) => [f.way, [f.label, f.move, f.dir ?? 0]]));
    expect(byWay).toEqual({
      left: ['Juke', 'juke', -1], right: ['Juke', 'juke', 1], up: ['Truck', 'truck', 0],
      upLeft: ['Stiff-arm', 'stiffArm', -1], upRight: ['Stiff-arm', 'stiffArm', 1], down: ['Protect', 'protect', 0],
      downLeft: ['Spin', 'spin', -1], downRight: ['Spin', 'spin', 1], upBack: ['Hurdle', 'hurdle', 0], downBack: ['Slide', 'slide', 0],
    });
  });

  it('nothing that teaches the controls mentions a burst or holding to slow down', () => {
    const words = [
      ...controlsHelp('touch').flatMap((s) => s.rows.flatMap((r) => [r.action, r.how])),
      ...controlsHelp('keys').flatMap((s) => s.rows.flatMap((r) => [r.action, r.how])),
      ...Object.values(DEFAULT_TWO_THUMBS),
      DEFAULT_MOVE_CONTROLS.hint.touch,
      DEFAULT_MOVE_CONTROLS.hint.keys,
      ...DEFAULT_TUTORIAL.lessons.flatMap((l) => [l.hint?.touch ?? '', l.hint?.keys ?? '']),
    ];
    for (const w of words) expect(w).not.toMatch(/burst|push past the ring|wait for (your )?blocks|hold to (wait|slow)|slows? (down )?while/i);
    const ball = controlsHelp('touch').find((s) => s.title === 'With the ball')!;
    expect(ball.rows.find((r) => r.action === 'Speed')?.how).toMatch(/always runs full speed/i);
    expect(ball.rows.find((r) => r.action === 'Hurdle')?.how).toMatch(/↑ and back/);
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

  it("puts the steering thumb where the screen puts the stick (bottom left, either way up: controlSpots) and the flicks over the pad (bottom right)", () => {
    for (const landscape of [false, true]) {
      expect(thumbSides(landscape)).toEqual({ steer: 'left', flick: 'right' });
      expect(thumbsLine(thumbSides(landscape))).toBe('Left thumb steers. Right thumb flicks a move.');
      expect(twoThumbsSvg(thumbSides(landscape)).attrs['class']).toContain('flick-right');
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
