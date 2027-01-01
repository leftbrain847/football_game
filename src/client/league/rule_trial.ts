/**
 * "Try it first" on anything picked and not applied yet: rules, house rules, physics and bodies, together
 * (src/league/rule_trial.ts). A choice of how many games, an honest wait, the games dealt to workers where there are
 * any (else played here one at a time with the page alive between them), then what clearly changed; Play more adds to
 * the games already played. The league is only read, nothing is saved, and the page says so before, during and beside
 * the result (J, 2026-12-30). DOM only.
 */
import { draftOf, type FranchiseState } from '../../franchise';
import { learningChanges } from '../../league/learning/words';
import { measureText, sandboxOf, shapeArrivals, tidySandbox, type ReshapeRow } from '../../league/sandbox';
import { ruleChanges } from '../../league/rulebook';
import { clearAt, DEFAULT_RULE_TRIAL, NO_GAMES, trialContext, trialJobs, trialLine, trialPlan, trialRows, trialWords, type RuleTrialConfig, type TrialGames, type TrialLine, type TrialPicks, type TrialPlan, type TrialRow, type TrialSide, type TrialSize } from '../../league/rule_trial';
import { playJob, type GameJob } from '../../league/season';
import { segmented } from '../ds/components';
import { lateralWords } from '../lab/rules_summary';
import { shapedMen } from '../sandbox/shapes';
import { followedLines } from '../tips/followed';
import { tipBox } from '../tips/wait';
import { el } from '../ui';
import { holdWake, wakeWanted } from '../wake_lock';
import { learnPool } from './learn';
import type { SimPool } from './pool';

/** How long the games take, said before any has been played on this device (after that, its own pace is used). */
export const TRIAL_WAIT = {
  /** One game's share of the wait, ms, measured with one worker: a computer, and the same browser slowed to a cheap phone (docs/decisions/try_it_first.md). */
  quickMs: 1300,
  slowMs: 7000,
  /** Games finished before the time left is told: the first ones warm the code up. */
  after: 3,
  /** A gap this many times the pace so far is the phone asleep, and counts as no more. */
  asleep: 8,
  /** No game from the workers for this many looks, a second apart (a sleeping phone doesn't look): they are gone, as phones drop them without a word. */
  quietLooks: 60,
  lookMs: 1000,
};

/** When bodies reach the league itself: with the drafts from this one on, or everyone at once (the reshape box is ticked), or everyone back in his own (it was). */
export type Arrival = { draft: number } | 'everyone' | 'undo';

export const TRIAL_WORDS = {
  title: 'Try it first',
  why: 'Plays the same games twice: once in your league as it is, once in a throwaway copy with your changes in. Then it shows what clearly changed.',
  what: 'In this trial',
  men: 'Bodies, in these games only',
  games: 'How many games',
  size: { quick: 'Quick', standard: 'Standard', deep: 'Deep' } satisfies Record<TrialSize, string>,
  each: (n: number): string => `${n} games each way`,
  /** Fewer games see less: said by the choice, not after. */
  sees: { quick: 'Shows only big effects.', standard: 'Shows clear effects.', deep: 'Shows smaller effects too.' } satisfies Record<TrialSize, string>,
  go: 'Try it first',
  more: (n: number): string => `Play ${n} more`,
  moreTitle: 'Play more',
  moreWhy: (n: number): string => `Adds to the ${n} games each way already played. More games show smaller effects.`,
  stop: 'Stop here',
  at: (done: number, of: number): string => `${done} of ${of} games played`,
  stopping: 'Finishing the games under way…',
  leave: 'Leaving this page stops it too. What it has played, but for the last few games, is kept until you change something.',
  result: (n: number): string => `What changed in ${n} game${n === 1 ? '' : 's'} each way, both teams together`,
  same: 'No clear change',
  none: (n: number): string => `Nothing changed clearly in ${n} games each way. A small effect needs more games to show, and one that needs coaches to learn it would not show here at all.`,
  few: (n: number, least: number): string => `${n} game${n === 1 ? ' is' : 's are'} too few to tell anything. It takes at least ${least} each way.`,
  league: 'Trial only: your league hasn’t changed, and nothing here is saved.',
  bodies: 'Trial only: these bodies are used in these test games. Nobody in your league has changed.',
  arrive: (a: Arrival): string => (a === 'everyone' ? 'You ticked the box to reshape everyone, so in your league they all change when you apply.' : a === 'undo' ? 'You unticked the box to reshape everyone, so in your league they get their own bodies back when you apply.' : `In your league they arrive with the drafts, over years, starting with the ${a.draft} draft.`),
  coaches: 'Coaches haven’t adapted yet. In your league they learn what pays over the seasons, so these numbers can move.',
  earlier: (n: number): string => `New shapes you applied earlier, at ${n} position${n === 1 ? '' : 's'}, are still arriving with the drafts. They are not part of this trial.`,
  later: (ps: readonly string[]): string => `The new shape for ${ps.map((p) => `${p}s`).join(', ')} changes nobody in your league today, only the draft classes to come, so there is nothing of it to try yet.`,
  apart: 'Not in the trial: how coaches and players learn and how long teams practice. Those show over seasons, not in one game.',
  /** On the rulebook's review: Confirm there takes the rulebook picks and nothing else in the trial. */
  confirms: 'Confirm here applies the rulebook changes only. The rest you apply on their own tabs.',
  /** Opened from another tab with rulebook picks waiting. */
  applies: 'To keep these: confirm the rulebook changes on the Rulebook tab, and press Apply for the rest.',
  nothing: 'Nothing here can be tried in a few games: how coaches and players learn and how long teams practice show over seasons.',
  failed: 'The games couldn’t be played here.',
};

