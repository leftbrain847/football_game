import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_HUD_FADE, partAlpha, partsWith, popFullMs, popPlan, snapFaded, type HudPart } from '../../src/game/hud_fade';
import { DEFAULT_MOVE_CONTROLS } from '../../src/game/moves';

const css = readFileSync('src/client/game/game.css', 'utf8');
const F = DEFAULT_HUD_FADE;

/** The game screen's element for each DOM part (the overlay's controls and pointers are drawn, not styled). */
const SELECTOR: Partial<Record<HudPart, string>> = {
  clock: '.hud-bug',
  scorebug: '.hud-bug',
  situation: '.hud-bug',
  buttons: '.hud-side',
  banner: '.hud-banner.show',
  note: '.hud-note.show',
  milestone: '.hud-mile.show',
  facecam: '.facecam',
  helpCallout: '.help-callout',
};

describe('the snap fade (J, 2026-12-06)', () => {
  it('fades only while the ball is live', () => {
    expect(snapFaded('live')).toBe(true);
    for (const p of ['presnap', 'dead', 'over', 'result']) expect(snapFaded(p)).toBe(false);
    expect(snapFaded('live', { ...F, enabled: false })).toBe(false);
  });

  it('keeps the words, dims the score bug and the corner buttons, fades the rest near transparent, dims idle controls', () => {
    expect(F.roles.pop).toBe('keep');
    // J, 2026-12-11: the score bug (clock included: it's one small row now) and the corner buttons go to ~35%, still no taps.
    expect(partsWith('dim').sort()).toEqual(['buttons', 'clock', 'scorebug', 'situation']);
    expect(F.dimAlpha).toBeGreaterThanOrEqual(0.25);
    expect(F.dimAlpha).toBeLessThanOrEqual(0.45);
    for (const p of partsWith('dim')) {
      expect(partAlpha(p, true, false)).toBe(F.dimAlpha);
      expect(partAlpha(p, false, false)).toBe(1);
    }
    expect(F.fadeAlpha).toBeGreaterThanOrEqual(0);
    expect(F.fadeAlpha).toBeLessThanOrEqual(0.12);
    for (const p of partsWith('fade')) {
      expect(partAlpha(p, true, false)).toBe(F.fadeAlpha);
      expect(partAlpha(p, false, false)).toBe(1);
    }
    for (const p of partsWith('keep')) expect(partAlpha(p, true, false)).toBe(1);
    expect(partsWith('control').sort()).toEqual(['pad', 'radar', 'slingRing', 'stick']);
    for (const p of partsWith('control')) {
      expect(partAlpha(p, true, false)).toBe(F.controlIdleAlpha);
      expect(partAlpha(p, true, true)).toBe(1); // under a finger, or showing its feedback
    }
  });

  it('game.css fades every faded part to the config, dims the bug and buttons (no taps), and uses its timings', () => {
    const rule = css.match(/\.game\.snap-live :is\(([^)]*)\) \{ opacity: ([\d.]+); pointer-events: none; transition: opacity (\d+)ms/);
    expect(rule).not.toBeNull();
    const sel = rule![1]!.split(',').map((s) => s.trim());
    for (const p of partsWith('fade')) if (SELECTOR[p]) expect(sel).toContain(SELECTOR[p]);
    expect(Number(rule![2])).toBe(F.fadeAlpha);
    expect(Number(rule![3])).toBe(F.outMs);
    const dim = css.match(/\.game\.snap-live :is\(([^)]*)\) \{ opacity: ([\d.]+); pointer-events: none; transition: opacity (\d+)ms ease; \}/g)?.map((r) => r.match(/:is\(([^)]*)\) \{ opacity: ([\d.]+); pointer-events: none; transition: opacity (\d+)ms/)!).find((m) => Number(m[2]) === F.dimAlpha);
    expect(dim).toBeDefined();
    const dimSel = dim![1]!.split(',').map((s) => s.trim());
    for (const p of partsWith('dim')) expect(dimSel).toContain(SELECTOR[p]);
    expect(Number(dim![2])).toBe(F.dimAlpha);
    expect(Number(dim![3])).toBe(F.outMs);
    // Dimmed, not gone: nothing on the bug is hidden while the ball is live; the corner buttons take no taps (J, 2026-12-06).
    expect(css).not.toMatch(/snap-live[^{]*(\.situation|\.bug-clock|\.sit-|\.bug-team)/);
    expect(dimSel).toContain('.hud-side');
    expect(css).toContain(`.game.snap-live .radar { opacity: ${F.controlIdleAlpha}; transition: opacity ${F.outMs}ms`);
    expect(css).toMatch(new RegExp(`\\.hud-bug, \\.hud-side, [^{]*\\{ transition: opacity ${F.backMs}ms`));
    expect(css).not.toMatch(/snap-live[^{]*hud-pop/);
    // Reduced motion: no fade transition.
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.hud-bug, \.hud-side[^}]*transition: none/);
  });
});

describe('the pop words stay readable', () => {
  it('a move word is up at full for its hold, then fades', () => {
    const plan = popPlan(DEFAULT_MOVE_CONTROLS.calloutMs);
    expect(DEFAULT_MOVE_CONTROLS.calloutMs).toBeGreaterThanOrEqual(1200);
    expect(popFullMs(plan)).toBeCloseTo(DEFAULT_MOVE_CONTROLS.calloutMs, 6);
    expect(plan.totalMs).toBe(F.pop.inMs + DEFAULT_MOVE_CONTROLS.calloutMs + F.pop.outMs);
    expect(plan.frames[0]!.offset).toBe(0);
    expect(plan.frames.at(-1)!).toMatchObject({ offset: 1, opacity: 0 });
    const offs = plan.frames.map((f) => f.offset);
    expect([...offs].sort((a, b) => a - b)).toEqual(offs);
    // Before: a 0.9 s animation at full from 14% to 75%, about 0.55 s.
    expect(popFullMs(plan)).toBeGreaterThan(0.55 * 1000 * 2);
  });

  it('with reduced motion: no scale or drift, on at once, same hold', () => {
    const plan = popPlan(1400, true);
    expect(plan.frames.every((f) => f.scale === 1 && f.y === 0)).toBe(true);
    expect(plan.frames[0]!.opacity).toBe(1);
    expect(popFullMs(plan)).toBeCloseTo(1400, 6);
  });

  it('uses the config hold when none is given', () => {
    expect(popFullMs(popPlan())).toBeCloseTo(F.pop.holdMs, 6);
  });
});
