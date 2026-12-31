/** "Try it first" (src/league/rule_trial.ts, src/client/league/rule_trial.ts): the same games in the league as it is and in a throwaway copy with every pick in, only clear changes told, and the league itself never touched. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearAt, DEFAULT_RULE_TRIAL, NO_GAMES, TRIAL_COUNTS, trialJobs, trialPlan, trialRows, trialWords, type TrialGames, type TrialLine, type TrialPicks } from '../../../src/league/rule_trial';
import { ruleChanges, RULEBOOK, ruleValue, withRules } from '../../../src/league/rulebook';
import { handleSim, newSimWorker, type SimReply } from '../../../src/league/remote';
import { openPool, type SimPool, type WorkerLike } from '../../../src/client/league/pool';
import { applyPicks, applySandbox, limitsOf, reshapePlayers, sandboxOf, type SandboxSettings } from '../../../src/league/sandbox';
import { franchiseOf, leagueFor, withLeague, worldOf } from '../../../src/league/saved';
import { forgetTrial, runTrial, trialSection, TRIAL_WAIT, TRIAL_WORDS, waitFor, waitWords } from '../../../src/client/league/rule_trial';
import { mountSandbox } from '../../../src/client/sandbox';
import { smallFranchise } from '../../league/fixtures';
import { fakePage, type FakeNode } from '../fake_dom';

const short = { clock: { quarterSeconds: 150 } }, base = smallFranchise(31), f = withLeague(base, { ...leagueFor(base), rules: short });
const none: TrialPicks = { sandbox: {}, book: {} };
const [min, max] = limitsOf('RB', 'weightLb');
const heavy = { players: { RB: { weightLb: { median: 320, p25: 300, p75: 340, min, max } } } };
const line = (points: number, snaps = 100): TrialLine => ({ ...(Object.fromEntries(TRIAL_COUNTS.map((c) => [c.id, 1])) as TrialLine), points, snaps });
const here = { open: () => null };

/** A worker on this thread: the real handler, on cloned messages. */
function standIn(): WorkerLike {
  let state = newSimWorker();
  const w: WorkerLike = { onmessage: null, onerror: null, terminate: () => {}, postMessage: (m) => { const c = structuredClone(m); setTimeout(() => { const r = handleSim(state, c); state = r.state; if (r.reply) w.onmessage?.({ data: structuredClone(r.reply) } as MessageEvent<SimReply>); }, 0); } };
  return w;
}

/** Everything in it, all the way down, throws if anyone writes to it. */
function frozen<T>(v: T, seen = new Set<unknown>()): T {
  if (v && typeof v === 'object' && !seen.has(v)) { seen.add(v); Object.freeze(v); for (const x of Object.values(v)) frozen(x, seen); }
  return v;
}

describe('what counts as a change', () => {
  it('a steady change is clear; the same average change with luck all over it is not', () => {
    const before = Array.from({ length: 24 }, () => line(40));
    const steady = trialRows({ before, after: before.map((_, i) => line(43 + (i % 2))) }), noisy = trialRows({ before, after: before.map((_, i) => line(i % 2 ? 60 : 27)) });
    expect(steady.find((r) => r.id === 'points')).toMatchObject({ before: 40, after: 43.5, clear: true });
    expect(noisy.find((r) => r.id === 'points')).toMatchObject({ after: 43.5, clear: false });
    expect(steady.filter((r) => r.clear).map((r) => r.id)).toEqual(['points']);
    expect(trialWords(steady[0]!)).toBe('Points 40.0 → 43.5 a game');
    expect(() => trialRows({ before, after: before.slice(1) })).toThrow(/same games/);
  });

  it('fewer games need a bigger change for the same odds, and a handful can’t say anything', () => {
    // Student's t for the same odds as 2.9 in a long trial (1 in 268): 3.22 with 23 to spare, 3.64 with 11.
    expect(clearAt(24)).toBeCloseTo(3.22, 1);
    expect(clearAt(12)).toBeCloseTo(3.64, 1);
    expect(clearAt(200)).toBeLessThan(2.95);
    expect(clearAt(DEFAULT_RULE_TRIAL.least - 1)).toBe(Infinity);
    const few = trialRows({ before: [line(40), line(40)], after: [line(50), line(50)] });
    expect(few.some((r) => r.clear)).toBe(false);
  });
});

