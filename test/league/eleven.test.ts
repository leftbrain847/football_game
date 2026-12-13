/**
 * All eleven on offense (src/league/adapt/eleven.ts, Q9 part 1): every man is a seat with a duty, placeable anywhere;
 * each duty a man could take is allowed or not by the league's rules (standard, changed, house) and the engine, with
 * why; every duty converts into the engine's program; and old designs are untouched (read and written back as they
 * were, compiling to the same program).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, applyPresnapInputs, deepMerge, resolveConfig, runPlay, type DeepPartial, type GameConfig, type PlaySetup } from '../../engine/src';
import { isLegal, newDesign, programOf, snapQb, snapSpot, violationsOf, withLine, type PlayDesign } from '../../src/league/adapt/design';
import { seeded } from '../../src/teams';
import { dutyChoices, dutyOf, elevenOf, placeSeat, seatKeys, seatViolations, withDuty, ELEVEN_CONFIG, type Duty } from '../../src/league/adapt/eleven';
import { DESIGN_PRESETS } from '../../src/league/adapt/presets';
import { compileProgram } from '../../src/league/adapt/program';
import { forestersDesign } from './design_fixtures';

const ruled = (formationRules: DeepPartial<GameConfig>['formationRules']): GameConfig => deepMerge(DEFAULT_GAME_CONFIG, { formationRules } as DeepPartial<GameConfig>);
const rules = (d: PlayDesign, base?: GameConfig): string[] => [...new Set(violationsOf(d, base).map((v) => v.rule))].sort();
const choice = (d: PlayDesign, key: string, kind: Duty['kind'], base?: GameConfig) => dutyChoices(d, key, base).find((c) => c.kind === kind)!;
const go: Duty = { kind: 'route', route: { kind: 'library', id: 'go' } };
const SETUP: PlaySetup = { seed: 5, down: 1, distance: 10, yardsToGoal: 60 };

/**
 * Every saved shape we know: new plays, the hand-drawn concept, every quick formation as a pass and as a run, a man in
 * the reads with no route (the designer's Block, then Add to the reads), and runs left with routes from a pass (a man's
 * and a lineman's).
 */
function oldDesigns(): PlayDesign[] {
  const out: PlayDesign[] = [newDesign('user.1', 'pass'), newDesign('user.2', 'run'), forestersDesign('user.3')];
  for (const kind of ['pass', 'run'] as const) for (const p of DESIGN_PRESETS) out.push(p.apply(newDesign(`user.${p.id}.${kind}`, kind)));
  const readNoRoute = newDesign('user.10', 'pass');
  readNoRoute.men[1]!.route = { kind: 'library', id: 'slant' };
  readNoRoute.pass.reads = [1, 3];
  out.push(readNoRoute);
  const staleRun = withLine(newDesign('user.11', 'run'));
  staleRun.men[0]!.route = { kind: 'library', id: 'go' };
  staleRun.line![0]!.route = { kind: 'library', id: 'go' };
  out.push(staleRun);
  return out;
}

/** Old designs and seeded variations of them: each man nudged to a snapped spot nearby (legal or not). */
function manyDesigns(): PlayDesign[] {
  const rand = seeded(41), out: PlayDesign[] = [];
  for (const d of oldDesigns()) {
    out.push(d);
    for (let n = 0; n < 6; n++) {
      const keys = seatKeys(d), key = keys[Math.floor(rand() * keys.length)]!;
      const at = elevenOf(d).find((s) => s.key === key)!.at;
      const to = { x: at.x + Math.round((rand() - 0.5) * 8), y: at.y + Math.round((rand() - 0.5) * 4) };
      out.push(placeSeat(d, key, key === 'qb' ? snapQb(to) : snapSpot(to)));
    }
  }
  return out;
}

/** The duty a choice tries (as `dutyChoices` does): his own if he has that kind, else a plain one. */
function tried(d: PlayDesign, key: string, kind: Duty['kind']): Duty {
  const own = dutyOf(d, key)!;
  if (own.kind === kind) return own;
  if (kind === 'throw') return { kind, action: d.pass.action };
  if (kind === 'route') return { kind, route: { kind: 'library', id: ELEVEN_CONFIG.probeRouteId } };
  return { kind } as Duty;
}