const nextTask = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));

/** "under a minute", "about 2 minutes": never more exact than it is. */
export function waitWords(ms: number): string {
  if (ms < 50_000) return ms < 25_000 ? 'under half a minute' : 'under a minute';
  const m = Math.max(1, Math.round(ms / 60_000));
  return `about ${m} minute${m === 1 ? '' : 's'}`;
}

/** This device's own pace, ms of waiting a game, once it has played some. */
let pace: number | null = null;

/** The wait for `games` each way: by this device's pace, or between a quick phone and a cheap one. */
export function waitFor(games: number, ms: number | null = pace, cfg = TRIAL_WAIT): string {
  if (ms !== null) return `${cap(waitWords(2 * games * ms))} on this device.`;
  const lo = waitWords(2 * games * cfg.quickMs), hi = waitWords(2 * games * cfg.slowMs);
  return lo === hi ? `${cap(hi)}.` : `${cap(lo)} on a fast phone or computer, ${hi} on a slow phone.`;
}
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export interface TrialRun {
  /** The games played, those handed in first: all of them, or as far as it got when stopped (whole pairs only). */
  done: Promise<TrialGames>;
  /** Stop once the few games under way have finished on both sides, so nothing played is lost. */
  stop(): void;
}
export interface TrialRunOptions {
  cfg?: RuleTrialConfig;
  open?: () => SimPool | null;
  /** After each game: how many of this run's games are done, and the wait left at this pace (null: too early to say). */
  onStep?: (done: number, of: number, leftMs: number | null) => void;
  /** The page is gone: looked at after every game. */
  gone?: () => boolean;
  wait?: typeof TRIAL_WAIT;
}

