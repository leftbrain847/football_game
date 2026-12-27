/**
 * Adjusted overall is for the overseer only (docs/decisions/adjusted_overall.md): nothing a coach, a staff or the AI
 * reads may import `src/league/adjusted`. Every source file is read; only the files named here may import it, and none
 * of them decides anything for a team. A new importer fails this test until it is listed with its reason.
 */
import { describe, expect, it } from 'vitest';

const FOLDER = 'src/league/adjusted';

/** Who may import it, and why none of them is a coach. */
const MAY_IMPORT: Record<string, string> = {
  'src/league/world.ts': 'stores each season\'s weights on the world and runs the measurement after the offseason is over; reads none of it',
  'src/league/config.ts': 'the type of the optional `LeagueSimConfig.adjusted` setting',
  'src/client/league/what_pays.ts': 'the commissioner\'s page and the Roster column',
};

/** Every source file's text, by repo path. */
const SOURCES: Record<string, string> = Object.fromEntries(Object.entries({
  ...import.meta.glob<string>('../../src/**/*.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../../engine/src/**/*.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../../sims/**/*.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../../reddit/**/*.ts', { query: '?raw', import: 'default', eager: true }),
}).map(([k, v]) => [k.replace(/^(\.\.\/)+/, ''), v]));

/** A relative import resolved against the file that makes it, as a repo path. */
function resolved(file: string, spec: string): string {
  if (!spec.startsWith('.')) return spec;
  const parts = file.split('/').slice(0, -1);
  for (const seg of spec.split('/')) { if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg); }
  return parts.join('/');
}

/** Every module a file imports or re-exports. */
const importsOf = (file: string): string[] => [...SOURCES[file]!.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)].map((m) => resolved(file, m[1]!));

describe('adjusted overall is the overseer\'s alone', () => {
  const files = Object.keys(SOURCES);
  const importers = files.filter((f) => !f.startsWith(`${FOLDER}/`)).filter((f) => importsOf(f).some((i) => i === FOLDER || i.startsWith(`${FOLDER}/`)));

  it('only the listed files import it', () => {
    expect(files.length).toBeGreaterThan(500);
    expect(importers.sort()).toEqual(Object.keys(MAY_IMPORT).sort());
  });

  it('no staff code is among them: the usage model, adapt, the draft, depth charts, the offseason, the franchise', () => {
    const coaches = ['src/league/usage/', 'src/league/adapt/', 'src/league/offseason.ts', 'src/league/match.ts', 'src/league/season.ts', 'src/franchise/', 'engine/'];
    for (const f of Object.keys(MAY_IMPORT)) expect(coaches.some((c) => f.startsWith(c))).toBe(false);
    // Nor does any staff file read the weights off the world it is handed (`LeagueWorld.adjusted`).
    for (const f of files) if (coaches.some((c) => f.startsWith(c))) expect(SOURCES[f], f).not.toMatch(/\.adjusted\b/);
    // world.ts is the one league file: it may store and run the measurement, never read a weight or an adjusted overall.
    const world = SOURCES['src/league/world.ts']!;
    for (const name of ['adjustedOverall', 'weightsOf', 'weightHistory', 'paysView', 'positionMeans']) expect(world).not.toContain(name);
  });

  it('the index of the league does not hand it on', () => {
    expect(SOURCES['src/league/index.ts']).not.toContain('adjusted');
  });
});