describe('all eleven: seats and duties', () => {
  it('a new pass has eleven seats: the QB throws, five linemen and five others block', () => {
    const s = elevenOf(newDesign('user.1', 'pass'));
    expect(s.map((x) => x.key)).toEqual(['qb', 'ol0', 'ol1', 'ol2', 'ol3', 'ol4', 'm0', 'm1', 'm2', 'm3', 'm4']);
    expect(s.map((x) => x.body)).toEqual(['QB', 'OL', 'OL', 'OL', 'OL', 'OL', 'WR', 'WR', 'TE', 'WR', 'RB']);
    expect(s[0]!.duty).toEqual({ kind: 'throw', action: 'drop' });
    expect(s.slice(1).every((x) => x.duty.kind === 'block')).toBe(true);
    // Eligibility under the standard rules: linemen (50–79) no, the others yes; the QB has none.
    expect(s.map((x) => x.eligibility)).toEqual([undefined, ...Array(5).fill('ineligible'), ...Array(5).fill('eligible')]);
    expect(seatKeys(newDesign('user.1', 'pass'))).toEqual(s.map((x) => x.key));
  });

  it('a run: the QB hands off, the carrier carries, everyone else blocks (a route left over from a pass is not a duty)', () => {
    const d = newDesign('user.1', 'run');
    d.men[0]!.route = { kind: 'library', id: 'go' };
    const s = elevenOf(d);
    expect(s[0]!.duty).toEqual({ kind: 'handoff' });
    expect(s.filter((x) => x.duty.kind === 'carry').map((x) => x.key)).toEqual([`m${d.run.carrier}`]);
    expect(dutyOf(d, 'm0')).toEqual({ kind: 'block' });
    expect(dutyOf(d, 'nobody')).toBeNull();
    expect(dutyOf(d, 'm7')).toBeNull();
  });
});

describe('all eleven: old designs are unchanged', () => {
  it('reading every seat and writing its duty back gives the same design and the same program', () => {
    for (const d of oldDesigns()) {
      const before = JSON.stringify(d), program = JSON.stringify(programOf(d));
      elevenOf(d);
      for (const key of seatKeys(d)) dutyChoices(d, key);
      expect(JSON.stringify(d)).toBe(before);
      for (const key of seatKeys(d)) {
        const back = withDuty(d, key, dutyOf(d, key)!);
        expect(back, `${d.id} ${key}`).toEqual(d);
        expect(JSON.stringify(programOf(back))).toBe(program);
      }
    }
  });

  it('every quick formation\'s seats are all legal where they stand: each man\'s own duty is allowed', () => {
    let checked = 0;
    for (const d of oldDesigns()) {
      if (violationsOf(d).length) continue;
      checked++;
      for (const key of seatKeys(d)) {
        const own = dutyOf(d, key)!.kind;
        expect(choice(d, key, own).allowed, `${d.id} ${key} ${own}`).toBe(true);
      }
    }
    // Every quick formation is legal under the standard rules (presets.ts), so most shapes are checked.
    expect(checked).toBeGreaterThanOrEqual(DESIGN_PRESETS.length * 2);
  });

  it('a man in the reads with no route reads as a read (as the rules read him), and writes back unchanged', () => {
    const d = oldDesigns().find((x) => x.id === 'user.10')!;
    expect(dutyOf(d, 'm3')).toEqual({ kind: 'read' });
    expect(dutyOf(d, 'm1')!.kind).toBe('route');
    expect(withDuty(d, 'm3', { kind: 'read' })).toBe(d);
    expect(JSON.stringify(programOf(withDuty(d, 'm3', dutyOf(d, 'm3')!)).pass!.reads)).toBe(JSON.stringify(programOf(d).pass!.reads));
    // Block takes him out of the reads; read puts a blocker in them.
    expect(withDuty(d, 'm3', { kind: 'block' }).pass.reads).toEqual([1]);
    expect(withDuty(d, 'm0', { kind: 'read' }).pass.reads).toEqual([1, 3, 0]);
    expect(withDuty(d, 'm1', { kind: 'read' }).men[1]!.route).toBeNull();
    expect(withDuty(d, 'm1', { kind: 'read' }).pass.reads).toEqual([1, 3]);
  });

  it('a run left with routes from a pass: every seat writes back as it was', () => {
    const d = oldDesigns().find((x) => x.id === 'user.11')!;
    expect(withDuty(d, 'ol0', { kind: 'block' })).toBe(d);
    expect(withDuty(d, 'm0', { kind: 'block' })).toBe(d);
  });
});

