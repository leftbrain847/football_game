/**
 * The d-pad's play picker (src/game/pad_plays.ts, docs/decisions/pad_play_map.md): every direction in every formation
 * on every book the game offers ends in a play from that book, and each direction's rule holds.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, resolveConfig, type DeepPartial, type GameConfig, type LayeredConfig, type PlaySetup, type ResolvedConfig } from '../../engine/src';
import { DEFAULT_PAD_PLAYS, padPick, playFacts, type PadDirection, type PadFormation, type PadPlay } from '../../src/game/pad_plays';
import { oklahomaBase, oklahomaLayer, OKLAHOMA } from '../../src/game/oklahoma';
import { DEFAULT_TUTORIAL } from '../../src/game/tutorial';
import { LeagueGame } from '../../src/game/league_game';
import { bookPrograms, staffBookPlays } from '../../src/game/staff_book';
import type { GameState } from '../../src/game/session';
import { startJob } from '../../src/league';
import { programOf, starterMen, type PlayDesign } from '../../src/league/adapt/design';
import { DESIGN_PRESETS } from '../../src/league/adapt/presets';
import { compileProgram, type PlayProgram } from '../../src/league/adapt/program';
import { parityGames } from '../league/stepper_fixtures';

const DIRECTIONS: readonly PadDirection[] = ['up', 'upRight', 'right', 'downRight', 'down', 'downLeft', 'left', 'upLeft'];
type Layer = DeepPartial<LayeredConfig>;

const setup: PlaySetup = { seed: 11, down: 1, distance: 10, yardsToGoal: 65 };
const engine = DEFAULT_GAME_CONFIG.plays.entries;
const enginePlays = new Set(engine.map((p) => p.id));

const drawn = (id: string, kind: 'pass' | 'run'): PlayDesign => ({
  id, name: id, kind, men: starterMen().map((m, i) => ({ ...m, route: kind === 'pass' && i === 0 ? { kind: 'library', id: 'post' } : null })),
  qb: { x: 0, y: -5 }, unbalanced: 0,
  pass: { action: 'drop', fake: null, reads: [0] },
  run: { scheme: 'insideZone', dir: 1, carrier: 4, path: null },
});
const presetDesigns: PlayProgram[] = DESIGN_PRESETS.map((p, i) => programOf(p.apply(drawn(`user.${i + 1}`, 'pass'))));
const presetRuns: PlayProgram[] = DESIGN_PRESETS.map((p, i) => programOf(p.apply(drawn(`user.${i + 20}`, 'run'))));
/** A run whose path the user drew, wide to the right. */
const drawnRun = programOf({ ...drawn('user.40', 'run'), run: { scheme: 'insideZone', dir: 1, carrier: 4, path: [{ x: 8, y: -2 }, { x: 9, y: 4 }] } });

/** Every formation a snap can be set up in: the standard one, the personnel and alignments programs draw, the lessons. */
const personnel = (receivers: string[], qbDepthYds = 5): Layer => ({ formation: { receiverRoles: [...receivers, 'WR', 'WR', 'TE', 'WR', 'RB'], qbDepthYds } }) as Layer;
const FORMATIONS: Record<string, { base?: GameConfig; layers: Layer[] }> = {
  standard: { layers: [] },
  'unbalanced left': { layers: [{ formation: { unbalanced: -1 } }] },
  'unbalanced right': { layers: [{ formation: { unbalanced: 1 } }] },
  'under center': { layers: [personnel(['WR', 'WR', 'TE', 'WR', 'RB'], 1)] },
  'deep shotgun': { layers: [personnel(['WR', 'WR', 'TE', 'WR', 'RB'], 7)] },
  'two backs': { layers: [personnel(['WR', 'WR', 'TE', 'RB', 'RB'])] },
  'two tight ends': { layers: [personnel(['WR', 'WR', 'TE', 'TE', 'RB'])] },
  'four wide': { layers: [personnel(['WR', 'WR', 'WR', 'WR', 'RB'])] },
  'one wide': { layers: [personnel(['WR', 'TE', 'TE', 'RB', 'RB'])] },
  'no back': { layers: [personnel(['WR', 'WR', 'TE', 'WR', 'WR'])] },
  ...Object.fromEntries(presetDesigns.map((p, i) => [`designer: ${DESIGN_PRESETS[i]!.label}`, { layers: [{ formation: compileProgram(p, 1, 0).formation } as Layer] }])),
  ...Object.fromEntries(DEFAULT_TUTORIAL.lessons.map((l) => [`lesson: ${l.id}`, { layers: [DEFAULT_TUTORIAL.base, l.layer] as Layer[] }])),
  'Oklahoma Run': { base: oklahomaBase(DEFAULT_GAME_CONFIG), layers: [oklahomaLayer(DEFAULT_GAME_CONFIG)] },
};

