/**
 * AI audibles (A7, #241): an adaptive staff's offense changes a route, a man in motion or the carrier by the defense's
 * look. The rules: each is a seeded draw, the deepest route is the one that goes hot, a change the league's rules
 * refuse is never sent, a side a person calls never audibles, and an audibled snap replays from its log row.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, resolveConfig, type DeepPartial, type GameConfig, type PlayerInput } from '../../engine/src';
import { COL, playJob, replayPlay, startJob, stateCheck, stepSnap, type GameContext, type GameSimConfig, type SnapOverride } from '../../src/league';
import { audiblesOf, DEFAULT_AUDIBLE_CONFIG, routeDepth, type AudibleConfig, type AudibleSight } from '../../src/league/adapt/audible';
import { refuseLineChanges, presnapView, type LineChange } from '../../src/league/adapt/legality/line_change';
import { viewOfProgram } from '../../src/league/adapt/legality/view';
import { baseProgram } from '../../src/league/match';
import { callInputs } from '../../src/league/adapt/program';
import { parityGames } from './stepper_fixtures';

const config = resolveConfig(DEFAULT_GAME_CONFIG);
const lookOf = (playId: string) => {
  const v = presnapView(config, createPlay(config, { seed: 3, down: 2, distance: 8, yardsToGoal: 55 }), callInputs(playId));
  return { state: v.state, config: v.config, overall: (id: string) => (id === 'o4' ? 90 : 70) };
};
/** A look only one call lines up as (`call`), unless `calls` says what it could be. */
const sight = ({ call = { coverage: 'zone', blitzers: 1 }, ...o }: Partial<AudibleSight> & { call?: { coverage: string; blitzers: number } } = {}): AudibleSight => ({ kind: 'pass', calls: () => ({ [`${call.coverage}+${call.blitzers}`]: 1 }), hasMotion: false, carrierNamed: false, seed: 17, ...o });
const sure = (o: Partial<AudibleConfig> = {}): AudibleConfig => ({
  ...DEFAULT_AUDIBLE_CONFIG,
  hot: { ...DEFAULT_AUDIBLE_CONFIG.hot, chance: 1 }, motion: { ...DEFAULT_AUDIBLE_CONFIG.motion, chance: 1 }, carrier: { ...DEFAULT_AUDIBLE_CONFIG.carrier, chance: 1 }, ...o,
});
const yes = (): boolean => true;