describe('all eleven: choices agree with the legality check', () => {
  it('on a legal design, a choice is allowed exactly when the design with that duty is legal; one the play can\'t hold is never allowed', () => {
    let legal = 0, allowed = 0, refused = 0;
    for (const d of manyDesigns()) {
      const ok = isLegal(d);
      if (ok) legal++;
      for (const key of seatKeys(d)) {
        for (const c of dutyChoices(d, key)) {
          const next = withDuty(d, key, tried(d, key, c.kind));
          if (next === d && dutyOf(d, key)!.kind !== c.kind) { expect(c.allowed, `${d.id} ${key} ${c.kind}`).toBe(false); expect(c.why.length).toBeGreaterThan(0); continue; }
          if (!ok) continue;
          expect(c.allowed, `${d.id} ${key} ${c.kind}: ${c.why.join(' ')}`).toBe(isLegal(next));
          if (c.allowed) allowed++; else refused++;
        }
      }
    }
    expect(legal).toBeGreaterThanOrEqual(20);
    expect(allowed).toBeGreaterThan(100);
    expect(refused).toBeGreaterThan(20);
  });
});

describe('all eleven: every duty converts into the program', () => {
  it('a route: his own route in the program; block: none, and he leaves the reads', () => {
    let d = withDuty(newDesign('user.4', 'pass'), 'm4', go);
    d = { ...d, pass: { ...d.pass, reads: [4] } };
    expect(programOf(d).pass!.perPlayer![4]).not.toBeNull();
    const cfg = resolveConfig(DEFAULT_GAME_CONFIG, compileProgram(programOf(d), 1, 9));
    expect(cfg.plays.entries[0]!.type === 'pass' && cfg.plays.entries[0]!.routesById!['o5']).toBe('user.4#4');
    const b = withDuty(d, 'm4', { kind: 'block' });
    expect(b.men[4]!.route).toBeNull();
    expect(b.pass.reads).toEqual([]);
    expect(programOf(b).pass!.perPlayer![4]).toBeNull();
  });

  it('a lineman who reports and goes out: his route in the program, eligible in the engine, and he runs it', () => {
    // The left tackle reports and is the end of the line: the split end steps a yard off, the flanker steps up on the right.
    let d = placeSeat(placeSeat(newDesign('user.5', 'pass'), 'm0', { x: -22.6, y: -1 }), 'm1', { x: 22.6, y: 0 });
    d = withDuty(d, 'ol0', go);
    d = { ...d, line: d.line!.map((l, i) => (i === 0 ? { ...l, reported: true } : l)) };
    expect(rules(d)).toEqual(['fiveIneligibles']);
    // A sixth lineman wearing 68 at tight end keeps five numbered linemen on the line.
    d = { ...d, men: d.men.map((m, i) => (i === 2 ? { ...m, number: 68 } : m)) };
    expect(violationsOf(d)).toEqual([]);
    expect(elevenOf(d)[1]!.eligibility).toBe('reported');
    const p = programOf(d);
    expect(p.pass!.linePlayer![0]).not.toBeNull();
    const cfg = resolveConfig(DEFAULT_GAME_CONFIG, compileProgram(p, 1, 9));
    expect(cfg.formation.eligibleLine).toEqual([0]);
    const called = applyPresnapInputs(createPlay(cfg, SETUP), [{ type: 'callPlay', playId: p.id }], cfg).state;
    expect(called.disks.find((x) => x.side === 'offense' && x.role === 'OL' && x.routeId)?.routeId).toBe('user.5#L0');
    const r = runPlay({ config: cfg, setup: SETUP, inputs: [{ tick: 0, input: { type: 'callPlay', playId: p.id } }, { tick: 1, input: { type: 'snap' } }] });
    expect(r.state.result).not.toBeNull();
  });

  it('the QB\'s throw: his action is the program\'s slide', () => {
    const d = withDuty(newDesign('user.6', 'pass'), 'qb', { kind: 'throw', action: 'bootLeft' });
    expect(programOf(d).pass!.qbSlideId).toBe('bootLeft');
  });

  it('carry: the new carrier is the back the engine hands to; handoff: the run\'s scheme', () => {
    let d = newDesign('user.7', 'run');
    d = { ...d, men: d.men.map((m, i) => (i === 0 ? { ...m, role: 'RB', at: { x: -2, y: -5 } } : m)) };
    const c = withDuty(d, 'm0', { kind: 'carry' });
    expect(c.run.carrier).toBe(0);
    expect(c.run.path).toBeNull();
    const p = programOf(c), first = p.formation.receivers.indexOf('RB');
    expect(p.formation.spots![first]).toEqual({ x: -2, y: 5 });
    expect(p.run!.runId).toBe(d.run.scheme);
    expect(dutyOf(c, 'qb')).toEqual({ kind: 'handoff' });
  });

  it('a duty the play can\'t hold leaves the design as it was', () => {
    const run = newDesign('user.8', 'run'), pass = newDesign('user.9', 'pass');
    expect(withDuty(run, 'm0', go)).toBe(run);
    expect(withDuty(run, 'ol2', go)).toBe(run);
    expect(withDuty(run, `m${run.run.carrier}`, { kind: 'block' })).toBe(run);
    expect(withDuty(run, 'qb', { kind: 'throw', action: 'drop' })).toBe(run);
    expect(withDuty(pass, 'qb', { kind: 'handoff' })).toBe(pass);
    expect(withDuty(pass, 'm4', { kind: 'carry' })).toBe(pass);
    expect(withDuty(pass, 'ol0', { kind: 'carry' })).toBe(pass);
    expect(withDuty(pass, 'nobody', go)).toBe(pass);
  });
});