/** Play `add` more games each way, on top of `had`. A worker that fails: the rest is played here. */
export function runTrial(plan: TrialPlan, had: TrialGames, add: number, o: TrialRunOptions = {}): TrialRun {
  const cfg = o.cfg ?? DEFAULT_RULE_TRIAL, wait = o.wait ?? TRIAL_WAIT, jobs = trialJobs(plan.now.franchise, had.before.length, had.before.length + add, cfg.seed), of = 2 * jobs.length;
  const contexts = [trialContext(plan.now), trialContext(plan.after)] as const, wake = wakeWanted() ? holdWake() : null;
  let pool: SimPool | null = null, gone = false, stopping = false, played = 0, busy = 0, last = performance.now();
  const step = (): void => {
    if (gone) return;
    if (o.gone?.()) { gone = true; pool?.close(); return; }
    // A gap far past the pace is the phone asleep, not a slow game.
    const now = performance.now(), gap = now - last, each = played ? busy / played : 0;
    last = now;
    busy += played >= TRIAL_WAIT.after ? Math.min(gap, TRIAL_WAIT.asleep * each) : gap;
    played++;
    if (played >= TRIAL_WAIT.after) pace = busy / played;
    o.onStep?.(played, of, played >= TRIAL_WAIT.after ? (busy / played) * (of - played) : null);
  };
  /** `work`, or an error once the workers have been silent too long. */
  const heard = async <T>(work: Promise<T>): Promise<T> => {
    let looks = 0, at = played, timer: ReturnType<typeof setInterval> | undefined;
    const silent = new Promise<never>((_, no) => { timer = setInterval(() => { if (played !== at) { at = played; looks = 0; } else if (++looks >= wait.quietLooks) no(new Error('the workers went quiet')); }, wait.lookMs); });
    try { return await Promise.race([work, silent]); } finally { clearInterval(timer); }
  };
  /** `deal` played on one side; null when the page is gone. */
  const playSide = async (side: 0 | 1, deal: readonly GameJob[], key: number): Promise<TrialLine[] | null> => {
    if (pool) {
      const at = played;
      try {
        pool.setContext(key, contexts[side]);
        return (await heard(pool.play(key, deal, step))).map(trialLine);
      } catch (e) {
        // Told to stop while waiting on workers that are gone: what was played before is the trial.
        if (gone || stopping) return null;
        console.warn('The trial’s workers failed; playing it here.', e);
        pool.close();
        pool = null;
        played = at;
      }
    }
    const lines: TrialLine[] = [];
    for (const job of deal) {
      await nextTask();
      if (gone || o.gone?.()) { gone = true; return null; }
      lines.push(trialLine(playJob(contexts[side], job)));
      step();
    }
    return lines;
  };
  const go = async (): Promise<TrialGames> => {
    const before = [...had.before], after = [...had.after];
    pool = (o.open ?? learnPool)();
    // A game a worker each turn, on one side and then on the other: little is under way when it stops.
    const turn = pool?.size ?? 1;
    let key = 0;
    try {
      for (let at = 0; at < jobs.length && !gone && !stopping; at += turn) {
        const deal = jobs.slice(at, at + turn), first = (at / turn) % 2 ? 1 : 0;
        const a = await playSide(first, deal, ++key), b = a && (await playSide(first ? 0 : 1, deal, ++key));
        if (!a || !b) break;
        before.push(...(first ? b : a));
        after.push(...(first ? a : b));
      }
    } finally { pool?.close(); wake?.release(); }
    return { before, after };
  };
  return { done: go(), stop: () => { stopping = true; } };
}

/** Every change in the trial but the bodies, in words: rules, physics and house rules, then laterals. */
export function trialChanges(state: FranchiseState, plan: TrialPlan, picks: TrialPicks): string[] {
  const out = ruleChanges(plan.now.rules, plan.after.rules).map((c) => c.text);
  const was = tidySandbox(sandboxOf(state)).aiLaterals, next = tidySandbox(picks.sandbox).aiLaterals;
  if (was !== next) out.push(lateralWords(next) ?? 'AI ball carriers never lateral');
  return out;
}

/** The men at each changed position, on average: in the league, then in these games. */
export function trialBodies(plan: TrialPlan, picks: TrialPicks): string[] {
  const shapes = tidySandbox(picks.sandbox).players ?? {};
  const say = (m: ReshapeRow['moves'][number], v: number): string => (m.measure === 'overall' ? String(Math.round(v)) : measureText(m.measure, v));
  return plan.moved.map((pos) => {
    const moves = plan.bodies.find((b) => b.position === pos)?.moves ?? [];
    if (moves.length) return `${pos}s: ${moves.map((m) => `${m.measure === 'overall' ? 'overall ' : ''}${say(m, m.before)} → ${say(m, m.after)}`).join(', ')}`;
    return shapes[pos] ? shapedMen(pos, shapes) : `${pos}s in their own bodies`;
  });
}