describe('the games of a trial', () => {
  it('are the same games whatever the size, so more are added to those played; everyone plays before anyone meets twice', () => {
    const all = trialJobs(f, 0, 40), id = (j: { home: string; away: string }): string => [j.home, j.away].sort().join('|');
    expect([...trialJobs(f, 0, 12), ...trialJobs(f, 12, 40)]).toEqual(all);
    expect(new Set(all.map((j) => j.seed)).size).toBe(40);
    // 8 teams: 4 games a round, 28 pairs.
    expect(new Set(all.slice(0, 4).flatMap((j) => [j.home, j.away])).size).toBe(8);
    expect(new Set(all.slice(0, 28).map(id)).size).toBe(28);
  });
});

describe('the throwaway copy', () => {
  it('has every man at a changed position in the new shape, as reshaping everyone would, and nobody else', () => {
    const p = trialPlan(f, { sandbox: heavy, book: { downs: 3 } }), all = reshapePlayers(f, heavy.players);
    expect(p.now.franchise).toBe(f);
    expect(p.after.franchise.players).toEqual(all.players);
    expect(p.bodies.map((b) => b.position)).toEqual(['RB']);
    expect(ruleChanges(p.now.rules, p.after.rules).map((c) => c.rule.id)).toEqual(['downs']);
    expect(p.after.rules).toMatchObject({ sport: { series: { downsPerSeries: 3 } }, body: { maxUnits: expect.any(Number) } });
  });

  it('is played under the rules applying the same picks would give the league', () => {
    const sandbox = { ...heavy, physics: { windSpeed: 10 } }, w = worldOf(f);
    expect(trialPlan(f, { sandbox, book: {} }).after.rules).toEqual(applySandbox(w, sandbox).rules);
  });

  it('is the league Apply then Confirm would leave, touchback on a scaled field and presets included', () => {
    const start = (sandbox: SandboxSettings): typeof f => franchiseOf(applySandbox(worldOf(f), sandbox), null);
    const cases: { from: SandboxSettings; picks: TrialPicks }[] = [
      { from: { physics: { fieldLength: 60 } }, picks: { sandbox: { physics: { fieldLength: 60 } }, book: {}, rulebook: { touchback: 25 } } },
      { from: { physics: { fieldLength: 120 } }, picks: { sandbox: {}, book: { downs: 3, firstDown: 15 } } },
      { from: {}, picks: { sandbox: { physics: { fieldLength: 60 } }, book: { downs: 3 }, rulebook: { downs: 5 } } },
    ];
    for (const { from, picks } of cases) {
      const s = start(from), w = applyPicks(worldOf(s), picks.sandbox, picks.book);
      expect(trialPlan(s, picks).after.rules).toEqual(withRules(w.rules, picks.rulebook ?? {}));
    }
    const s = start({ physics: { fieldLength: 60 } }), rule = RULEBOOK.find((r) => r.id === 'touchback')!, other = rule.choices.find((c) => c.value !== ruleValue(leagueFor(s).rules, rule))!;
    expect(ruleValue(trialPlan(s, { sandbox: sandboxOf(s), book: {}, rulebook: { touchback: other.value } }).after.rules, rule)).toBe(other.value);
  });

  it('with the reshape box ticked has everyone in the shapes, those applied earlier too; without it, says they are not in it', () => {
    const waiting = franchiseOf(applySandbox(worldOf(f), heavy), null), all = reshapePlayers(waiting, heavy.players);
    const ticked = trialPlan(waiting, { sandbox: heavy, book: {}, bodies: 'everyone' }), not = trialPlan(waiting, { sandbox: heavy, book: { downs: 3 } });
    expect(ticked.after.franchise.players).toEqual(all.players);
    expect(ticked.moved).toEqual(['RB']);
    expect(not.moved).toEqual([]);
    expect(not.waiting).toEqual(['RB']);
  });

  it('with the box unticked again in League setup, puts everyone back in his own body', () => {
    const bent = franchiseOf(applySandbox(worldOf(f), heavy, { reshapeNow: true }), null), back = trialPlan(bent, { sandbox: heavy, book: {}, bodies: 'undo', setup: true });
    expect(back.after.franchise.players).toEqual(f.players);
    expect(back.moved).toEqual(['RB']);
  });

  it('leaves a shape the league already has alone, and puts a position set back to standard in its own bodies', () => {
    const w = applySandbox(worldOf(f), heavy, { reshapeNow: true }), bent = franchiseOf(w, null);
    const rule = trialPlan(bent, { sandbox: sandboxOf(bent), book: { downs: 3 } });
    expect(rule.bodies).toEqual([]);
    expect(rule.after.franchise.players).toBe(bent.players);
    expect(trialPlan(bent, none).after.franchise.players).toEqual(f.players);
  });
});

