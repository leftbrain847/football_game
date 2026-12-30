/**
 * The title screen's live office (src/client/office_live.ts, office.ts, office_tv.ts): it comes up over the drawing, the
 * TV hangs in it at five reels and not at four, everything is let go on leaving, and the drawing stays when it fails.
 * The page, the renderer and the engine's room are stand-ins; the replay's reels are real snaps.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { FakeNode, fakePage } from './fake_dom';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, gameSeed, isKickRow, newSeason, newWorld, nextWeekGames, playGame } from '../../src/league';
import { entryOf, type ReelEntry } from '../../src/league/store/reels';
import { OFFICE_SOURCES, officeBackdrop } from '../../src/client/office';
import { OFFICE_LIVE, startOfficeLive, type officeParts } from '../../src/client/office_live';
import { OFFICE_TV, tvCrop } from '../../src/client/office_tv';

/** The replay is a stand-in that notes what it was asked; `loaded` says whether this test's page took anything from it. */
const replay = vi.hoisted(() => ({ loaded: false, open: [] as { embed: any; closed: boolean }[] }));
vi.mock('../../src/client/game/replay3d', () => {
  const open = (_reel: unknown, o: { embed: unknown }) => { const r = { embed: o.embed, closed: false }; replay.open.push(r); return () => { r.closed = true; }; };
  return { get openReplay3d() { replay.loaded = true; return open; } };
});

const fr = generateFranchise(31), world = newWorld(fr, { adaptive: true }), season = newSeason(world.franchise, DEFAULT_LEAGUE_SIM_CONFIG), game = nextWeekGames(season)[0]!;
const log = playGame(world.franchise, game.home, game.away, gameSeed(world.franchise, season.year, game.id), { config: DEFAULT_LEAGUE_SIM_CONFIG.game, log: { season: season.year, week: 1 } }).log!;
const snaps: ReelEntry[] = log.plays.map((p, i) => (isKickRow(p) ? -1 : i)).filter((i) => i >= 0).slice(0, 5).map((i) => entryOf(log, i, { world: 't', season: season.year, row: i }, `snap ${i}`));
const shelf = (n: number) => async () => snaps.slice(0, n).map((e) => ({ entries: [e] }));

let page: ReturnType<typeof fakePage>, frames: Map<number, (t: number) => void>, calls: string[], pens: string[][], sizes: { w: number; h: number }, room: { ready: boolean; view: { ready: boolean } }, throwAt: string | null, hour: number;
const doc = (): any => document;

/** The engine's room and the renderer, noting each call. */
const parts = (): typeof officeParts => ({
  renderer: () => {
    if (throwAt === 'renderer') throw new Error('no WebGL');
    return { setPixelRatio: () => {}, setSize: (w: number, h: number, css: boolean) => calls.push(`size ${w}x${h} ${css}`), render: () => { if (throwAt === 'render') throw new Error('gave out'); calls.push('render'); }, dispose: () => calls.push('renderer.dispose'), forceContextLoss: () => calls.push('context.free') };
  },
  office: () => Object.assign(room, {
    scene: {}, camera: {}, tv: false, lean: () => {},
    resize: (w: number, h: number) => calls.push(`resize ${w}x${h}`), setTime: (d: Date) => { calls.push(`time ${d.getHours()}`); return true; }, update: () => {},
    still: (on: boolean) => calls.push(`still ${on}`), hangTv: () => calls.push('hangTv'), tvPicture: (c: unknown) => calls.push(c ? 'picture' : 'dark'), tvFrame: (now?: boolean) => { calls.push(now ? 'tvFrame now' : 'tvFrame'); return true; },
    dispose: () => calls.push('office.dispose'),
  }) as never,
  tvStill: (c) => { calls.push('drawTvStill'); return c; },
});
const source = (reels: number): typeof OFFICE_SOURCES => ({
  startMs: 80, reels: shelf(reels), now: () => new Date(2026, 11, 29, hour),
  live: async () => ({ startOfficeLive: (host: HTMLElement, o: object) => startOfficeLive(host, o, parts()) }) as never,
});

