import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_HUD_FADE, partAlpha, partsWith, popFullMs, popPlan, snapFaded, takesTaps, type HudPart } from '../../src/game/hud_fade';
import { DEFAULT_CONTROL_PLACES, withHudTop } from '../../src/game/control_places';
import { RADAR } from '../../src/game/pointers';
import { DEFAULT_MOVE_CONTROLS } from '../../src/game/moves';

const css = readFileSync('src/client/game/game.css', 'utf8');
const F = DEFAULT_HUD_FADE;

/** The game screen's element for each DOM part (the overlay's controls and pointers are drawn, not styled). */
const SELECTOR: Partial<Record<HudPart, string>> = {
  clock: '.hud-bug',
  scorebug: '.hud-bug',
  situation: '.hud-bug',
  buttons: '.hud-side > :not(.hud-pause)',
  pause: '.hud-side > .hud-pause',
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
    // J, 2026-12-11: the score bug (clock included: it's one small row now) goes to ~35%, still no taps.
    // J, 2026-12-11, later: "Maybe pause and only pause remains visible post snap": the corner buttons leave the dim set
    // (they hide, below); ❚❚ stays.
    expect(partsWith('dim').sort()).toEqual(['clock', 'scorebug', 'situation']);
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
    // J, 2026-12-11: "only pause remains visible post snap": the corner buttons (all but ❚❚) are hidden, no taps; ❚❚ stays, taps.
    expect(dimSel).not.toContain('.hud-side');
    expect(css).toContain(`.game.snap-live ${SELECTOR.buttons} { opacity: 0; visibility: hidden; pointer-events: none; transition: opacity ${F.outMs}ms ease, visibility 0s linear ${F.outMs}ms; }`);
    expect(css).toContain(`.game.snap-live ${SELECTOR.pause} { opacity: ${F.stayAlpha}; pointer-events: auto; transition: opacity ${F.outMs}ms ease; }`);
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

describe('❚❚ (J, 2026-12-11) and the camera toggle (J, 2026-12-22) stay up from snap to whistle, no other corner button', () => {
  it('the corner buttons are hidden and take no taps; ❚❚ stays visible and takes taps', () => {
    expect(F.roles.buttons).toBe('hide');
    expect(partsWith('hide')).toEqual(['buttons']);
    // J, 2026-12-22: the camera toggle too, "visible and tappable during all forms of all game play".
    expect(partsWith('stay')).toEqual(['camera', 'pause']);
    expect(partAlpha('camera', true, false)).toBeGreaterThanOrEqual(0.5);
    expect(takesTaps('camera', true)).toBe(true);
    expect(css).toContain(`.game.snap-live .hud-side > .hud-cam { opacity: ${partAlpha('camera', true, false)}; visibility: visible; pointer-events: auto;`);
    expect(css.indexOf('.game.snap-live .hud-side > .hud-cam {')).toBeGreaterThan(css.indexOf('.game.snap-live .hud-side > :not(.hud-pause) {'));
    expect(partAlpha('buttons', true, false)).toBe(0);
    expect(takesTaps('buttons', true)).toBe(false);
    expect(partAlpha('pause', true, false)).toBe(F.stayAlpha);
    expect(F.stayAlpha).toBeGreaterThan(0);
    expect(takesTaps('pause', true)).toBe(true);
    // Before the snap and after the whistle, all of them are back, full, and take taps.
    for (const p of ['buttons', 'camera', 'pause'] as const) {
      expect(partAlpha(p, false, false)).toBe(1);
      expect(takesTaps(p, false)).toBe(true);
    }
    // The rest of the HUD as before: the bug and faded parts take no taps, controls always do.
    for (const p of [...partsWith('dim'), ...partsWith('fade')]) expect(takesTaps(p, true)).toBe(false);
    for (const p of partsWith('control')) expect(takesTaps(p, true)).toBe(true);
  });

  it('❚❚ is the column\'s own button, and a tap on it opens the pause menu whatever the phase', () => {
    const hud = readFileSync('src/client/game/hud.ts', 'utf8');
    const screen = readFileSync('src/client/game/screen.ts', 'utf8');
    expect(hud).toMatch(/el\('button', \{ className: 'hud-pause', [^}]*onClick: \(\) => this\.onPause\(\) \}\)/);
    // J, 2026-12-21: every button but the camera toggle is in the pause menu (Learn to play adds ?, under ❚❚), so ❚❚ is
    // first in the left column and the camera is on the right, your saved views 1, 2 and 3 beside it before the snap (J, 2026-12-31).
    expect(hud).toMatch(/el\('div', \{ className: 'hud-side' \}, \[pause\]\)/);
    expect(hud).toMatch(/el\('div', \{ className: 'hud-side hud-right' \}, \[this\.camBtn, this\.viewsEl\]\)/);
    expect(hud).toContain('this.leftSide.appendChild(this.helpBtn);');
    expect(screen).toContain('hud.onPausePress(openPause);');
    // openPause has no phase guard: mid-snap it holds the game as the M key does (the game it holds is unchanged:
    // test/game/pause_menu.test.ts).
    const open = screen.slice(screen.indexOf('function openPause(): void {'));
    expect(open.slice(0, open.indexOf('\n  }'))).not.toMatch(/phase|live/);
  });

  // Where ❚❚ is on a screen whose top HUD starts `top` px down: first in the left column, upright and sideways.
  const btn = Number(css.match(/\.game \.hud-pause \{ flex: 0 0 auto; position: relative; width: (\d+)px; height: \1px/)![1]);
  const noNotch = Number(css.match(/--g-top: max\((\d+)px/)![1]);
  const left = Number(css.match(/\.hud-top \{[^}]*left: (\d+)px/)![1]);
  const pauseAt = (_o: 'portrait' | 'landscape', top: number) => ({ x0: left, x1: left + btn, y0: top, y1: top + btn });

  it('no thumb control can be placed under ❚❚, upright or sideways, with or without a notch (footprint plus the gap clear)', () => {
    expect(DEFAULT_CONTROL_PLACES.hudTopPx).toBe(noNotch);
    // No notch (--g-top 8) and an iPhone's ~50 px top inset (--g-top 50): the safe tops move down with the HUD.
    for (const top of [noNotch, 50]) {
      const P = withHudTop(DEFAULT_CONTROL_PLACES, top);
      for (const o of ['portrait', 'landscape'] as const) {
        const s = P.safe[o], R = pauseAt(o, top);
        for (const r of Object.values(P.radiusPx)) {
          // The nearest a control can come: held whole inside the safe area, anywhere along its top-left edge.
          for (let cx = s.side + r; cx <= R.x1 + r + P.gapPx; cx++) {
            const cy = s.top + r;
            const dx = Math.max(R.x0 - cx, 0, cx - R.x1), dy = Math.max(R.y0 - cy, 0, cy - R.y1);
            expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(r + P.gapPx);
          }
        }
      }
    }
    expect(withHudTop(DEFAULT_CONTROL_PLACES, 50).safe.portrait.top).toBe(DEFAULT_CONTROL_PLACES.safe.portrait.top + 50 - noNotch);
    expect(withHudTop(DEFAULT_CONTROL_PLACES, noNotch)).toBe(DEFAULT_CONTROL_PLACES);
    // The screen places and drops the controls with the HUD's top now.
    const screen = readFileSync('src/client/game/screen.ts', 'utf8');
    expect(screen).toContain('const plNow = () => withHudTop(PL, hud.hudTop());');
    expect(screen).toContain('resolvePlaces(places, v.w, v.h, qbScreen(), controlsSide, plNow(), kind)');
    expect(screen).toContain('dropControl(places, d.id, p, w, h, qbScreen(), controlsSide, plNow(), kind)');
  });

  it('the radar (when on) never covers ❚❚, upright or sideways', () => {
    const base = css.match(/\.radar \{ position: absolute; left: (\d+)px; top: calc\(var\(--g-top\) \+ (\d+)px\);[^}]*padding: (\d+)px;[^}]*border: (\d+)px/)!;
    const side = css.match(/@media \(orientation: landscape\)[^]*?\n  \.radar \{ top: calc\(var\(--g-top\) \+ (\d+)px\); \}/)!;
    expect(base).not.toBeNull();
    expect(side).not.toBeNull();
    const [rl, upTop, pad, border] = [1, 2, 3, 4].map((i) => Number(base[i]));
    const frame = 2 * (pad! + border!);
    for (const top of [noNotch, 50]) {
      for (const [o, dy] of [['portrait', upTop!], ['landscape', Number(side[1])]] as const) {
        const R = pauseAt(o, top);
        const radar = { x0: rl!, x1: rl! + RADAR.widthPx + frame, y0: top + dy, y1: top + dy + RADAR.maxHeightPx + frame };
        const apart = radar.x0 >= R.x1 || radar.x1 <= R.x0 || radar.y0 >= R.y1 || radar.y1 <= R.y0;
        expect(apart, `${o} at top ${top}`).toBe(true);
      }
    }
  });
});