describe('a trial', () => {
  it('of the league as it is changes nothing at all, game for game', async () => {
    const steps: number[] = [], g = await runTrial(trialPlan(f, none), NO_GAMES, 3, { ...here, onStep: (d) => steps.push(d) }).done;
    expect(g.before.length).toBe(3);
    for (const r of trialRows(g)) { expect(r.after).toBe(r.before); expect(r.clear).toBe(false); }
    expect(steps).toEqual([1, 2, 3, 4, 5, 6]);
  }, 60_000);

  it('never changes the league: rules, physics and bodies at once, every part of it write-protected', async () => {
    const mine = frozen(structuredClone(f)), was = JSON.stringify(mine);
    const plan = trialPlan(mine, { sandbox: { ...heavy, physics: { gravity: 0.5 }, aiLaterals: 0.05 }, book: { downs: 3 } });
    const g = await runTrial(plan, NO_GAMES, 2, here).done;
    expect(trialRows(g).some((r) => r.after !== r.before)).toBe(true);
    expect(JSON.stringify(mine)).toBe(was);
  }, 60_000);

  it('played in two goes is the trial played in one', async () => {
    const plan = trialPlan(f, { sandbox: {}, book: { downs: 3 } }), first = await runTrial(plan, NO_GAMES, 2, here).done;
    const both = await runTrial(plan, first, 2, here).done, one = await runTrial(plan, NO_GAMES, 4, here).done;
    expect(both).toEqual(one);
  }, 60_000);

  it('counts what the box leaves out: a light ball makes field goals', async () => {
    const g = await runTrial(trialPlan(f, { sandbox: { physics: { gravity: 0.4 } }, book: {} }), NO_GAMES, 3, here).done, kicks = trialRows(g).find((r) => r.id === 'fieldGoals')!;
    expect(kicks.after).toBeGreaterThan(kicks.before);
    expect(trialRows(g).find((r) => r.id === 'punts')!.before).toBeGreaterThan(0);
  }, 60_000);

  it('plays each side under its own rules', async () => {
    const g = await runTrial(trialPlan(f, { sandbox: {}, book: {}, rulebook: { downs: 3 } }), NO_GAMES, 3, here).done;
    expect(trialRows(g).some((r) => r.after !== r.before)).toBe(true);
  }, 60_000);

  it('told to stop, it finishes the games under way and keeps every one; the page left, only those played on both sides', async () => {
    const plan = trialPlan(f, { sandbox: {}, book: { downs: 3 } });
    let run: ReturnType<typeof runTrial> | null = null, steps = 0;
    run = runTrial(plan, NO_GAMES, 6, { ...here, onStep: (d) => { steps = d; if (d === 5) run!.stop(); } });
    expect((await run.done).before.length).toBe(3);
    expect(steps).toBe(6);
    expect((await runTrial(plan, NO_GAMES, 2, { ...here, gone: () => true }).done).before).toEqual([]);
    let seen = 0;
    const g: TrialGames = await runTrial(plan, NO_GAMES, 6, { ...here, gone: () => ++seen > 9 }).done;
    expect(g.before.length).toBe(g.after.length);
    expect(g.before.length).toBeGreaterThan(0);
    expect(g.before.length).toBeLessThan(6);
  }, 60_000);

  it('in four workers is the trial played here, and stopping keeps every game played', async () => {
    const plan = trialPlan(f, { sandbox: {}, book: { downs: 3 } }), four = (): SimPool | null => openPool(4, standIn);
    const all = await runTrial(plan, NO_GAMES, 5, { open: four }).done;
    expect(all).toEqual(await runTrial(plan, NO_GAMES, 5, here).done);
    let run: ReturnType<typeof runTrial> | null = null, steps = 0;
    run = runTrial(plan, NO_GAMES, 24, { open: four, onStep: (d) => { steps = d; if (d === 3) run!.stop(); } });
    const g = await run.done;
    expect(2 * g.before.length).toBe(steps);
    expect(g.before.length).toBe(4);
  }, 60_000);

  it('a worker that fails: the rest is played here, no game counted twice', async () => {
    const plan = trialPlan(f, { sandbox: {}, book: { downs: 3 } }), warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let sent = 0, steps = 0;
    const breaks = (): WorkerLike => { const w = standIn(), post = w.postMessage; w.postMessage = (m) => { if (m.type === 'game' && ++sent === 4) queueMicrotask(() => w.onerror?.(new Event('error'))); else post(m); }; return w; };
    const g = await runTrial(plan, NO_GAMES, 4, { open: () => openPool(2, breaks), onStep: (d) => { steps = d; } }).done;
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    expect(g).toEqual(await runTrial(plan, NO_GAMES, 4, here).done);
    expect(steps).toBe(8);
  }, 60_000);
});

