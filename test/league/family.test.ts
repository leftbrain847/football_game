import { describe, expect, it } from 'vitest';
import { DEFAULT_ROUTES } from '../../engine/src';
import { DEFAULT_FAMILY_CONFIG, depthBand, familyOf, routeType, throwBand, throwSeconds } from '../../src/league/adapt/family';
import { baseBook, type PlayProgram, type RouteGene } from '../../src/league/adapt/program';

const lib = (id: string): RouteGene => { const r = DEFAULT_ROUTES.entries.find((x) => x.id === id)!; return { waypoints: r.waypoints.map((w) => ({ ...w })), end: r.end }; };
const book = (): Record<string, PlayProgram> => Object.fromEntries(baseBook().map((p) => [p.id.replace(/^base\./, ''), p]));
const clone = (p: PlayProgram): PlayProgram => JSON.parse(JSON.stringify(p)) as PlayProgram;

describe('concept families', () => {
  it('reads every library route as its type, by shape', () => {
    const want: Record<string, string> = {
      go: 'go', fade: 'go', seam: 'seam', wheel: 'wheel', slant: 'slant', post: 'post', corner: 'corner',
      hitch: 'curl', curl: 'curl', comeback: 'curl', out: 'out', deepOut: 'out', flat: 'flat',
      drag: 'cross', meshDrag: 'cross', in: 'dig', dig: 'dig',
    };
    for (const r of DEFAULT_ROUTES.entries) expect([r.id, routeType(lib(r.id))]).toEqual([r.id, want[r.id]]);
    expect(routeType({ waypoints: [{ dx: 3, dy: -1 }, { dx: 6, dy: 0 }], end: 'continue' })).toBe('screen');
  });

  it('bands depth and time to throw by the config cut points', () => {
    expect(depthBand(lib('flat'))).toBe('short');
    expect(depthBand(lib('dig'))).toBe('medium');
    expect(depthBand(lib('go'))).toBe('deep');
    const b = book();
    expect(throwBand(throwSeconds(b['slants']!, lib('slant')))).toBe('quick');
    expect(throwBand(throwSeconds(b['curlFlat']!, lib('curl')))).toBe('normal');
    // Play-action boot: the fake and the boot hold the ball.
    expect(throwBand(throwSeconds(b['paBoot']!, lib('deepOut')))).toBe('long');
    expect(throwBand(1.49)).toBe('quick');
    expect(throwBand(DEFAULT_FAMILY_CONFIG.longSec)).toBe('long');
  });

  it('classifies the base book', () => {
    const b = book(), fam = (id: string): string => familyOf(b[id]!);
    expect(fam('slants')).toBe('pass:slant/medium/quick');
    expect(fam('fourVerticals')).toBe('pass:seam/deep/normal');
    expect(fam('paBoot')).toBe('pass:out/medium/long');
    expect(fam('drive')).toBe('pass:cross/short/quick');
    // Mesh and smash both throw the corner first: one idea.
    expect(fam('mesh')).toBe(fam('smash'));
    expect(fam('insideZone')).toBe('run:inside_zone');
    expect(fam('sweep')).toBe(fam('toss'));
    expect(fam('counter')).toBe('run:counter');
    expect(fam('draw')).toBe('run:draw');
  });

  it('puts copies and variants of an idea in the same family, whatever their names', () => {
    const slants = book()['slants']!;
    const copy = { ...clone(slants), id: 'team7.2031.2', name: 'Copper Kettle' };
    expect(familyOf(copy)).toBe(familyOf(slants));
    // A variant: the other receivers' routes changed, the primary's bent a little, a different formation.
    const v = clone(copy);
    v.pass!.routes.X = lib('go');
    v.pass!.routes.Y = lib('wheel');
    v.pass!.routes.Z!.waypoints[1]!.dx -= 1;
    v.formation = { receivers: ['WR', 'TE', 'TE', 'WR', 'RB'], qbDepthYds: 5 };
    expect(familyOf(v)).toBe(familyOf(slants));
    // A different primary (the reads reordered to the curl first) is a different idea.
    const w = clone(copy);
    w.pass!.reads = ['Y', 'Z', 'H', 'X', 'RB'];
    expect(familyOf(w)).toBe('pass:curl/medium/normal');
    // A run's side doesn't make it another scheme.
    const iz = clone(book()['insideZone']!);
    iz.run!.side = 'weak';
    expect(familyOf({ ...iz, id: 'x', name: 'y' })).toBe('run:inside_zone');
  });
});