const snapOf = (name: string): PadFormation => {
  const f = FORMATIONS[name]!;
  return { config: resolveConfig(f.base ?? DEFAULT_GAME_CONFIG, ...f.layers), setup };
};

/** The engine's book as the picker lists it in this snap (a lesson adds its own play). */
const listOf = (c: ResolvedConfig): PadPlay[] => c.plays.entries.map((p) => ({ id: p.id, type: p.type }));
/** A program card: its own formation over the snap's (as the screen's `designCards` draws it). */
const card = (name: string, p: PlayProgram): PadPlay => {
  const f = FORMATIONS[name]!;
  return { id: p.id, type: p.kind, config: resolveConfig(f.base ?? DEFAULT_GAME_CONFIG, ...f.layers, compileProgram(p, 1, 0)) };
};

/** A franchise staff's book a season in, as the picker offers it (`staffBookPlays` and `bookPrograms`). */
let staffed: { list: { id: string; type: 'run' | 'pass' }[]; programs: PlayProgram[] } | undefined;
function staffBook(): NonNullable<typeof staffed> {
  if (staffed) return staffed;
  const g = parityGames().filter((x) => x.name.startsWith('adaptive '))
    .map((x) => new LeagueGame(startJob(x.ctx, x.job)))
    .find((lg) => lg.yourStaff()?.book.some((e) => e.origin === 'invented' && e.program.kind === 'pass'));
  if (!g) throw new Error('no adaptive staff invented a pass play');
  const s = g.yourStaff()!, base = g.view().base;
  const at = { series: { drive: { down: 1, distance: 10, yardsToGoal: 65 } } } as unknown as Pick<GameState, 'series' | 'try'>;
  const labels = (id: string): string | undefined => base.plays.entries.find((p) => p.id === id)?.label;
  return (staffed = {
    list: staffBookPlays(s, at, base, enginePlays, labels).map((b) => ({ id: b.pickerId, type: b.kind })),
    programs: bookPrograms(s, base, enginePlays).map((x) => x.program),
  });
}

const BOOKS: Record<string, (formation: string) => PadPlay[]> = {
  'engine list': (f) => listOf(snapOf(f).config),
  'engine list and designs': (f) => [...listOf(snapOf(f).config), ...[...presetDesigns, ...presetRuns, drawnRun].map((p) => card(f, p))],
  'designs only': (f) => [...presetDesigns, ...presetRuns, drawnRun].map((p) => card(f, p)),
  'staff book': (f) => {
    const s = staffBook(), own = new Map(s.programs.map((p) => [p.id, p]));
    return s.list.map((p) => (own.has(p.id) ? card(f, own.get(p.id)!) : { ...p }));
  },
  'staff book, invented plays only': (f) => staffBook().programs.map((p) => card(f, p)),
  'runs only': (f) => listOf(snapOf(f).config).filter((p) => p.type === 'run'),
  'passes only': (f) => listOf(snapOf(f).config).filter((p) => p.type === 'pass'),
};

