import { describe, expect, it } from 'vitest';
import { applyPresnapInputs, createPlay, DEFAULT_GAME_CONFIG, resolveConfig, step } from '../../../engine/src';
import { DEFAULT_NEXT_PB } from '../../../engine/src/config/next/pb';
import { nextLayers } from '../../../src/game/next';
import { guidedRun, optionCue, pbHint, OPTION_CUE, pbAxis, pbGuideOf, pbKind, pickerBook } from '../../../src/game/next/pb_screen';
import { catchDots } from '../../../src/game/controls';
import { DEFAULT_PAD_PLAYS, playFacts } from '../../../src/game/pad_plays';
import { DEFAULT_CONTROLS } from '../../../src/game';
import { playDiagram } from '../../../src/client/game/diagram';
import { walk } from '../../../src/client/teams/svg';

const off = resolveConfig(DEFAULT_GAME_CONFIG);
const on = resolveConfig(DEFAULT_GAME_CONFIG, ...nextLayers({ on: true, off: [] }), { qb: { policy: 'player' } });
const setup = { seed: 4, down: 1, distance: 10, yardsToGoal: 70 };
const lined = (id: string, c = on) => applyPresnapInputs(createPlay(c, setup), [{ type: 'callPlay', playId: id }], c).state;

describe('new plays in the picker', () => {
  it('only while the feature is on, and only in quick games', () => {
    const std = off.plays.entries.map((p) => p.id), added = DEFAULT_NEXT_PB.entries.map((p) => p.id);
    expect(pickerBook(off, true).map((p) => p.id)).toEqual(std);
    expect(pickerBook(on, false).map((p) => p.id)).toEqual(std);
    expect(pickerBook(on, true).map((p) => p.id)).toEqual([...std, ...added]);
    expect(new Set([...std, ...added]).size).toBe(std.length + added.length);
    expect(pbKind('readOption')).toBe('run');
    expect(pbKind('rpoGlance')).toBe('pass');
    expect(pbKind('slants')).toBeUndefined();
  });

  it('an RPO plays at the harder of your run and pass settings', () => {
    const edge = (run: number, pass: number) => (k: 'run' | 'pass') => (k === 'run' ? run : pass);
    expect(pbAxis('rpoGlance', edge(2, -1))).toBe('run');
    expect(pbAxis('rpoGlance', edge(-1, 2))).toBe('pass');
    expect(pbAxis('readOption', edge(-1, 2))).toBe('run');
    expect(pbAxis('power', edge(1, 2))).toBeUndefined();
    // Its answer shows only as far as the harder one allows.
    expect(pbGuideOf('rpoGlance', edge(0, 1))).toBe(0);
    expect(pbGuideOf('readOption', edge(1, 0))).toBe(1);
  });

  it('cards draw the run and the routes; the d-pad reads a read option as the run it is', () => {
    const fresh = createPlay(on, setup);
    for (const p of DEFAULT_NEXT_PB.entries.filter((e) => e.option)) {
      const strokes = new Set(walk(playDiagram(fresh, p.id, on)).filter((n) => n.tag === 'path').map((n) => n.attrs.stroke));
      expect(strokes.size, p.id).toBe(p.type === 'run' ? 1 : 2);
    }
    expect(playFacts({ id: 'readOption', type: 'run' }, { config: on, setup }, false, DEFAULT_PAD_PLAYS)).toMatchObject({ kind: 'run', holeYds: 1.6 });
  });
});