describe('workers that go without a word', () => {
  it('are given up on: the rest is played here, or, told to stop, the trial ends with what it has', async () => {
    const plan = trialPlan(f, { sandbox: {}, book: { downs: 3 } }), wait = { ...TRIAL_WAIT, quietLooks: 3, lookMs: 400 }, warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dies = (after: number) => (): WorkerLike => { const w = standIn(), post = w.postMessage; let n = 0; w.postMessage = (m) => { if (m.type !== 'game' || ++n <= after) post(m); }; return w; };
    expect(await runTrial(plan, NO_GAMES, 2, { open: () => openPool(1, dies(1)), wait }).done).toEqual(await runTrial(plan, NO_GAMES, 2, here).done);
    let run: ReturnType<typeof runTrial> | null = null;
    run = runTrial(plan, NO_GAMES, 4, { open: () => openPool(1, dies(3)), wait, onStep: (d) => { if (d === 3) run!.stop(); } });
    expect((await run.done).before.length).toBe(1);
    warn.mockRestore();
  }, 60_000);
});

describe('the wait', () => {
  it('is told between a fast device and a slow one, then at this device’s own pace', () => {
    expect(waitWords(10_000)).toBe('under half a minute');
    expect(waitWords(100_000)).toBe('about 2 minutes');
    expect(waitFor(24, null, { quickMs: 500, slowMs: 5000, after: 3, asleep: 8, quietLooks: 60, lookMs: 1000 })).toBe('Under half a minute on a fast phone or computer, about 4 minutes on a slow phone.');
    expect(waitFor(24, 2500)).toBe('About 2 minutes on this device.');
  });
});