describe('every direction finds a play', () => {
  for (const formation of Object.keys(FORMATIONS)) {
    it(formation, () => {
      const snap = snapOf(formation);
      for (const [book, listIn] of Object.entries(BOOKS)) {
        const plays = listIn(formation);
        expect(plays.length, book).toBeGreaterThan(0);
        for (const direction of DIRECTIONS) for (const flip of [false, true]) {
          const pick = padPick(direction, snap, plays, { playId: null, flip });
          expect(plays.map((p) => p.id), `${book} ${direction}`).toContain(pick!.playId);
        }
      }
    });
  }

  it('on a single-play book, whatever the play', () => {
    for (const formation of Object.keys(FORMATIONS)) {
      const snap = snapOf(formation);
      for (const play of listOf(snap.config)) for (const direction of DIRECTIONS)
        expect(padPick(direction, snap, [play], { playId: null, flip: false })!.playId, `${formation} ${direction}`).toBe(play.id);
    }
  });

  it('gives null for an empty list', () => {
    for (const direction of DIRECTIONS) expect(padPick(direction, snapOf('standard'), [], { playId: 'toss', flip: true })).toBeNull();
  });

  it('still ends in a play when a config\'s ladder runs out', () => {
    const cfg = { ...DEFAULT_PAD_PLAYS, ladders: { ...DEFAULT_PAD_PLAYS.ladders, up: [] } };
    expect(padPick('up', snapOf('standard'), [{ id: 'toss', type: 'run' }], { playId: null, flip: false }, cfg)!.playId).toBe('toss');
  });
});

const standard = snapOf('standard');
const none = { playId: null, flip: false };
const only = (...ids: string[]): PadPlay[] => ids.map((id) => ({ id, type: engine.find((p) => p.id === id)!.type }));
const picked = (direction: PadDirection, plays: PadPlay[], snap: PadFormation = standard): string => padPick(direction, snap, plays, none)!.playId;

describe('the rule on the standard book', () => {
  it('gives each direction its own play', () => {
    const book = listOf(standard.config);
    expect(Object.fromEntries((['up', 'upRight', 'downRight', 'down', 'downLeft', 'upLeft'] as const).map((d) => [d, picked(d, book)])))
      .toEqual({ up: 'fourVerticals', upRight: 'paBoot', downRight: 'curlFlat', down: 'slants', downLeft: 'insideZone', upLeft: 'outsideZone' });
  });

  it('reads the routes the men run, not the label: in a two-man lesson four verticals is one deep route', () => {
    const lesson = snapOf(`lesson: ${DEFAULT_TUTORIAL.lessons[0]!.id}`);
    expect(playFacts({ id: 'fourVerticals', type: 'pass' }, lesson).routes).toEqual({ short: 0, medium: 0, deep: 1 });
    expect(playFacts({ id: 'fourVerticals', type: 'pass' }, standard).routes).toEqual({ short: 1, medium: 0, deep: 4 });
  });

  it('matches the engine\'s own depth tag for every library route', () => {
    for (const [id, tag] of Object.entries(DEFAULT_GAME_CONFIG.playbook.generator.routes)) {
      const yds = Math.max(...DEFAULT_GAME_CONFIG.routes.entries.find((r) => r.id === id)!.waypoints.map((w) => w.dy));
      expect(yds >= DEFAULT_PAD_PLAYS.deepMinYds ? 'deep' : yds >= DEFAULT_PAD_PLAYS.mediumMinYds ? 'medium' : 'short', id).toBe(tag.depth);
    }
  });

  it('ranks the deep pass by how many deep routes it has', () => {
    expect(picked('up', only('paBoot', 'mesh', 'fourVerticals'))).toBe('fourVerticals');
    expect(picked('up', only('paBoot', 'mesh'))).toBe('mesh');
    expect(picked('up', only('slants', 'paBoot'))).toBe('paBoot');
  });

  it('breaks a tie by expected points, else the offered order, and never lets them outrank the rule', () => {
    expect(picked('up', only('mesh', 'smash'))).toBe('mesh');
    expect(picked('up', only('smash', 'mesh'))).toBe('smash');
    const [mesh, smash] = only('mesh', 'smash') as [PadPlay, PadPlay];
    expect(picked('up', [mesh, { ...smash, epa: 0.1 }])).toBe('smash');
    expect(picked('up', [{ ...mesh, epa: -0.1 }, smash])).toBe('smash');
    expect(picked('up', [...only('fourVerticals'), { ...smash, epa: 5 }])).toBe('fourVerticals');
  });

  it('runs inside between the guards, else between the tackles', () => {
    expect(picked('downLeft', only('power', 'insideZone'))).toBe('insideZone');
    expect(picked('downLeft', only('toss', 'draw', 'insideZone'))).toBe('draw');
    expect(picked('downLeft', only('sweep', 'counter', 'power'))).toBe('counter');
    // Nothing inside: the tightest run there is.
    expect(picked('downLeft', only('toss', 'sweep', 'outsideZone'))).toBe('outsideZone');
    // The bands follow the line's own spacing.
    const wide: PadFormation = { config: resolveConfig(DEFAULT_GAME_CONFIG, { formation: { lineSplitYds: 2.5 } }), setup };
    expect(picked('downLeft', only('power', 'insideZone'), wide)).toBe('power');
  });

  it('runs outside on up-left, else the widest run', () => {
    expect(picked('upLeft', only('insideZone', 'toss'))).toBe('toss');
    expect(picked('upLeft', only('insideZone', 'power'))).toBe('power');
    expect(picked('upLeft', only('slants', 'curlFlat'))).toBe('slants');
  });

  it('reads a drawn run by the hole the user drew', () => {
    const p = card('standard', drawnRun);
    expect(playFacts(p, standard).hole).toBe('outside');
  });
});