describe('all eleven: duty choices follow the league\'s rules', () => {
  it('standard rules: a lineman can\'t go out (his number, covered up), and says why; the others can', () => {
    const d = newDesign('user.1', 'pass');
    const c = choice(d, 'ol2', 'route');
    expect(c.allowed).toBe(false);
    expect(c.why.join(' ')).toMatch(/wears 55/);
    expect(c.why.join(' ')).toMatch(/covered up/);
    expect(choice(d, 'ol2', 'block').allowed).toBe(true);
    for (const k of ['m0', 'm1', 'm2', 'm3', 'm4']) expect(choice(d, k, 'route').allowed).toBe(true);
    expect(dutyChoices(d, 'qb')).toEqual([{ kind: 'throw', allowed: true, why: [] }]);
    expect(dutyChoices(d, 'm0').map((c) => c.kind)).toEqual(['route', 'read', 'block']);
  });

  it('a read needs an eligible man, like a route: a covered man in the reads is refused with why', () => {
    const d = newDesign('user.1', 'pass');
    // The tight end at 5.1 on the line; a man on the line outside him covers him up.
    const covered = placeSeat(d, 'm1', { x: 22.6, y: 0 });
    expect(choice(covered, 'm2', 'read').allowed).toBe(false);
    expect(choice(covered, 'm2', 'read').why.join(' ')).toMatch(/covered up/);
    expect(choice(covered, 'm2', 'read', ruled({ house: { anyEligible: 'on' } })).allowed).toBe(true);
  });

  it('changed rules: anyone can catch (house rule) lets the center go out; numbers off alone still leaves him covered', () => {
    const d = newDesign('user.1', 'pass');
    expect(choice(d, 'ol2', 'route', ruled({ house: { anyEligible: 'on' } })).allowed).toBe(true);
    const numbersOff = choice(d, 'ol2', 'route', ruled({ rules: { numbers: 'off' } }));
    expect(numbersOff.allowed).toBe(false);
    expect(numbersOff.why.join(' ')).not.toMatch(/wears/);
    expect(numbersOff.why.join(' ')).toMatch(/covered up/);
  });

  it('a run: a back may carry (a WR/TE only where the run can hand to him), nobody runs a route, the carrier can\'t just block', () => {
    const d = newDesign('user.1', 'run'), k = `m${d.run.carrier}`;
    expect(dutyChoices(d, 'qb')).toEqual([{ kind: 'handoff', allowed: true, why: [] }]);
    expect(choice(d, k, 'carry').allowed).toBe(true);
    expect(choice(d, k, 'block')).toEqual({ kind: 'block', allowed: false, why: [ELEVEN_CONFIG.carrierBlocks] });
    expect(choice(d, 'm0', 'carry').why.join(' ')).toMatch(/can't hand to him/);
    expect(choice(d, 'm0', 'route')).toEqual({ kind: 'route', allowed: false, why: [ELEVEN_CONFIG.noRouteOnRun] });
    expect(choice(d, 'ol0', 'route').allowed).toBe(false);
    expect(dutyChoices(d, 'nobody')).toEqual([]);
  });

  it('a choice counts only what it adds: a play already broken elsewhere doesn\'t block a fine duty', () => {
    const d = placeSeat(newDesign('user.1', 'pass'), 'm0', { x: -22.6, y: 1 }); // offside
    expect(rules(d)).toEqual(['offside', 'sevenOnLine']);
    expect(choice(d, 'm4', 'route').allowed).toBe(true);
  });
});

describe('all eleven: anyone anywhere the rules allow', () => {
  it('a lineman pulled off the line: illegal under the standard rules, legal once the league allows six on the line', () => {
    const d = placeSeat(newDesign('user.1', 'pass'), 'ol4', { x: 3.2, y: -3 });
    expect(rules(d)).toEqual(['fiveIneligibles', 'maxBacks', 'sevenOnLine']);
    expect(seatViolations(d, 'ol4').map((v) => v.rule).sort()).toEqual(['fiveIneligibles', 'maxBacks', 'sevenOnLine']);
    expect(rules(d, ruled({ rules: { sevenOnLine: 6, fiveIneligibles: 4, maxBacks: 5 } }))).toEqual([]);
  });

  it('nobody offside under any rules; the QB split out without a direct snap is the engine\'s limit, not a rule', () => {
    const all = ruled({ rules: { sevenOnLine: 'off', offLine: 'off', maxBacks: 11, fiveIneligibles: 'off', numbers: 'off', covered: 'off' }, house: { anyEligible: 'on' } });
    const off = placeSeat(newDesign('user.1', 'pass'), 'm2', { x: 5.1, y: 1 });
    expect(rules(off, all)).toEqual(['offside']);
    const qb = placeSeat(newDesign('user.1', 'pass'), 'qb', { x: 8, y: -5 });
    expect(rules(qb, all)).toEqual(['engine.snap']);
    expect(seatViolations(qb, 'qb')[0]!.engine).toBe(true);
  });

  it('placing a man carries his drawn route with him; placing nobody changes nothing', () => {
    const d = forestersDesign();
    const m = d.men[0]!, r = m.route!;
    const moved = placeSeat(d, 'm0', { x: m.at.x + 1, y: m.at.y });
    expect(moved.men[0]!.at.x).toBe(m.at.x + 1);
    expect(r.kind === 'drawn' && moved.men[0]!.route?.kind === 'drawn' && moved.men[0]!.route.points[0]!.x).toBeCloseTo(r.kind === 'drawn' ? r.points[0]!.x + 1 : 0);
    expect(placeSeat(d, 'm9', { x: 0, y: -3 })).toBe(d);
    expect(placeSeat(d, 'ol1', { x: -1.6, y: -1 }).line![1]!.at).toEqual({ x: -1.6, y: -1 });
  });
});
