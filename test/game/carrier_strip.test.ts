import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { betweenThumbs } from '../../src/game/carrier_strip';

/** Held sideways, the Carrier row alone is a strip between the thumbs: it takes no half of the screen and lifts no control. */
describe('the Carrier row held sideways', () => {
  const field = { left: 0, right: 844 };
  it('leaves the controls where they are when it sits between them, not when it reaches a corner', () => {
    expect(betweenThumbs({ left: 250, right: 600 }, field)).toBe(true);
    expect(betweenThumbs({ left: 10, right: 380 }, { left: 0, right: 390 })).toBe(false);
    expect(betweenThumbs({ left: 250, right: 760 }, field)).toBe(false);
    expect(betweenThumbs({ left: 100, right: 600 }, field)).toBe(false);
    // Six men to pick from at 932 px, measured in a browser.
    expect(betweenThumbs({ left: 182, right: 750 }, { left: 0, right: 932 })).toBe(true);
  });
  it('does not dock as a panel, so the field keeps its width; a route card and a picker still do', () => {
    const css = readFileSync('src/client/game/game.css', 'utf8');
    const docks = css.split('\n').filter((l) => l.includes('var(--g-panel)') && l.includes(':has('));
    expect(docks.length).toBeGreaterThanOrEqual(2);
    for (const l of docks) expect(l).toContain(':is(.picker, .route-chips:not(.carrier-only))');
  });
});
