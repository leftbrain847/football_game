/** Lessons read at a glance (src/game/glance.ts): a card each, and in play a few words beside what they are about. */
import { describe, expect, it } from 'vitest';
import { createPlay, step, threatOf, type PlayerInput, type PlayState, type ResolvedConfig } from '../../engine/src';
import { CUE_WORDS, DEFAULT_TUTORIAL as T, GLANCES, GLANCE_VIEW, KICK_CUE, controlX, lessonBase, lessonPlay, NEXT_DRILLS, placeCue, type LessonConfig, type LessonId } from '../../src/game';
import { glanceSvg } from '../../src/client/game/glance';
import { walk } from '../../src/client/teams/svg';
import { DEFAULT_DIFFICULTY, difficultyLayer } from '../../src/game/difficulty';
import { DEFAULT_NEXT_SETTINGS, nextLayers } from '../../src/game/next';

const ALL: LessonConfig[] = [...T.lessons, ...NEXT_DRILLS.map((d) => d.lesson)];
const CARDS = ALL.flatMap((l) => (GLANCES[l.id].card ? [{ id: l.id, card: GLANCES[l.id].card! }] : []));
const words = (s: string): number => s.split(/\s+/).length;

/** The words a lesson shows, in order, played by `hand`; `before` goes in ahead of the snap (its words come first). */
function told(id: LessonId, hand: (s: PlayState, c: ResolvedConfig) => PlayerInput[], before: PlayerInput[] = []): string[] {
  const t = { ...T, lessons: ALL.filter((l) => l.id === id) }, L = t.lessons[0]!, level = DEFAULT_DIFFICULTY.levels[1]!.id;
  const { config, setup, lesson } = lessonPlay(t, 0, [difficultyLayer(lessonBase(t, 0), { run: level, pass: level }, L.playId === 'insideZone' ? 'run' : 'pass', L.defend ? 'defense' : 'offense'), ...nextLayers(DEFAULT_NEXT_SETTINGS)]);
  const out: string[] = [];
  const look = (s: PlayState): void => { const c = GLANCES[id].cue({ play: s, config, lesson }); if (c && out.at(-1) !== c.text) out.push(c.text); };
  let s = step(createPlay(config, setup), [{ type: 'callPlay', playId: L.playId }], config);
  look(s);
  for (const i of [...before, ...(L.defend ? [{ type: 'controlDefender' as const, defenderId: L.defend }] : [])]) { s = step(s, [i], config); look(s); }
  s = step(s, [{ type: 'snap' }], config);
  for (let k = 0; k < 600 && s.phase !== 'resolved'; k++) { look(s); s = step(s, hand(s, config), config); }
  return out;
}
const idle = (): PlayerInput[] => [];
const up: PlayerInput = { type: 'steer', x: 0, y: 1 };
const throwAt = (ms: number) => (s: PlayState): PlayerInput[] => (s.timeMs >= ms && s.ball.status === 'held' && !s.yac ? [{ type: 'throw', receiverId: 'o1' }] : []);

describe('every lesson has a card', () => {
  it('all of them: a short line, and the touch that decides it marked; the running lesson keeps the two-thumbs one', () => {
    expect(Object.keys(GLANCES).sort()).toEqual(ALL.map((l) => l.id).sort());
    expect(ALL.filter((l) => !GLANCES[l.id].card).map((l) => l.id)).toEqual(['run']);
    for (const { id, card } of CARDS) {
      expect([id, card.touches.filter((c) => c.key).length]).toEqual([id, 1]);
      expect([id, words(card.line) <= 11]).toEqual([id, true]);
    }
  });

  it('a lesson you snap yourself shows HIKE, and no other does', () => {
    for (const { id, card } of CARDS) expect([id, card.touches.some((c) => c.on === 'hike')]).toEqual([id, ALL.find((l) => l.id === id)!.throwDrill]);
  });

  it('the picture: numbers in order when there is more than one touch, and the controls where your thumbs have them', () => {
    for (const { id, card } of CARDS) for (const lit of [false, true]) {
      const all = walk(glanceSvg(card, 'stickLeft', lit)), many = card.touches.length > 1;
      expect([id, all.filter((n) => n.attrs['class'] === 'gl-n').map((n) => n.text)]).toEqual([id, many ? card.touches.map((_, i) => String(i + 1)) : []]);
      expect(String(all[0]!.attrs['class'])).toBe(lit ? 'glance lit' : 'glance');
      // Two numbers never lie on each other.
      const at = all.filter((n) => n.attrs['class'] === 'gl-badge').map((n) => [Number(n.attrs['cx']), Number(n.attrs['cy'])] as const);
      for (const [i, a] of at.entries()) for (const b of at.slice(i + 1)) expect([id, Math.hypot(a[0] - b[0], a[1] - b[1]) > 20]).toEqual([id, true]);
    }
    expect([controlX('stick', 'stickLeft'), controlX('pad', 'stickLeft')]).toEqual([GLANCE_VIEW.stickX, GLANCE_VIEW.padX]);
    expect([controlX('stick', 'stickRight'), controlX('pad', 'stickRight')]).toEqual([GLANCE_VIEW.padX, GLANCE_VIEW.stickX]);
  });
});