/** What a trial can't show is picked too (coach styles, how fast each side adapts, what it learns from, practice time). */
const pickedApart = (state: FranchiseState, picks: TrialPicks): boolean => {
  const was = tidySandbox(sandboxOf(state)), next = tidySandbox(picks.sandbox);
  return JSON.stringify(was.coaches ?? {}) !== JSON.stringify(next.coaches ?? {}) || JSON.stringify(was.speed ?? {}) !== JSON.stringify(next.speed ?? {}) || learningChanges(was.learning, next.learning).length > 0 || was.practiceSnaps !== next.practiceSnaps;
};

/** The rows as they read: what clearly changed, then the rest in one line. */
export function trialResult(rows: readonly TrialRow[], games: number, cfg: RuleTrialConfig = DEFAULT_RULE_TRIAL): HTMLElement[] {
  if (clearAt(games, cfg) === Infinity) return [el('p', { className: 'ui-note', text: TRIAL_WORDS.few(games, cfg.least) })];
  const clear = rows.filter((r) => r.clear), rest = rows.filter((r) => !r.clear);
  if (!clear.length) return [el('p', { className: 'ui-note', text: TRIAL_WORDS.none(games) })];
  return [
    el('ul', { className: 'lg-trial-list' }, clear.map((r) => el('li', { text: trialWords(r) }))),
    ...(rest.length ? [el('p', { className: 'ui-note', text: `${TRIAL_WORDS.same}: ${rest.map((r) => r.label.split(',')[0]!.toLowerCase()).join(', ')}.` })] : []),
  ];
}

/** Whose bodies they are, in full: beside the choice, while it plays and beside the result. */
export const trialNote = (bodies: boolean, arrival: Arrival): string => (bodies ? `${TRIAL_WORDS.bodies} ${TRIAL_WORDS.arrive(arrival)}` : TRIAL_WORDS.league);

export interface TrialOptions {
  state: FranchiseState;
  picks: TrialPicks;
  /** On the rulebook's review, which lists this many picks itself: the trial's own list shows only when it holds more. */
  listed?: number;
  cfg?: RuleTrialConfig;
  open?: () => SimPool | null;
}

/** Trials started: one that ends after a newer one began keeps nothing. */
let runs = 0;
/** The last trial's games: opened again with the very same league and changes, they are still there to add to. */
let kept: { state: FranchiseState; key: string; games: TrialGames } | null = null;

/** Can this league's picks be tried at all: it has teams (a full draft still to come has none). */
export const canTry = (state: FranchiseState): boolean => draftOf(state)?.kind !== 'full';

