import { describe, expect, it } from 'vitest';
import { DEFAULT_HIGHLIGHT, figureMarks, HIGHLIGHT, involvedIds, parseHighlight, tagText, uniformIds, type PlayFacts, type PlayerSpot } from '../../src/game/highlight';
import { loadHighlight, saveHighlight } from '../../src/client/game/highlight';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const style = (id: string) => HIGHLIGHT.styles.find((s) => s.id === id)!;
const players: PlayerSpot[] = [
  { id: 'o0', side: 'offense', pos: { x: 26, y: 30 } },
  { id: 'o5', side: 'offense', pos: { x: 10, y: 45 } },
  { id: 'o6', side: 'offense', pos: { x: 40, y: 50 } },
  { id: 'd1', side: 'defense', pos: { x: 12, y: 47 } },
  { id: 'd2', side: 'defense', pos: { x: 30, y: 60 } },
];

describe('highlight (J, 2026-12-11: still highlight players involved in the play and especially players you follow)', () => {
  it('offers Rings (the default), Uniform, Tags and Off; a stored id reads back, anything else is the default', () => {
    expect(HIGHLIGHT.styles.map((s) => s.id)).toEqual(['rings', 'uniform', 'tags', 'off']);
    expect(DEFAULT_HIGHLIGHT.id).toBe('rings');
    for (const s of HIGHLIGHT.styles) expect(parseHighlight(s.id)).toBe(s);
    for (const bad of ['', 'Rings', null, 2]) expect(parseHighlight(bad)).toBe(DEFAULT_HIGHLIGHT);
    const s = mem();
    expect(loadHighlight(s as never)).toBe(DEFAULT_HIGHLIGHT);
    saveHighlight(s as never, style('tags'));
    expect(loadHighlight(s as never).id).toBe('tags');
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => {} };
    expect(loadHighlight(broken as never)).toBe(DEFAULT_HIGHLIGHT);
    expect(() => saveHighlight(broken as never, style('off'))).not.toThrow();
  });

  it('the men in the play come from the play state: carrier, target and the defender on him, tackler; none before the snap', () => {
    const pre: PlayFacts = { phase: 'presnap', ball: { status: 'held', carrierId: 'o0' } };
    expect(involvedIds(pre, players).size).toBe(0);
    expect([...involvedIds({ phase: 'live', ball: { status: 'held', carrierId: 'o0' } }, players)]).toEqual(['o0']);
    // in the air to o5: the target and the nearest defender within coverYds (d1, 2.8 yd), not d2
    expect([...involvedIds({ phase: 'live', ball: { status: 'inFlight', targetId: 'o5' } }, players)].sort()).toEqual(['d1', 'o5']);
    // nobody near the target: no defender
    expect([...involvedIds({ phase: 'live', ball: { status: 'inFlight', targetId: 'o6' } }, players)]).toEqual(['o6']);
    // after the catch: carrier and target are the same man, plus his cover man
    expect([...involvedIds({ phase: 'live', ball: { status: 'held', carrierId: 'o5' }, yac: { kind: 'catch', carrierId: 'o5', targetId: 'o5' } }, players)].sort()).toEqual(['d1', 'o5']);
    // the whistle: the tackler; a defender who won the ball (a pick)
    const done: PlayFacts = { phase: 'resolved', ball: { status: 'dead' }, result: { targetId: null, tacklerId: 'd2', winnerId: null } };
    expect([...involvedIds(done, players)]).toEqual(['d2']);
    const pick: PlayFacts = { phase: 'resolved', ball: { status: 'dead' }, result: { targetId: 'o6', tacklerId: null, winnerId: 'd2' } };
    expect([...involvedIds(pick, players)].sort()).toEqual(['d2', 'o6']);
  });

  it('marks by style: Rings rings and glows the followed, rings the play; Uniform rings the play only; Tags tags and brightens; Off nothing', () => {
    const followed = new Set(['o6']);
    const involved = new Set(['o0', 'o6']);
    const rings = figureMarks(style('rings'), followed, involved, true);
    expect(rings.get('o6')).toEqual({ ring: 'followed', glow: style('rings').followed.glow, tag: false });
    expect(rings.get('o0')).toEqual({ ring: 'involved', glow: 0, tag: false });
    const uni = figureMarks(style('uniform'), followed, involved, true);
    expect(uni.get('o0')?.ring).toBe('involved');
    expect(uni.get('o6')?.ring).toBe('involved'); // in his uniform, and in the play
    expect(figureMarks(style('uniform'), followed, new Set(), true).size).toBe(0);
    const tags = figureMarks(style('tags'), followed, involved, true);
    expect(tags.get('o6')).toEqual({ ring: null, glow: style('tags').involved.glow, tag: true });
    expect(tags.get('o0')).toEqual({ ring: null, glow: style('tags').involved.glow, tag: false });
    expect(figureMarks(style('off'), followed, involved, true).size).toBe(0);
    // uniforms on (Broadcast): nothing marked
    for (const s of HIGHLIGHT.styles) expect(figureMarks(s, followed, involved, false).size).toBe(0);
  });

  it('only Uniform keeps followed players out of the paint', () => {
    const f = new Set(['o6', 'd2']);
    expect(uniformIds(style('uniform'), f)).toEqual(f);
    for (const id of ['rings', 'tags', 'off']) expect(uniformIds(style(id), f).size).toBe(0);
  });

  it('a tag is number and name as text, the name cut to maxName', () => {
    expect(tagText(23, 'Okafor')).toBe('#23 Okafor');
    expect(tagText(null, 'Okafor')).toBe('Okafor');
    expect(tagText(7, null)).toBe('#7');
    expect(tagText(null, null)).toBe('');
    expect(tagText(88, 'Abcdefghijklmnopq')).toBe(`#88 ${'Abcdefghijk'}…`);
    expect(tagText(1, '<b>x</b>')).toBe('#1 <b>x</b>'); // drawn as canvas text, never HTML
  });

  it('every color in the config is a color; the ring sizes and opacities are sane', () => {
    for (const r of [HIGHLIGHT.followedRing, HIGHLIGHT.involvedRing]) {
      expect(r.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(r.opacity).toBeGreaterThan(0);
      expect(r.opacity).toBeLessThanOrEqual(1);
    }
    expect(HIGHLIGHT.followedRing.scale).toBeGreaterThan(HIGHLIGHT.involvedRing.scale);
    expect(HIGHLIGHT.followedRing.opacity).toBeGreaterThan(HIGHLIGHT.involvedRing.opacity);
  });
});