describe('the page', () => {
  let page: ReturnType<typeof fakePage> | null = null;
  afterEach(() => { page?.restore(); page = null; forgetTrial(); });
  const cfg = { ...DEFAULT_RULE_TRIAL, sizes: { quick: 1, standard: 2, deep: 3 } };
  const show = (picks: TrialPicks): FakeNode => {
    page ??= fakePage();
    const s = trialSection({ state: f, picks, cfg, ...here }) as unknown as FakeNode;
    page.app.replaceChildren(s);
    return s;
  };

  it('says before, during and beside the result that nobody in the league has changed, and adds more games to those played', async () => {
    const s = show({ sandbox: { ...heavy, physics: { gravity: 0.5 } }, book: { downs: 3 } });
    const year = f.clock.year, says = (): void => { expect(s.textContent).toContain('Trial only: these bodies are used in these test games. Nobody in your league has changed.'); expect(s.textContent).toContain(`In your league they arrive with the drafts, over years, starting with the ${year} draft.`); };
    says();
    expect(s.textContent).toMatch(/Bodies, in these games onlyRBs: 2\d\d lb → 3\d\d lb/);
    expect(s.textContent).toContain('Downs');
    expect(s.textContent).toContain('Gravity');
    s.button(TRIAL_WORDS.go).click();
    says();
    s.button(TRIAL_WORDS.stop);
    await vi.waitFor(() => expect(s.textContent).toContain(TRIAL_WORDS.result(2)), { timeout: 30_000 });
    says();
    expect(s.textContent).toContain(TRIAL_WORDS.coaches);
    s.button('Quick 1').click();
    s.button(TRIAL_WORDS.more(1)).click();
    await vi.waitFor(() => expect(s.textContent).toContain(TRIAL_WORDS.result(3)), { timeout: 30_000 });
    // The same changes opened again: the games are still there. Other changes start again.
    expect(show({ sandbox: { ...heavy, physics: { gravity: 0.5 } }, book: { downs: 3 } }).textContent).toContain(TRIAL_WORDS.result(3));
    expect(show({ sandbox: heavy, book: {} }).textContent).not.toContain(TRIAL_WORDS.result(3));
  }, 60_000);

  it('without bodies says the league hasn’t changed; with the reshape box ticked, that everyone changes on Apply', () => {
    const rules = show({ sandbox: {}, book: { downs: 3 } }).textContent;
    expect(rules).toContain(TRIAL_WORDS.league);
    expect(rules).not.toMatch(/bodies/i);
    expect(show({ sandbox: heavy, book: {}, bodies: 'everyone' }).textContent).toContain(TRIAL_WORDS.arrive('everyone'));
  });

  it('says which button keeps what, when the trial holds more than the rulebook’s picks', () => {
    page ??= fakePage();
    const at = (picks: TrialPicks, o: { listed?: number } = {}): string => trialSection({ state: f, picks, cfg, ...here, ...o })!.textContent!;
    const both: TrialPicks = { sandbox: { physics: { gravity: 0.5 } }, book: {}, rulebook: { downs: 3 } };
    expect(at(both, { listed: 1 })).toContain(TRIAL_WORDS.confirms);
    expect(at(both)).toContain(TRIAL_WORDS.applies);
    expect(at({ sandbox: {}, book: {}, rulebook: { downs: 3 } }, { listed: 1 })).not.toContain(TRIAL_WORDS.confirms);
  });

  it('a shape that changes nobody today says so', () => {
    page = fakePage();
    const waiting = franchiseOf(applySandbox(worldOf(f), heavy), null);
    expect(trialSection({ state: waiting, picks: none, cfg, ...here })!.textContent).toContain(TRIAL_WORDS.later(['RB']));
    const both = { players: { ...heavy.players, WR: { weightLb: { median: 280, p25: 260, p75: 300, min: 150, max: 1000 } } } };
    expect(trialPlan(franchiseOf(applySandbox(worldOf(f), both, { reshapeNow: true }), null), { sandbox: { players: { WR: both.players.WR } }, book: {} }).waiting).toEqual([]);
  });

  it('coach styles alone can’t be tried, and it says so', () => {
    const s = show({ sandbox: { coaches: { invent: { median: 5, p25: 4, p75: 6, min: 0, max: 13 } } }, book: {} });
    expect(s.textContent).toContain(TRIAL_WORDS.nothing);
    expect(s.buttons()).toEqual([]);
    expect(show({ sandbox: { speed: { offense: 'fast' } }, book: {} }).textContent).toContain(TRIAL_WORDS.nothing);
  });

  it('a rulebook choice put back is no pick, and a ticked reshape box alone can be tried', () => {
    page = fakePage();
    const waiting = franchiseOf(applySandbox(worldOf(base), heavy), null), app = page.app;
    mountSandbox(app as unknown as HTMLElement, { state: () => waiting, save: vi.fn(), onBack: () => {}, tab: 'rulebook' });
    app.button('Pick the standard rules').click();
    app.button('Presets').click();
    app.byClass('sb-preset').find((c) => c.textContent.includes('Backyard'))!.button('Use this').click();
    app.button(TRIAL_WORDS.go).click();
    expect(app.textContent).toContain('Downs: 4 → 3');
    expect(app.textContent).not.toContain(TRIAL_WORDS.applies);
    mountSandbox(app as unknown as HTMLElement, { state: () => waiting, save: vi.fn(), onBack: () => {}, tab: 'players' });
    const box = app.all().find((n) => n.type === 'checkbox')!;
    box.checked = true; box.fire('change');
    app.button(TRIAL_WORDS.go).click();
    expect(app.textContent).toMatch(/RBs: 2\d\d lb → 3\d\d lb/);
    expect(app.textContent).toContain(TRIAL_WORDS.arrive('everyone'));
  });

  it('opens from the rules pages’ bar, and trying saves nothing', async () => {
    page = fakePage();
    const mine = frozen(structuredClone(f)), save = vi.fn();
    mountSandbox(page.app as unknown as HTMLElement, { state: () => mine, save, onBack: () => {}, tab: 'presets' });
    expect(page.app.buttons().some((b) => b.textContent === TRIAL_WORDS.go)).toBe(false);
    page.app.byClass('sb-preset').find((c) => c.textContent.includes('Moon game'))!.button('Use this').click();
    page.app.button(TRIAL_WORDS.go).click();
    expect(page.app.textContent).toContain('Gravity');
    expect(page.app.textContent).toContain(TRIAL_WORDS.league);
    expect(save).not.toHaveBeenCalled();
    page.app.button('‹').click();
    expect(page.app.textContent).toContain('not applied yet');
  });
});