describe('audiblesOf: what the offense changes by what it sees', () => {
  it('on by default; off, it changes nothing and never even looks', () => {
    expect(DEFAULT_AUDIBLE_CONFIG.enabled).toBe(true);
    expect(audiblesOf({ ...sure(), enabled: false }, sight(), () => { throw new Error('looked'); }, yes)).toBeNull();
  });

  it('a blitz sends the deepest route hot (the slant), by role and depth', () => {
    const look = lookOf('fourVerticals');
    const deepest = look.state.disks.filter((d) => d.side === 'offense' && d.routeId && ['WR', 'TE'].includes(d.role)).map((d) => ({ id: d.id, depth: routeDepth(look.config, d.routeId!) })).sort((a, b) => b.depth - a.depth || Number(a.id.slice(1)) - Number(b.id.slice(1)))[0]!;
    expect(deepest.depth).toBeGreaterThanOrEqual(DEFAULT_AUDIBLE_CONFIG.hot.minRouteYds);
    const a = audiblesOf(sure(), sight(), () => look, yes)!;
    expect(a.inputs).toEqual([{ type: 'setRoute', diskId: deepest.id, routeId: 'slant' }]);
    expect(a.changes).toEqual([{ type: 'setRoute', diskId: deepest.id, routeId: 'slant' }]);
  });

  it('no pressure, no hot route; a run never gets one; a route shorter than the minimum is left alone', () => {
    const look = lookOf('fourVerticals');
    expect(audiblesOf(sure(), sight({ call: { coverage: 'zone', blitzers: 0 } }), () => look, yes)).toBeNull();
    expect(audiblesOf(sure(), sight({ kind: 'run' }), () => look, yes)).toBeNull();
    expect(audiblesOf(sure({ hot: { ...DEFAULT_AUDIBLE_CONFIG.hot, chance: 1, minRouteYds: 99 } }), sight(), () => look, yes)).toBeNull();
  });

  it('a chance of 0 never audibles and never looks; the draw is the snap seed\'s (same seed, same answer; the chance is the share)', () => {
    const zero = sure({ hot: { ...DEFAULT_AUDIBLE_CONFIG.hot, chance: 0 }, motion: { ...DEFAULT_AUDIBLE_CONFIG.motion, chance: 0 } });
    expect(audiblesOf(zero, sight({ call: { coverage: 'man', blitzers: 2 } }), () => { throw new Error('looked'); }, yes)).toBeNull();
    const look = lookOf('fourVerticals'), half = sure({ hot: { ...DEFAULT_AUDIBLE_CONFIG.hot, chance: 0.4 } });
    const hits = Array.from({ length: 400 }, (_, i) => audiblesOf(half, sight({ seed: i * 7919 + 1 }), () => look, yes)).filter(Boolean).length;
    expect(hits).toBeGreaterThan(120);
    expect(hits).toBeLessThan(200);
    expect(JSON.stringify(audiblesOf(half, sight({ seed: 5 }), () => look, yes))).toBe(JSON.stringify(audiblesOf(half, sight({ seed: 5 }), () => look, yes)));
  });

  it('the league\'s rules decide: a refused hot route falls to the next deepest, and when every one is refused there is no audible', () => {
    const look = lookOf('fourVerticals'), tried: LineChange[] = [];
    const veto = (n: number) => (c: LineChange): boolean => { tried.push(c); return tried.length > n; };
    const first = audiblesOf(sure(), sight(), () => look, veto(0))!;
    const refusedFirst = tried.length;
    tried.length = 0;
    const second = audiblesOf(sure(), sight(), () => look, veto(1))!;
    expect(refusedFirst).toBe(1);
    expect(tried).toHaveLength(2);
    expect(second.changes[0]).not.toEqual(first.changes[0]);
    expect(audiblesOf(sure(), sight(), () => look, () => false)).toBeNull();
  });

  it('a man look sends a back in motion, unless the design has one; the carrier is the better back, by the margin', () => {
    const look = lookOf('fourVerticals');
    const m = audiblesOf(sure(), sight({ call: { coverage: 'man', blitzers: 0 } }), () => look, yes)!;
    expect(m.inputs).toHaveLength(1);
    expect(m.inputs[0]).toMatchObject({ type: 'setMotion' });
    expect(audiblesOf(sure(), sight({ call: { coverage: 'man', blitzers: 0 }, hasMotion: true }), () => look, yes)).toBeNull();
    expect(audiblesOf(sure(), sight({ call: { coverage: 'zone', blitzers: 0 } }), () => look, yes)).toBeNull();
    // Two backs: the second is 20 points better, so he carries; within the margin the first back stands.
    const two = { ...look, state: { ...look.state, disks: look.state.disks.map((d) => (d.side === 'offense' && d.role === 'WR' && d.id === 'o2' ? { ...d, role: 'RB' as const } : d)) } };
    const backs = two.state.disks.filter((d) => d.side === 'offense' && d.role === 'RB').map((d) => d.id).sort();
    expect(backs.length).toBeGreaterThan(1);
    const better = (id: string): number => (id === backs[1] ? 90 : 70);
    const c = audiblesOf(sure(), sight({ kind: 'run', call: { coverage: 'zone', blitzers: 0 } }), () => ({ ...two, overall: better }), yes)!;
    expect(c.carrierId).toBe(backs[1]);
    expect(audiblesOf(sure(), sight({ kind: 'run', call: { coverage: 'zone', blitzers: 0 } }), () => ({ ...two, overall: (id) => (id === backs[1] ? 71 : 70) }), yes)).toBeNull();
    expect(audiblesOf(sure(), sight({ kind: 'run', call: { coverage: 'zone', blitzers: 0 }, carrierNamed: true }), () => ({ ...two, overall: better }), yes)).toBeNull();
  });
});

