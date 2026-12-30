import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = (path: string): string => readFileSync(new URL(`../../src/client/${path}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the drive strip keeps to itself', () => {
  // Its stylesheet is in every page's, and the design system's stat tiles have the same names: a rule on the bare name
  // squeezed them into a row that spilled out of its cards on a phone (2026-12-30).
  it('styles stat tiles only inside the strip', () => {
    const rules = [...css('game/presentation/drive_story.css').matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1]!.split(',').map((s) => s.trim()));
    const tiles = rules.filter((s) => /\.ds-stats?(?![\w-])/.test(s));
    expect(tiles.length).toBeGreaterThan(0);
    for (const s of tiles) expect(s).toMatch(/^\.ds-strip\s/);
    expect(css('ds/components.css')).toMatch(/\.ds-stats\s*\{/);
  });
});