describe('the words in play', () => {
  const PLAYS: [LessonId, string[], (s: PlayState, c: ResolvedConfig) => PlayerInput[], PlayerInput[]?][] = [
    ['throw', ['Tap HIKE', 'Tap the dot'], throwAt(1500)],
    ['in', ['Tap HIKE', 'Tap his dot'], throwAt(1500)],
    ['read', ['Tap HIKE', 'Find the open man'], throwAt(1500)],
    ['run', ['Flick as he closes'], () => [up]],
    ['stumble', ['Run at him', 'Watch for the arrow', 'Follow the arrow'], () => [up]],
    ['pocket', ['Tap HIKE', 'Step up', 'Wait', 'Now throw'], (s) => [{ type: 'qbMove', x: 0, y: s.timeMs > 1200 && s.losY - s.disks.find((d) => d.id === 'o0')!.pos.y > 3.4 ? 1 : 0 }]],
    ['freeze', ['Run at him', 'Ease off now', 'Now push out'], (s, c) => [up, { type: 'pace', share: (threatOf(s, c)?.distYds ?? 99) < 5 ? 0.6 : 1 }]],
    ['pumpFake', ['Tap HIKE', 'Press ↑ to fake', 'Throw it now'], (s) => (s.qb.pump ? throwAt(1800)(s) : s.timeMs > 900 ? [{ type: 'pumpFake', x: 17, y: 58 }] : [])],
    ['lookOff', ['Tap HIKE', 'Push right', 'Now throw left'], (s) => (s.timeMs < 1400 ? [{ type: 'qbMove', x: 1, y: 0 }] : throwAt(1400)(s))],
    ['chain', ['Juke as he closes', 'Now spin'], (s, c) => [up, ...((threatOf(s, c)?.contactMs ?? 999) < 300 && !s.moves ? [{ type: 'move' as const, move: 'juke' as const, dir: 1 as const }] : [])]],
    ['highBall', ['Tap HIKE', 'Tap his dot', 'Press ↑ now'], throwAt(1500)],
    ['breakFree', ['Run into him', 'Truck or spin!'], () => [up]],
    ['reach', ['Run for the line', 'Get ready to dive', 'Press ↑ now'], () => [up]],
    ['hotRoute', ['Flick him upfield', 'Tap HIKE', 'Tap his dot'], throwAt(1500), [{ type: 'setRoute', diskId: 'o1', routeId: 'go' }]],
  ];
  it.each(PLAYS)('%s: what to do next, as the play gets there', (id, want, hand, before) => {
    const said = told(id, hand, before);
    expect(said.slice(0, want.length)).toEqual(want);
  });

  it('name the Mike: only the man who is coming will do', () => {
    const tap = (diskId: string) => told('mike', throwAt(1500), [{ type: 'lineCall', call: 'mike', id: diskId, dir: 0 }]);
    expect(tap('d2').slice(0, 3)).toEqual(['Tap the blitzer', 'Tap HIKE', 'Tap the dot']);
    expect(tap('d3')[1]).not.toBe('Tap HIKE');
  });

  it('on defense: wait, then swipe in time for the best moment', () => {
    for (const [id, go] of [['rush', 'Swipe sideways now'], ['hit', 'Swipe ↑ now']] as const) {
      const said = told(id, idle);
      expect([id, said.includes('Wait for the ring'), said.includes(go)]).toEqual([id, true, true]);
    }
  });

  it(`never more than ${CUE_WORDS} words, in any lesson, played or left alone`, () => {
    for (const l of ALL) for (const hand of [idle, () => [up], throwAt(1200), throwAt(2700)]) for (const w of told(l.id, hand)) expect([l.id, w, words(w) <= CUE_WORDS]).toEqual([l.id, w, true]);
    for (const w of Object.values(KICK_CUE)) expect(words(w)).toBeLessThanOrEqual(CUE_WORDS);
  });
});

describe('where the words go', () => {
  const box = { w: 150, h: 34 }, screen = { w: 390, h: 844, top: 60, bottom: 600 };
  it('over the spot, pointing at it; whole on the screen at its edges; under it when there is no room above', () => {
    expect(placeCue({ x: 200, y: 400 }, box, screen, 20)).toEqual({ x: 125, y: 346, tail: 75, under: false });
    const left = placeCue({ x: 10, y: 400 }, box, screen, 20);
    expect([left.x, left.tail]).toEqual([8, 14]);
    expect(placeCue({ x: 385, y: 400 }, box, screen, 20).x).toBe(390 - 8 - 150);
    expect(placeCue({ x: 200, y: 90 }, box, screen, 20)).toMatchObject({ y: 110, under: true });
    expect(placeCue({ x: 200, y: 900 }, box, screen, 20).y).toBe(600 - 34);
  });
});