describe('the look, never the call (J, 2027-01-01: "Hot routes shouldn\'t see the opposing defense")', () => {
  const look = lookOf('fourVerticals'), hot = sure({ hot: { ...DEFAULT_AUDIBLE_CONFIG.hot, chance: 1 }, motion: { ...DEFAULT_AUDIBLE_CONFIG.motion, chance: 0 } });
  const share = (calls: Record<string, number> | null): number => Array.from({ length: 1000 }, (_, i) => audiblesOf(hot, { ...sight({ seed: i * 7919 + 1 }), calls: () => calls }, () => look, yes)).filter(Boolean).length / 1000;
  it('goes by the look, by default', () => { expect(DEFAULT_AUDIBLE_CONFIG.reads).toBe('look'); });
  it('goes hot as often as the look is a blitz', () => {
    expect(share({ 'zone+1': 0.3, 'zone+0': 0.7 })).toBeGreaterThan(0.24);
    expect(share({ 'zone+1': 0.3, 'zone+0': 0.7 })).toBeLessThan(0.36);
    expect(share({ 'zone+0': 1 })).toBe(0);
    expect(share({ 'zone+1': 1 })).toBe(1);
  });
  it('does nothing about a look it doesn\'t know', () => { expect(share(null)).toBe(0); });
  it('works out the look at most once, and only when a draw says to', () => {
    let asked = 0;
    const s = { ...sight(), calls: () => { asked++; return { 'man+1': 1 }; } };
    audiblesOf(sure(), s, () => look, yes);
    expect(asked).toBe(1);
    audiblesOf({ ...sure(), hot: { ...DEFAULT_AUDIBLE_CONFIG.hot, chance: 0 }, motion: { ...DEFAULT_AUDIBLE_CONFIG.motion, chance: 0 } }, s, () => look, yes);
    expect(asked).toBe(1);
  });
});

// A short adaptive game (a tiny league a season in): every audible there goes through plan(), the log and the replay.
const adaptive = parityGames().find((g) => g.name === 'adaptive injuries + rotation')!;
const withAudible = (a: AudibleConfig | undefined, rules?: DeepPartial<GameConfig>): GameContext => {
  const game: GameSimConfig = { ...adaptive.ctx.game, ...(a ? { audible: a } : {}), ...(rules ? { engine: deepMerge(adaptive.ctx.game.engine as object, rules as object) as DeepPartial<GameConfig> } : {}) };
  return { ...adaptive.ctx, game };
};
const EVERY = ['zone', 'cover3', 'man', 'hybrid', 'cover1', 'quarters', 'sink', 'trap', 'runBlitz', 'tampa', 'poach'];
/** Audibles on whenever they can be (every look is a man look and a blitz). */
const ALWAYS: AudibleConfig = { ...DEFAULT_AUDIBLE_CONFIG, hot: { ...DEFAULT_AUDIBLE_CONFIG.hot, chance: 1, minBlitzers: 0 }, motion: { ...DEFAULT_AUDIBLE_CONFIG.motion, chance: 1, coverages: EVERY }, carrier: { ...DEFAULT_AUDIBLE_CONFIG.carrier, chance: 1, minOverallGap: 0 } };

/** Play the game's snaps, handing back each peeked snap's inputs (the sim's own, audibles in) and the game's log. */
function play(ctx: GameContext, maxSnaps = 60) {
  const run = startJob(ctx, adaptive.job), peeked: { offense: number; inputs: readonly { tick: number; input: PlayerInput }[]; playId: string }[] = [];
  for (let i = 0; i < maxSnaps; i++) {
    const p = run.peek();
    if (!p) break;
    if (p.kind === 'snap') peeked.push({ offense: p.snap.offense, inputs: p.snap.inputs, playId: p.snap.playId });
    if (stepSnap(run).done) break;
  }
  return { run, peeked };
}
const extras = (inputs: readonly { tick: number; input: PlayerInput }[]) => inputs.filter((x) => x.input.type === 'setRoute' || x.input.type === 'setMotion');