/** Draw `n` frames. */
const draw = (n = 1): void => { for (let i = 0; i < n; i++) { const now = [...frames.values()]; frames.clear(); for (const f of now) f(performance.now()); } };
/** Let `ms` pass, drawing as it goes, and every load finish. */
const pass = async (ms: number): Promise<void> => {
  for (let t = 0; t < ms; t += 50) { await vi.advanceTimersByTimeAsync(50); draw(); }
};
const settle = async (): Promise<void> => { await vi.dynamicImportSettled(); await pass(100); };
const show = (b: HTMLElement): FakeNode => { page.app.replaceChildren(b as unknown as FakeNode); return b as unknown as FakeNode; };
const count = (c: string): number => calls.filter((x) => x === c).length;

beforeEach(() => {
  vi.useFakeTimers();
  page = fakePage();
  calls = []; pens = []; frames = new Map(); sizes = { w: 430, h: 932 }; room = { ready: true, view: { ready: true } }; throwAt = null; hour = 12;
  replay.loaded = false; replay.open.length = 0;
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { frames.set(++id, f); return id; });
  vi.stubGlobal('cancelAnimationFrame', (i: number) => { frames.delete(i); });
  Object.assign(window, { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, devicePixelRatio: 3 });
  doc().hidden = false;
  const make = doc().createElement;
  doc().createElement = (t: string) => {
    const n = make(t);
    if (t === 'canvas') {
      const pen: string[] = [];
      Object.assign(n, { width: 300, height: 150, getContext: () => ({ set fillStyle(c: string) { pen.push(c); }, fillRect: (...a: number[]) => pen.push(`fill ${a}`), drawImage: (_c: unknown, ...a: number[]) => { pen.push(`draw ${a.map((v) => Math.round(v))}`); calls.push('copy'); } }) });
      Object.defineProperty(n, 'clientWidth', { get: () => sizes.w });
      Object.defineProperty(n, 'clientHeight', { get: () => sizes.h });
      pens.push(pen);
    }
    return n;
  };
  // On the page means under the document, however deep (the stand-in only looks one step up).
  vi.spyOn(FakeNode.prototype, 'isConnected', 'get').mockImplementation(function (this: FakeNode) { let n: FakeNode | null = this; while (n.parent) n = n.parent; return n === page.doc; });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); page.restore(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('the live office', () => {
  it('nothing 3D is loaded up front: the menu shows with the drawing, the office\'s code comes after', async () => {
    const src = readFileSync('src/client/office.ts', 'utf8') + readFileSync('src/client/office_tv.ts', 'utf8') + readFileSync('src/client/menu.ts', 'utf8');
    for (const line of src.split('\n').filter((l) => /^import (?!type)/.test(l))) expect(line).not.toMatch(/office_live|replay3d|3d_engine|'three/);
    let asked = 0;
    const from = { ...source(0), live: async () => { asked++; return source(0).live(); } };
    const b = show(officeBackdrop(from));
    expect(asked).toBe(0);
    expect(b.byClass('office-frame').length).toBe(1);
    await pass(200);
    expect(asked).toBe(1);
  });

  it('comes up over the drawing once its first full picture is ready, sized by CSS, and again after a new screen shape', async () => {
    room.ready = false;
    const b = show(officeBackdrop(source(0))), box = b.byClass('office-live')[0]!;
    await pass(400);
    expect(calls).toContain('size 430x932 false');
    expect(box.has('up')).toBe(false);
    room.ready = true;
    await pass(100);
    expect(box.has('up')).toBe(true);
    sizes = { w: 932, h: 430 }; room.view.ready = false;
    await pass(100);
    expect(calls).toContain('resize 932x430');
    expect(box.has('up')).toBe(false);
    room.view.ready = true;
    await pass(100);
    expect(box.has('up')).toBe(true);
  });

  it('is lit by the player\'s clock, at the start and once a minute', async () => {
    show(officeBackdrop(source(0)));
    await pass(300);
    expect(calls.filter((c) => c.startsWith('time'))).toEqual(['time 12']);
    hour = 19;
    await pass(OFFICE_LIVE.clockMs);
    expect(calls.filter((c) => c.startsWith('time'))).toEqual(['time 12', 'time 19']);
  });

  it('draws nothing while the page is hidden, and picks up with the hour when it shows again', async () => {
    show(officeBackdrop(source(0)));
    await pass(300);
    doc().hidden = true; page.doc.fire('visibilitychange');
    const n = count('render');
    hour = 22;
    await pass(OFFICE_LIVE.clockMs + 1000);
    expect(count('render')).toBe(n);
    expect(calls).not.toContain('time 22');
    doc().hidden = false; page.doc.fire('visibilitychange');
    await pass(200);
    expect(count('render')).toBeGreaterThan(n);
    expect(calls).toContain('time 22');
  });

  it('leaving the title screen stops the loop and lets go of the office, the renderer and its context', async () => {
    show(officeBackdrop(source(0)));
    await pass(300);
    page.app.replaceChildren();
    await pass(1000);
    for (const c of ['office.dispose', 'renderer.dispose', 'context.free']) expect(count(c)).toBe(1);
    expect(frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaving with the page hidden lets go of it too', async () => {
    show(officeBackdrop(source(0)));
    await pass(300);
    doc().hidden = true; page.doc.fire('visibilitychange');
    page.app.replaceChildren();
    await pass(1000);
    expect(count('office.dispose')).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('left before its code arrived, it never starts', async () => {
    show(officeBackdrop(source(5)));
    page.app.replaceChildren();
    await pass(2000);
    expect(calls).toEqual([]);
    expect(replay.loaded).toBe(false);
  });

  it.each(['import', 'renderer', 'render'])('the drawing stays, with its own TV, when the 3D fails (%s)', async (what) => {
    throwAt = what;
    const from = source(5);
    if (what === 'import') from.live = async () => { throw new Error('no such file'); };
    const b = show(officeBackdrop(from));
    await pass(1000); await settle();
    expect(b.byClass('office-frame').length).toBe(1);
    expect(b.byClass('office-live')[0]!.has('up')).toBe(false);
    expect(b.byClass('office-live')[0]!.children.length).toBe(0);
    expect(b.byClass('office-tv')[0]!.hidden).toBe(false);
    expect(replay.open.at(-1)!.embed.host).toBe(b.byClass('office-tv-screen')[0]);
    expect(replay.open.at(-1)!.embed.frame).toBeUndefined();
  });
});

describe('the live office\'s TV', () => {
  it('four reels: never hung, and no replay code loaded', async () => {
    const b = show(officeBackdrop(source(4)));
    await pass(3000); await settle();
    expect(b.byClass('office-live')[0]!.has('up')).toBe(true);
    expect(calls).not.toContain('hangTv');
    expect(replay.loaded).toBe(false);
    expect(b.byClass('office-tv')[0]!.hidden).toBe(true);
  });

  it('five reels: hung once, on one 512x288 canvas, the drawn TV left off', async () => {
    const b = show(officeBackdrop(source(5)));
    await pass(1000); await settle();
    expect(replay.loaded).toBe(true);
    expect(count('hangTv')).toBe(1);
    expect(count('picture')).toBe(1);
    expect(OFFICE_LIVE.tv).toEqual({ w: 512, h: 288 });
    expect(b.byClass('office-tv')[0]!.hidden).toBe(true);
    const e = replay.open[0]!.embed;
    expect(replay.open.length).toBe(1);
    expect(e.host).toBe(b.byClass('office-tv-feed')[0]);
    expect(e.look).toBe('broadcast');
    expect(e.fps).toBe(30);
  });

  it('each drawn frame is copied, its middle filling the set, and shown in the same call', async () => {
    show(officeBackdrop(source(5)));
    await pass(1000); await settle();
    calls.length = 0;
    replay.open[0]!.embed.frame({ width: 512, height: 288 });
    expect(calls).toEqual(['copy', 'tvFrame']);
    const c = tvCrop(512, 288);
    expect(c.w).toBeCloseTo(512 / 1.55, 6);
    expect(c.w / c.h).toBeCloseTo(16 / 9, 6);
    expect(c.x).toBeCloseTo((512 - c.w) / 2, 6);
    expect(c.y + c.h).toBeLessThanOrEqual(288);
    expect(pens.flat()).toContain(`draw ${[c.x, c.y, c.w, c.h, 0, 0, 512, 288].map((v) => Math.round(v))}`);
  });

  it('a snap over: its field is closed, the set goes black, then the next snap opens', async () => {
    show(officeBackdrop(source(5)));
    await pass(1000); await settle();
    await pass(10_000);
    calls.length = 0;
    replay.open[0]!.embed.end();
    expect(replay.open[0]!.closed).toBe(true);
    expect(calls).toEqual(['tvFrame now']);
    expect(replay.open.length).toBe(1);
    await pass(OFFICE_TV.gapMs + 100);
    expect(replay.open.length).toBe(2);
    // the first snap's time limit went with it: the second is not cut short by it
    await pass(OFFICE_TV.maxSnapMs - 1000);
    expect(replay.open.length).toBe(2);
    await pass(2000);
    expect(replay.open.length).toBe(3);
    expect(replay.open.map((r) => r.closed)).toEqual([true, true, false]);
  }, 60_000);

  it('snaps that won\'t replay are passed over, and with none left the set goes dark', async () => {
    const from = source(5);
    from.reels = async () => Array.from({ length: 5 }, () => ({ entries: [{ label: 'from another version' } as unknown as ReelEntry] }));
    show(officeBackdrop(from));
    await pass(1000); await settle();
    expect(replay.open.length).toBe(0);
    expect(count('dark')).toBe(1);
    const mixed = source(5);
    mixed.reels = async () => [{ entries: [{ label: 'old' } as unknown as ReelEntry, snaps[0]!] }, ...Array.from({ length: 4 }, () => ({ entries: [] }))];
    show(officeBackdrop(mixed));
    await pass(1000); await settle();
    expect(replay.open.length).toBe(1);
  });

  it('leaving closes the field, then the office, and nothing runs on', async () => {
    show(officeBackdrop(source(5)));
    await pass(1000); await settle();
    page.app.replaceChildren();
    await pass(1000);
    expect(replay.open.every((r) => r.closed)).toBe(true);
    expect(count('office.dispose')).toBe(1);
    expect(frames.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('the 3D taken away later: the field closes and the drawing takes over, its TV on', async () => {
    const b = show(officeBackdrop(source(5)));
    await pass(1000); await settle();
    b.byClass('office-live-canvas')[0]!.fire('webglcontextlost');
    await settle();
    expect(replay.open[0]!.closed).toBe(true);
    expect(count('office.dispose')).toBe(1);
    expect(b.byClass('office-live')[0]!.has('up')).toBe(false);
    expect(b.byClass('office-tv')[0]!.hidden).toBe(false);
    expect(replay.open.at(-1)!.embed.host).toBe(b.byClass('office-tv-screen')[0]);
  });

  it('less motion: the room holds still and the set hangs with one still field, no replay code', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    show(officeBackdrop(source(5)));
    await pass(1000); await settle();
    expect(calls).toContain('still true');
    expect(count('hangTv')).toBe(1);
    expect(count('drawTvStill')).toBe(1);
    expect(replay.loaded).toBe(false);
  });
});

describe('the replay\'s small screen', () => {
  const src = readFileSync('src/client/game/replay3d.ts', 'utf8');
  it('hands over each frame straight after it is drawn, and gives its 3D context back when it closes', () => {
    const drawn = src.indexOf('venue.render(simDt)'), handed = src.indexOf('o.embed.frame?.(canvas)');
    expect(drawn).toBeGreaterThan(0);
    expect(handed).toBeGreaterThan(drawn);
    expect(src.slice(drawn, handed)).not.toMatch(/requestAnimationFrame|await|setTimeout/);
    expect(src).toContain('if (o.embed) venue.renderer.forceContextLoss();');
  });
});
