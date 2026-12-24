import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * After the whistle no words lie over other words or over the thumbs' controls (found playing it, 2026-12-23): the
 * coach's note sat on the stick and the d-pad, the move's word on the result, and the hint ran under a docked picker.
 */
const css = readFileSync('src/client/game/game.css', 'utf8');
const px = (selector: string): number => {
  const line = css.split('\n').find((l) => l.trim().startsWith(selector) && l.includes('top: calc(27% + '));
  return Number(/calc\(27% \+ (\d+)px\)/.exec(line ?? '')?.[1] ?? NaN);
};

describe('words after the whistle', () => {
  it('upright they stack under the result with room for a line each: the word, the note, the milestone', () => {
    // The result's head (30 px type) and a two-line detail end about 95 px below its top.
    const word = px('.game:has(.hud-banner.show) .hud-pop'), note = px('.game:not(.tutorial):not(.rep) .hud-note'), mile = px('.game:not(.tutorial):not(.rep) .hud-mile');
    expect(word).toBeGreaterThanOrEqual(95);
    expect(note - word).toBeGreaterThanOrEqual(44);
    // (A note can take two lines.)
    expect(mile - note).toBeGreaterThanOrEqual(54);
    // The stick and the d-pad start 562 px down an 844 px phone.
    expect(0.27 * 844 + mile + 36).toBeLessThan(562);
  });
  it('sideways the result replaces the word, and the hint keeps to the field beside a docked card', () => {
    const wide = css.slice(css.indexOf('@media (orientation: landscape) and (max-height: 560px)'));
    expect(wide).toMatch(/\.game:has\(\.hud-banner\.show\) \.hud-pop \{ visibility: hidden; \}/);
    expect(wide).toMatch(/\.hud-mile \{ bottom: auto; top: calc\(var\(--g-row\) - 4px\); \}/);
    expect(wide).toMatch(/:has\(\.hud-bottom > :is\(\.picker, \.route-chips:not\(\.carrier-only\)\)\) \.hud-hint \{ left: calc\(\(100% - var\(--g-panel\)\) \/ 2\)/);
  });
});
