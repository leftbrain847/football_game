import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { callTimeout, DEFAULT_GAME_CONFIG, resolveConfig } from '../../engine/src';
import { clockWords, newGame } from '../../src/game';
import { bugClock, DEFAULT_SCORE_BUG, timeoutPips, timeoutWords } from '../../src/game/score_bug';

const css = readFileSync('src/client/game/game.css', 'utf8');
const cfg = resolveConfig(DEFAULT_GAME_CONFIG);
const B = DEFAULT_SCORE_BUG;

describe('the TV score bug (J, 2026-12-11)', () => {
  it('carries every fact the old situation line did: period, time, both sides’ timeouts, the hurry-up', () => {
    const g = newGame(1, DEFAULT_GAME_CONFIG, true);
    const clock = callTimeout(g.clock!, 1, cfg);
    const b = bugClock(g.series, clock, cfg, 'Hurry-up');
    expect(b).toEqual({ time: 'Q1 5:00', hurry: 'Hurry-up', timeouts: [3, 2], max: cfg.clock.timeoutsPerHalf });
    // The same words the line had, apart.
    expect(clockWords(g.series, clock, cfg, 'Hurry-up')).toBe(`${b.time} · TO ${b.timeouts[0]}–${b.timeouts[1]} · ${b.hurry}`);
    expect(bugClock(g.series, clock, cfg).hurry).toBeNull();
  });

  it('timeouts are pips: one per timeout of the half, the ones left lit', () => {
    expect(timeoutPips(2, 3)).toEqual([true, true, false]);
    expect(timeoutPips(0, 3)).toEqual([false, false, false]);
    expect(timeoutPips(3, 3)).toEqual([true, true, true]);
    expect(timeoutPips(1, 0)).toEqual([]);
    expect(timeoutWords(1)).toBe('1 timeout left');
    expect(timeoutWords(0)).toBe('0 timeouts left');
  });

  it('game.css sizes the bug from the config', () => {
    const vars = css.match(/^\.game \{ --bug-text: [^}]*\}/m)?.[0] ?? '';
    expect(vars).toContain(`--bug-text: ${B.upright.textPx}px;`);
    expect(vars).toContain(`--bug-score: ${B.upright.scorePx}px;`);
    expect(vars).toContain(`--bug-logo: ${B.upright.logoPx}px;`);
    expect(vars).toContain(`--bug-h: ${B.heightPx}px;`);
    expect(vars).toContain(`--bug-pip-w: ${B.pipW}px; --bug-pip-h: ${B.pipH}px; --bug-pip-gap: ${B.pipGap}px;`);
    expect(vars).toContain(`--bug-bg: rgba(8, 11, 16, ${B.restBgAlpha});`);
    // Held sideways: bigger type, bottom centre, the widest share, lifted over Watch's row.
    expect(css).toContain(`.game { --bug-text: ${B.textPx}px; --bug-score: ${B.scorePx}px; --bug-logo: ${B.logoPx}px; }`);
    expect(css).toContain(`.hud-bug { top: auto; bottom: max(${B.bottomPx}px, var(--safe-b)); max-width: ${Math.round(B.maxWidthShare * 100)}%; }`);
    expect(css).toContain(`.hud-bug { bottom: calc(max(${B.bottomPx}px, var(--safe-b)) + ${B.liftPx}px); }`);
    expect(css).toContain(`@container (max-width: ${B.noLogoBelowPx}px) { .bug-logo { display: none; }`);
    expect(css).toContain(`@container (max-width: ${B.narrow.belowPx}px) { .hud-bug { font-size: ${B.narrow.textPx}px; } .bug-score { font-size: ${B.narrow.scorePx}px; } }`);
  });

  it('is translucent, never a blur box, and takes no taps (the field under it does)', () => {
    const rule = css.match(/^\.hud-bug \{[^}]*\}/m)?.[0] ?? '';
    expect(rule).toContain('background: var(--bug-bg)');
    expect(rule).toContain('pointer-events: none');
    expect(rule).not.toContain('backdrop-filter');
    expect(B.restBgAlpha).toBeLessThan(1);
    expect(B.heightPx).toBeLessThanOrEqual(32);
  });
});