describe('screens and receiver carries', () => {
  it('a card for each: a screen shows where he waits, a carry the way he runs, a reverse the fake too', () => {
    const fresh = createPlay(on, setup);
    const paths = (id: string) => walk(playDiagram(fresh, id, on)).filter((n) => n.tag === 'path' && n.attrs.fill === 'none').length;
    for (const e of DEFAULT_NEXT_PB.entries.filter((x) => x.screen && x.type === 'pass')) {
      const routes = e.type === 'pass' ? Object.keys(e.routes).length : 0;
      expect(paths(e.id), e.id).toBe(2 * (routes + 1));
    }
    expect(paths('jetSweep')).toBe(2);
    expect(paths('endAround')).toBe(4);
    expect(paths('reverse')).toBe(4);
  });

  it('the hole dots mark where the ball ends up', () => {
    const jet = guidedRun(lined('jetSweep'), on)!, reverse = guidedRun(lined('reverse'), on)!;
    expect(reverse).toEqual({ runId: 'endAround', dir: jet.dir });
    expect(guidedRun(lined('readOption'), on)?.runId).toBe('zoneRide');
    expect(guidedRun(lined('power'), on)?.runId).toBe('power');
    expect(guidedRun(lined('slants'), on)).toBeUndefined();
  });

  it('hints for both, and a dot on the screen man', () => {
    expect(pbHint(lined('rbScreen'), on, 1)).toBe(OPTION_CUE.hints.screen);
    expect(pbHint(lined('reverse'), on, 1)).toBe(OPTION_CUE.hints.wide);
    expect(pbHint(lined('paPostCross'), on, 1)).toBe(OPTION_CUE.hints.shot);
    // On a reverse the back's half says to wait; once the receiver has it, or nobody will, the screen's own hint is back.
    const r = step(lined('reverse'), [{ type: 'snap' }], on);
    expect(pbHint(r, on, 1)).toBe(OPTION_CUE.hints.reverseWait);
    expect(pbHint({ ...r, wide: { ...r.wide!, gotMs: 900 } }, on, 1)).toBeNull();
    const s = step(step(lined('bubbleScreen'), [{ type: 'snap' }], on), [], on);
    expect(catchDots(s, on, DEFAULT_CONTROLS.dots).map((d) => d.receiverId)).toContain('o4');
  });
});

describe('the read cue', () => {
  it('READ over the key at the line, then the answer once he shows it, by level', () => {
    for (const [id, crash, word] of [['readOption', 1, 'KEEP'], ['readOption', 0, 'GIVE'], ['rpoGlance', 1, 'THROW'], ['rpoGlance', 0, 'GIVE']] as const) {
      const c = resolveConfig(DEFAULT_GAME_CONFIG, ...nextLayers({ on: true, off: [] }), { qb: { policy: 'player' }, next: { pb: { option: { crash: { read: crash, rpo: crash } } } } });
      let s = lined(id, c);
      const cue = optionCue(s, c, 1)!;
      expect(cue).toMatchObject({ text: 'READ', go: false });
      expect(optionCue(s, c, 0)).toBeNull();
      s = step(s, [{ type: 'snap' }], c);
      while (s.timeMs - s.snapTimeMs! < 400) s = step(s, [], c);
      expect(optionCue(s, c, 1)).toEqual({ id: cue.id, text: word, go: true });
      expect(optionCue(s, c, 0.5)).toEqual({ id: cue.id, text: 'READ', go: false });
      while (s.phase === 'live' && s.option!.stage === 'ride') s = step(s, [], c);
      expect(optionCue(s, c, 1)).toBeNull();
    }
    expect(optionCue(lined('slants'), on, 1)).toBeNull();
  });

  it('hints say what to do; other plays keep the screen\'s own', () => {
    expect(pbHint(lined('readOption'), on, 1)).toContain('the man marked READ');
    expect(pbHint(lined('rpoGlance'), on, 1)).toContain('the man marked READ');
    // Hall of Fame has no tag, so the words say who.
    expect(pbHint(lined('readOption'), on, 0)).toContain(OPTION_CUE.key.read);
    expect(pbHint(lined('rpoGlance'), on, 0)).toContain(OPTION_CUE.key.rpo);
    expect(pbHint(lined('slants'), on, 1)).toBeNull();
    expect(pbHint(lined('power'), on, 1)).toBeNull();
  });

  it('dots: none on a read option, only the men on routes on an RPO', () => {
    const style = DEFAULT_CONTROLS.dots;
    const go = (id: string) => step(step(lined(id), [{ type: 'snap' }], on), [], on);
    expect(catchDots(go('readOption'), on, style)).toEqual([]);
    expect(catchDots(go('rpoGlance'), on, style).map((d) => d.receiverId).sort()).toEqual(['o1', 'o2', 'o4']);
  });
});