describe('left and right flip the selected play', () => {
  const want = { left: -1, right: 1 } as const;

  it('puts every play in every formation on the side asked for, and asking again changes nothing', () => {
    for (const formation of Object.keys(FORMATIONS)) {
      const snap = snapOf(formation);
      const plays = listOf(snap.config);
      for (const play of plays) for (const direction of ['left', 'right'] as const) for (const flip of [false, true]) {
        const at = `${formation} ${play.id} ${direction} ${flip}`;
        const once = padPick(direction, snap, plays, { playId: play.id, flip })!;
        expect(once.playId, at).toBe(play.id);
        expect(playFacts(play, snap, once.flip).side, at).toBe(want[direction]);
        expect(padPick(direction, snap, plays, once), at).toEqual(once);
        // Already on that side: unchanged.
        if (playFacts(play, snap, flip).side === want[direction]) expect(once.flip, at).toBe(flip);
      }
    }
  });

  it('goes there and back', () => {
    const plays = only('toss');
    const left = padPick('left', standard, plays, { playId: 'toss', flip: false })!;
    const right = padPick('right', standard, plays, left)!;
    expect(left.flip).not.toBe(right.flip);
    expect(padPick('left', standard, plays, right)).toEqual(left);
  });

  it('takes the first offered play when the selected one is not on offer', () => {
    const plays = only('toss', 'slants');
    expect(padPick('left', standard, plays, { playId: 'mesh', flip: false })!.playId).toBe('toss');
  });

  it('keeps the flip when another direction picks a play', () => {
    expect(padPick('up', standard, only('mesh'), { playId: 'toss', flip: true })!.flip).toBe(true);
  });
});

describe('determinism', () => {
  it('gives the same answer for the same input, and leaves the list as it was', () => {
    const plays = BOOKS['engine list and designs']!('standard'), ids = plays.map((p) => p.id);
    for (const direction of DIRECTIONS) {
      const a = padPick(direction, standard, plays, { playId: 'mesh', flip: false });
      expect(padPick(direction, snapOf('standard'), [...plays], { playId: 'mesh', flip: false })).toEqual(a);
    }
    expect(plays.map((p) => p.id)).toEqual(ids);
  });

  it('does not depend on the snap\'s seed', () => {
    const book = listOf(standard.config);
    const other: PadFormation = { config: standard.config, setup: { ...setup, seed: 987654 } };
    for (const direction of DIRECTIONS) expect(padPick(direction, other, book, none)).toEqual(padPick(direction, standard, book, none));
  });

  it('keeps the Oklahoma Run rep\'s one play', () => {
    expect(picked('up', [{ id: OKLAHOMA.playId, type: 'run' }], snapOf('Oklahoma Run'))).toBe(OKLAHOMA.playId);
  });
});