/** The trial of what is picked, or null when there are no teams to play it or nothing is picked. */
export function trialSection(o: TrialOptions): HTMLElement | null {
  const { state, picks } = o, cfg = o.cfg ?? DEFAULT_RULE_TRIAL;
  if (!canTry(state)) return null;
  const plan = trialPlan(state, picks), changes = trialChanges(state, plan, picks), men = trialBodies(plan, picks), apart = pickedApart(state, picks);
  const any = changes.length + men.length;
  const later = plan.later.length ? [TRIAL_WORDS.later(plan.later)] : [];
  if (!any && !apart && !later.length) return null;
  const note = (text: string): HTMLElement => el('p', { className: 'ui-note', text });
  const said = (...lines: readonly string[]): HTMLElement => el('div', { className: 'lg-trial-note' }, lines.map((text) => el('p', { text })));
  const box = el('div', { className: 'lg-trial-box' }), root = el('section', { className: 'lg-sec ui-card lg-trial' }, [el('h3', { text: TRIAL_WORDS.title }), box]);
  box.setAttribute('aria-live', 'polite');
  if (!any) { box.replaceChildren(...later.map(note), ...(apart ? [note(TRIAL_WORDS.nothing)] : [])); return root; }
  const shapes = tidySandbox(picks.sandbox).players ?? {};
  const whose = trialNote(men.length > 0, picks.bodies === 'everyone' || picks.bodies === 'undo' ? picks.bodies : { draft: shapeArrivals(state, shapes, !!picks.setup).draft });
  const key = JSON.stringify([plan.after.rules, shapes, picks.bodies ?? 'changed', cfg]);
  const earlier = plan.waiting.length ? [note(TRIAL_WORDS.earlier(plan.waiting.length))] : [];
  const rows = (title: string, lines: readonly string[]): HTMLElement[] => (lines.length ? [el('div', {}, [el('p', { className: 'lg-trial-sub', text: title }), el('ul', { className: 'lg-trial-list' }, lines.map((text) => el('li', { text })))])] : []);
  const list = [...(changes.length > (o.listed ?? 0) ? rows(TRIAL_WORDS.what, changes) : []), ...rows(TRIAL_WORDS.men, men), ...later.map(note), ...earlier];
  // Two buttons keep these, one here and one elsewhere: said, so nobody confirms three downs and expects the moon.
  const mixed = any > (o.listed ?? 0) && (o.listed || Object.keys(picks.rulebook ?? {}).length > 0), split = mixed ? [note(o.listed ? TRIAL_WORDS.confirms : TRIAL_WORDS.applies)] : [];
  let games: TrialGames = kept && kept.state === state && kept.key === key ? kept.games : NO_GAMES, size: TrialSize = 'standard';

  /** The choice of games, its wait, and the button that plays them. */
  const choice = (): HTMLElement[] => {
    const go = el('button', { ...(o.listed ? { className: 'ghost' } : {}), onClick: () => play(cfg.sizes[size]) }), n = games.before.length;
    const name = (): void => { go.textContent = n ? TRIAL_WORDS.more(cfg.sizes[size]) : TRIAL_WORDS.go; };
    const ids = Object.keys(cfg.sizes) as TrialSize[];
    name();
    return [
      ...(n ? [el('p', { className: 'lg-trial-sub', text: TRIAL_WORDS.moreTitle }), note(TRIAL_WORDS.moreWhy(n))] : [el('p', { className: 'lg-trial-sub', text: TRIAL_WORDS.games })]),
      segmented(ids.map((id) => ({ id, label: `${TRIAL_WORDS.size[id]} ${cfg.sizes[id]}`, note: `${TRIAL_WORDS.each(cfg.sizes[id])}. ${TRIAL_WORDS.sees[id]} ${waitFor(cfg.sizes[id])}` })), size, (id) => { size = id; name(); }, TRIAL_WORDS.games),
      go,
    ];
  };
  const before = (): void => box.replaceChildren(note(TRIAL_WORDS.why), said(whose), ...list, ...split, ...(apart ? [note(TRIAL_WORDS.apart)] : []), ...choice());
  const result = (): void => {
    const n = games.before.length, head = el('p', { className: 'lg-trial-sub', text: TRIAL_WORDS.result(n) }), out = el('div', {}, [head, ...trialResult(trialRows(games, cfg), n, cfg)]);
    box.replaceChildren(out, said(whose, TRIAL_WORDS.coaches), ...(apart ? [note(TRIAL_WORDS.apart)] : []), ...choice(), ...list, ...split);
  };
  function play(add: number): void {
    const bar = el('progress', { className: 'lg-trial-bar' }), at = note(''), left = note(waitFor(add)), halt = el('button', { className: 'ghost', text: TRIAL_WORDS.stop });
    const step = (done: number, of: number, ms: number | null): void => { bar.max = of; bar.value = done; at.textContent = TRIAL_WORDS.at(done, of); if (ms !== null) left.textContent = done < of ? `${cap(waitWords(ms))} left.` : ''; };
    step(0, 2 * add, null);
    box.replaceChildren(bar, at, left, said(whose), halt, note(TRIAL_WORDS.leave), tipBox(() => followedLines(state)), ...list);
    const mine = ++runs, run = runTrial(plan, games, add, { cfg, onStep: step, gone: () => !root.isConnected, ...(o.open ? { open: o.open } : {}) });
    halt.addEventListener('click', () => { halt.disabled = true; halt.textContent = TRIAL_WORDS.stopping; run.stop(); });
    run.done.then(
      (g) => { games = g; if (mine === runs) kept = { state, key, games }; if (g.before.length) result(); else before(); },
      (e: unknown) => { console.error(e); box.replaceChildren(el('p', { className: 'ui-error', text: TRIAL_WORDS.failed }), ...choice()); },
    );
  }
  if (games.before.length) result(); else before();
  return root;
}

/** Forget this device's pace and the last trial's games (tests). */
export function forgetTrial(): void { pace = null; kept = null; }
export type { TrialSide };