describe('audibles in a league game (adaptive staffs)', () => {
  it('on, snaps carry audibles and each is a row that replays exactly; off, none do; the same config plays the same game twice', () => {
    const on = play(withAudible(ALWAYS)), off = play(withAudible({ ...ALWAYS, enabled: false }));
    expect(on.peeked.filter((p) => extras(p.inputs).length).length).toBeGreaterThan(5);
    expect(off.peeked.filter((p) => extras(p.inputs).some((x) => x.input.type === 'setRoute')).length).toBe(0);
    const wh = on.run.view().log!;
    let checked = 0;
    for (let i = 0; i < wh.plays.length; i++) {
      if (!wh.inputs.some((x) => x[0] === i)) continue;
      expect(stateCheck(replayPlay(wh, i).state), `row ${i}`).toBe(wh.plays[i]![COL.check]);
      checked++;
    }
    expect(checked).toBeGreaterThan(5);
    expect(JSON.stringify(play(withAudible(ALWAYS)).peeked)).toBe(JSON.stringify(on.peeked));
  });

  it('an audible is never an illegal alignment: under a rule of no motion, none is peeked; under the standard rules some are (and a skipped legal check would let them through)', () => {
    const none = play(withAudible(ALWAYS, { formationRules: { rules: { motion: 0 } } } as DeepPartial<GameConfig>));
    const std = play(withAudible(ALWAYS));
    const motions = (r: ReturnType<typeof play>) => r.peeked.flatMap((p) => extras(p.inputs).filter((x) => x.input.type === 'setMotion'));
    expect(motions(std).length).toBeGreaterThan(0);
    expect(motions(none)).toEqual([]);
    // At most the three kinds of audible a snap can take (one carrier, one motion, one hot route).
    for (const p of std.peeked) expect(extras(p.inputs).length).toBeLessThanOrEqual(2);
  });

  it('a snap a person plays has none (his call or inputs on either side); a clock-only override leaves the AI\'s audibles', () => {
    const run = startJob(withAudible(ALWAYS), adaptive.job);
    let found = false;
    for (let i = 0; i < 80 && !found; i++) {
      const p = run.peek();
      if (!p) break;
      if (p.kind === 'snap' && extras(p.snap.inputs).length) {
        const team = p.snap.offense as 0 | 1, other = team === 0 ? 1 : 0;
        const snapOf = (ov: SnapOverride) => { const q = run.peek(ov); return q && q.kind === 'snap' ? q.snap : null; };
        expect(extras(snapOf({ team, layers: [{}] })!.inputs)).toEqual([]);
        expect(extras(snapOf({ team: other, defense: { packageId: 'nickel', coverage: 'cover3', blitzers: 0 }, layers: [{}] })!.inputs)).toEqual([]);
        expect(extras(snapOf({ team, play: p.snap.playId })!.inputs)).toEqual([]);
        expect(extras(snapOf({ team: other, timeout: false })!.inputs)).toEqual(extras(p.snap.inputs));
        expect(extras(snapOf({ team, timeout: false })!.inputs)).toEqual(extras(p.snap.inputs));
        found = true;
      }
      if (stepSnap(run).done) break;
    }
    expect(found).toBe(true);
  });

  it('the default config is on: some adaptive game of the fixtures is not the game with audibles off', () => {
    const rows = (ctx: GameContext, job: typeof adaptive.job): string => JSON.stringify(playJob(ctx, job).log!.plays);
    // Each fixture at its own seed and one more (seed + 1000): since every attribute is evaluated (2026-12-26) none of the five games at
    // their own seeds happens to draw an audible that matters (a 10% / 4% draw in a short game); measured over 35 seeded games audibles
    // change 20, the same count as before the switch.
    const off = (g: { ctx: GameContext }): GameContext => ({ ...g.ctx, game: { ...g.ctx.game, audible: { ...DEFAULT_AUDIBLE_CONFIG, enabled: false } } });
    const differs = parityGames().filter((g) => g.name.startsWith('adaptive ')).flatMap((g) => [g.job, { ...g.job, seed: g.job.seed + 1000 }].map((job) => ({ g, job }))).filter(({ g, job }) => rows(g.ctx, job) !== rows(off(g), job));
    expect(differs.length).toBeGreaterThan(0);
  });
});

describe('the key rule, mutated', () => {
  it('refuseLineChanges is what keeps a motion off a league that bans it (the check the plan calls is the one the snap uses)', () => {
    const view = viewOfProgram(baseProgram('fourVerticals')!);
    const rb = view.men.find((m) => m.role === 'RB')!, id = `o${Number(rb.key.slice(1)) + 1}`;
    const g = [{ tick: 0, input: { type: 'callPlay', playId: 'fourVerticals' } as PlayerInput }, { tick: 0, input: { type: 'setMotion', diskId: id, motionId: 'jet' } as PlayerInput }, { tick: 1, input: { type: 'snap' } as PlayerInput }];
    const banned = deepMerge(DEFAULT_GAME_CONFIG, { formationRules: { rules: { motion: 0 } } } as DeepPartial<GameConfig>).formationRules;
    expect(refuseLineChanges(g, view, banned, undefined, () => undefined).refused).toHaveLength(1);
    expect(refuseLineChanges(g, view, DEFAULT_GAME_CONFIG.formationRules, undefined, () => undefined).refused).toHaveLength(0);
  });
});
