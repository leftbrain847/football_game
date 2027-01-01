/**
 * "Look ahead" on screen (./look.ts plays it, src/league/look_ahead.ts says what it is): the offer under Try it first,
 * how far it is, and the two histories side by side. Before, during and beside the result it says these are copies and
 * nothing in the real league has changed, and whose bodies these are (J, 2026-12-30). DOM only.
 */
import type { FranchiseState } from '../../franchise';
import { changedShapes, trialPlan, type TrialPicks } from '../../league/rule_trial';
import { canLook, lookFrom, lookPlan, lookWords, LOOK_AHEAD, LOOK_LUCK, type LookResult, type LookRow, type LookSpan } from '../../league/look_ahead';
import { ADAPT_SIDES } from '../../league/adapt/speed';
import { SIDE_LABEL, SPEED_LABEL } from '../../league/adapt/speed_words';
import { learningChanges } from '../../league/learning/words';
import { COACH_PARAMS, measureText, sandboxOf, shapeArrivals, tidySandbox } from '../../league/sandbox';
import { worldKey } from '../../league/store/chunks';
import { familyLabel } from '../../league/insight';
import { segmented } from '../ds/components';
import { chartBox } from '../viz/box';
import { barList } from '../viz/charts';
import { pct } from '../insight/words';
import { table } from '../insight/shell';
import { whatIfSeasons, type WhatIfWords } from '../insight/whatif';
import { shapedMen } from '../sandbox/shapes';
import { toast } from '../kit';
import { el } from '../ui';
import { canWake, setWakeWanted, wakeWanted } from '../wake_lock';
import { OtherTab, type LookJob, type LookRecord, type LookView, type LookWordsOf } from './look';
import { lookAhead, lookOnFile, lookWake, lookWorks } from './look_app';
import { canTry, trialBodies, trialChanges, waitWords, type Arrival } from './rule_trial';
import { timeLeftWords } from './sim';
import '../insight/insight.css';
import './league.css';

/** How long one season of one copy takes, said before any has been played on this device, ms: measured with one worker (docs/decisions/look_ahead.md). */
export const LOOK_WAIT = { quickMs: 520_000, slowMs: 2_300_000, paceKey: 'football-game.look.pace.v1' };

export const LOOK_WORDS = {
  title: 'Look ahead',
  why: 'Plays two copies of your league forward, whole seasons at a time: one as it is, one with your changes. Drafts bring in new players and coaches learn, as in your league. Then you see the two histories side by side.',
  copies: 'These are copies. Looking ahead changes nothing in your league: no player, no rule, no game, no record.',
  bodies: 'The new bodies are on men in the copy only. Looking ahead gives them to nobody in your league.',
  own: 'In the copy everyone is back in his own body from the first game. Looking ahead changes nobody in your league.',
  arrive: (a: Arrival): string => (typeof a === 'string' ? 'You ticked the box to reshape everyone, so in the copy everyone has them from the first game.' : `In the copy they come in with the drafts, as they would in your league, starting with the ${a.draft} draft.`),
  staff: 'Nothing in the copies stops to ask you: your staff answers for your team. If you keep the depth chart to yourself, it stays as you set it.',
  span: 'How far ahead',
  seasons: (n: number): string => `${n} seasons`,
  ten: 'On a phone that is hours with the app open, so 3 is picked for you.',
  week: (year: number, week: number): string => `${year} counts as the first season. Its first ${week === 1 ? 'week is' : `${week} weeks are`} already played, so ${week === 1 ? 'it is' : 'they are'} the same in both copies.`,
  background: 'It runs while you use the rest of the app, and waits while your own league sims. Phones stop it when the app is not showing. It is saved every week and carries on when you open this franchise.',
  replaces: (r: LookRecord): string => `One at a time: this replaces your last look ahead (${LOOK_WORDS.seasons(r.span)}, ${r.league}).`,
  go: (n: number): string => `Look ahead ${n} seasons`,
  starting: 'Making the copies…',
  otherTab: 'Another tab is looking ahead. Finish or delete that one first.',
  noRoom: 'This device has no room for the copies. Free some space and try again.',
  noWorkers: 'This browser can’t play seasons in the background, so Look ahead isn’t here. Try it first still works.',
  draft: 'Look ahead opens once the draft is over.',
  sides: { now: 'As it is', after: 'Your changes' },
  playing: (v: LookView): string => (v.season < 1 ? 'Finishing this offseason' : `Season ${v.season} of ${v.record!.span}`),
  copyOf: { now: 'The copy as it is', after: 'The copy with your changes' },
  held: 'Waiting for your own league to finish simming.',
  elsewhere: 'It is running in another tab, or was interrupted. Open this franchise again to carry on here.',
  paused: 'Paused. Finished weeks are kept.',
  pause: 'Pause', resume: 'Carry on', end: 'End it here', again: 'Look ahead again', forget: 'Delete it',
  soFar: 'So far',
  tried: 'What was tried', men: 'Bodies, in the copy only',
  clear: 'What clearly changed',
  none: 'No yearly number moved further than luck alone can move it, in the seasons luck was measured for.',
  numbers: (y: number): string => `Every number in ${y}`,
  luckCol: 'Luck can do',
  luck: 'Luck can do: how far apart the same league, with nothing changed, can end up when it is played again. It gets bigger by the third season, because which coach finds which play first is luck. Only a gap past it is called clear, and now and then luck goes past it too.',
  unmeasured: 'Luck was measured for three seasons only, so no yearly number after the third is called clear.',
  winners: 'Which bodies win',
  winnersWhy: (y: number): string => `The average starter in ${y}.`,
  noBodies: 'Starters ended up much the same size on both sides.',
  plays: 'Which plays took over',
  playsWhy: (y: number): string => `Share of all snaps in ${y}, the biggest gaps first. This is what happened in these two histories, not proof: luck alone can move a play by about ${Math.round(100 * 3 * Math.SQRT2 * LOOK_LUCK.play)} points of share within three seasons.`,
  noPlays: 'Both sides ran much the same plays.',
  history: 'Season by season',
  underlined: 'Underlined: where the two parted. Champions and best players part by luck too, so read them as two stories, not as proof.',
  done: 'The copies have been deleted. Only this page is kept.',
  use: 'Pick these changes again',
};

const note = (text: string): HTMLElement => el('p', { className: 'ui-note', text });
const sub = (text: string): HTMLElement => el('p', { className: 'lg-trial-sub', text });
const lines = (xs: readonly string[]): HTMLElement => el('ul', { className: 'lg-trial-list' }, xs.map((text) => el('li', { text })));
const said = (...xs: readonly string[]): HTMLElement => el('div', { className: 'lg-trial-note' }, xs.map((text) => el('p', { text })));
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const storage = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
/** This device's own pace, ms a season of one copy, once a look ahead has played some. */
const paceOf = (): number | null => { const v = Number(storage()?.getItem(LOOK_WAIT.paceKey)); return v > 0 ? v : null; };
const keepPace = (v: LookView): void => { if (v.seasonMs !== null) try { storage()?.setItem(LOOK_WAIT.paceKey, String(Math.round(v.seasonMs))); } catch { /* not kept */ } };

/** "about 45 minutes", "about 3 hours". */
export const longWait = (ms: number): string => { const h = ms / 3_600_000; return h < 1.5 ? waitWords(ms) : `about ${h < 10 ? Math.round(h * 2) / 2 : Math.round(h)} hours`; };
/** The wait for `span` seasons on both sides: by this device's pace, or between a fast one and a cheap phone. */
export function lookWait(span: number, ms: number | null = paceOf(), cfg = LOOK_WAIT): string {
  if (ms !== null) return `${cap(longWait(2 * span * ms))} at this device’s pace.`;
  return `Our estimate: ${longWait(2 * span * cfg.quickMs)} on a fast phone or computer, ${longWait(2 * span * cfg.slowMs)} on a slow phone.`;
}

/** What is being tried, in words, kept with the look. */
export function lookWordsOf(state: FranchiseState, picks: TrialPicks): LookWordsOf {
  const was = tidySandbox(sandboxOf(state)), next = tidySandbox(picks.sandbox), shapes = next.players ?? {}, plan = trialPlan(state, picks);
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const coaches = COACH_PARAMS.filter((c) => !same(was.coaches?.[c.id], next.coaches?.[c.id])).map((c) => `Coaches: ${c.label.toLowerCase()} reshaped`);
  const speed = ADAPT_SIDES.filter((x) => (was.speed?.[x] ?? 'normal') !== (next.speed?.[x] ?? 'normal')).map((x) => `${SIDE_LABEL[x]} adapt: ${SPEED_LABEL[was.speed?.[x] ?? 'normal']} → ${SPEED_LABEL[next.speed?.[x] ?? 'normal']}`);
  const practice = was.practiceSnaps !== next.practiceSnaps ? [next.practiceSnaps ? `Teams practice house rules for ${next.practiceSnaps} snaps` : 'Teams practice house rules the standard number of snaps'] : [];
  const all = picks.bodies === 'everyone' || picks.bodies === 'undo';
  const bodies = all ? trialBodies(plan, picks) : changedShapes(state, picks.sandbox).map((p) => (shapes[p] ? cap(shapedMen(p, shapes)) : `${p}s back to standard`));
  const arrival: Arrival = picks.bodies === 'everyone' || picks.bodies === 'undo' ? picks.bodies : { draft: shapeArrivals(state, shapes, !!picks.setup).draft };
  return { changes: [...trialChanges(state, plan, picks), ...coaches, ...speed, ...learningChanges(was.learning, next.learning), ...practice], bodies, whose: !bodies.length ? null : arrival === 'undo' || (arrival === 'everyone' && !Object.keys(shapes).length) ? LOOK_WORDS.own : `${LOOK_WORDS.bodies} ${LOOK_WORDS.arrive(arrival)}` };
}

export interface LookOffer {
  state: FranchiseState;
  picks: TrialPicks;
  /** League setup: the league as it was made, which every apply starts from. */
  before?: FranchiseState;
  /** Started: show how far it is. */
  open: () => void;
  job?: LookJob;
}

/** The offer, under Try it first; null with nothing picked, or no teams yet. */
export function lookSection(o: LookOffer): HTMLElement | null {
  const { state, picks } = o;
  if (!canTry(state)) return null;
  const words = lookWordsOf(state, picks);
  if (!words.changes.length && !words.bodies.length) return null;
  const box = el('div', { className: 'lg-trial-box' }), root = el('section', { className: 'lg-sec ui-card lg-look' }, [el('h3', { text: LOOK_WORDS.title }), box]);
  if (!o.job && !lookWorks()) { box.replaceChildren(note(LOOK_WORDS.noWorkers)); return root; }
  if (!canLook(state)) { box.replaceChildren(note(LOOK_WORDS.why), note(LOOK_WORDS.draft)); return root; }
  let span: LookSpan = LOOK_AHEAD.standard as LookSpan;
  const at = lookFrom(state, span), old = lookOnFile();
  const go = el('button', { className: 'ghost', text: LOOK_WORDS.go(span) }), wrong = el('p', { className: 'ui-error' });
  wrong.hidden = true;
  go.addEventListener('click', () => {
    go.disabled = true;
    go.textContent = LOOK_WORDS.starting;
    // The button has drawn by then: making the copies takes a moment.
    setTimeout(() => {
      const job = o.job ?? lookAhead();
      Promise.resolve().then(() => job.start({ state, world: worldKey(state), plan: lookPlan(state, picks, o.before), span, picks, words })).then(o.open, (e: unknown) => {
        console.warn(e);
        go.disabled = false; go.textContent = LOOK_WORDS.go(span);
        wrong.textContent = e instanceof OtherTab ? LOOK_WORDS.otherTab : LOOK_WORDS.noRoom; wrong.hidden = false;
      });
    }, 30);
  });
  box.replaceChildren(
    note(LOOK_WORDS.why), said(LOOK_WORDS.copies, ...(words.whose ? [words.whose] : [])),
    sub(LOOK_WORDS.span),
    segmented(LOOK_AHEAD.spans.map((n) => ({ id: String(n), label: LOOK_WORDS.seasons(n), note: `${lookWait(n)}${n === 10 ? ` ${LOOK_WORDS.ten}` : ''}` })), String(span), (id) => { span = Number(id) as LookSpan; go.textContent = LOOK_WORDS.go(span); }, LOOK_WORDS.span),
    ...(at.week ? [note(LOOK_WORDS.week(at.from, at.week))] : []), note(LOOK_WORDS.background), ...(old ? [note(LOOK_WORDS.replaces(old))] : []), wrong, go,
  );
  return root;
}

/** One line for the League rules page while there is a look for this league: how far, or that it is ready. */
export function lookRow(world: string, open: () => void): HTMLElement | null {
  const r = lookOnFile();
  if (!r || r.world !== world) return null;
  const text = r.state === 'done' ? `${LOOK_WORDS.title}: ${r.result!.seasons.length} season${r.result!.seasons.length === 1 ? '' : 's'}, side by side` : `${LOOK_WORDS.title}: ${r.state === 'paused' ? 'paused' : 'running'}, ${LOOK_WORDS.seasons(r.span)}`;
  return el('button', { className: 'ui-row ui-card lg-look-row', onClick: open }, [el('span', { className: 'ui-row-main' }, [el('span', { className: 'ui-row-title', text }), el('span', { className: 'ui-row-sub', text: 'Played on copies, not in your league' })]), el('span', { className: 'fr-chev', text: '›' })]);
}

// --- the page ---------------------------------------------------------------------------------------------------

const tried = (r: LookRecord): HTMLElement[] => [
  ...(r.words.changes.length ? [el('div', {}, [sub(LOOK_WORDS.tried), lines(r.words.changes)])] : []),
  ...(r.words.bodies.length ? [el('div', {}, [sub(LOOK_WORDS.men), lines(r.words.bodies)])] : []),
];
const whose = (r: LookRecord): HTMLElement => said(LOOK_WORDS.copies, ...(r.words.whose ? [r.words.whose] : []));

/** The two histories. */
export function lookHistories(r: LookRecord, x: LookResult): HTMLElement[] {
  const num = (n: LookRow, v: number): string => `${v.toFixed(n.digits)}${n.unit}`, last = x.seasons[x.seasons.length - 1]!, bodies = x.bodies.filter((b) => b.clear);
  const keys = [...new Set([...x.plays.map((p) => p.key), ...[...x.top.now, ...x.top.after].map((t) => t.key)])];
  const w: WhatIfWords = { a: LOOK_WORDS.sides.now, b: LOOK_WORDS.sides.after, team: (t) => r.teams[t] ?? { name: t, abbr: t }, family: familyLabel, slot: (k) => (keys.indexOf(k) + 1) % 9 };
  const block = (title: string, ...kids: HTMLElement[]): HTMLElement => el('section', { className: 'lg-look-part' }, [el('h3', { text: title }), ...kids]);
  const say = (m: { weightLb: number; heightIn: number }): string => `${measureText('heightIn', m.heightIn)}, ${measureText('weightLb', m.weightLb)}`;
  return [
    block(LOOK_WORDS.clear, x.clear.length ? lines(x.clear.map(lookWords)) : note(LOOK_WORDS.none), sub(LOOK_WORDS.numbers(last)),
      table([{ label: '' }, { label: w.a, num: true }, { label: w.b, num: true }, { label: LOOK_WORDS.luckCol, num: true }], x.rows.map((n) => ({ cells: [n.label, num(n, n.now), n.clear ? el('b', { text: num(n, n.after) }) : num(n, n.after), n.luck === null ? '–' : `±${num(n, n.luck)}`] }))), note(LOOK_WORDS.luck), ...(x.rows.some((n) => n.luck === null) ? [note(LOOK_WORDS.unmeasured)] : [])),
    block(LOOK_WORDS.winners, ...(bodies.length ? [note(LOOK_WORDS.winnersWhy(last)), table([{ label: '' }, { label: w.a, num: true }, { label: w.b, num: true }], bodies.map((b) => ({ cells: [b.pos, say(b.now), say(b.after)] })))] : [note(LOOK_WORDS.noBodies)])),
    block(LOOK_WORDS.plays, ...(x.plays.length ? [note(LOOK_WORDS.playsWhy(last)), table([{ label: '' }, { label: w.a, num: true }, { label: w.b, num: true }], x.plays.map((p) => ({ cells: [p.label, pct(p.now, 1), pct(p.after, 1)] })))] : [note(LOOK_WORDS.noPlays)]),
      ...(x.top.now.length ? [chartOf(x, w, last)] : [])),
    block(LOOK_WORDS.history, note(LOOK_WORDS.underlined), el('div', { className: 'lg-look-ins' }, whatIfSeasons(x.what, w))),
  ];
}
const chartOf = (x: LookResult, w: WhatIfWords, year: number): HTMLElement => el('div', { className: 'lg-look-charts' }, (['now', 'after'] as const).map((k) =>
  chartBox((wd) => barList(x.top[k].map((t) => ({ key: t.key, label: t.label, value: t.share, slot: w.slot(t.key) })), wd, { fmt: (v) => pct(v, 1), label: `${LOOK_WORDS.sides[k]}: the plays run most` }), { caption: `${LOOK_WORDS.sides[k]}: the plays run most, ${year}` })));

export interface LookPageOptions {
  /** Back to where the look was opened from. */
  back: () => void;
  /** The look's changes, picked again on the rules screen of its league (nothing applied); absent: that league isn't open. */
  use?: (picks: TrialPicks) => void;
  /** The league that is open. */
  world: string;
  job?: LookJob;
}

/** The page's body, drawing itself as the look goes on; it stops listening once it has left the page. */
export function lookPage(o: LookPageOptions): HTMLElement {
  const job = o.job ?? lookAhead(), root = el('div', { className: 'lg-look-page' });
  let bar: HTMLProgressElement | null = null, left: HTMLElement | null = null, at: HTMLElement | null = null, side: HTMLElement | null = null;
  const paint = (): void => {
    const v = job.view();
    keepPace(v);
    if (bar) bar.value = v.share;
    if (left) left.textContent = v.live ? timeLeftWords(v.secondsLeft) : '';
    if (at) at.textContent = LOOK_WORDS.playing(v);
    if (side) side.textContent = LOOK_WORDS.copyOf[v.side];
  };
  const drop = (): HTMLElement => el('button', { className: 'ghost', text: LOOK_WORDS.forget, onClick: () => { if (confirm('Delete this look ahead? Your league isn’t touched.')) void job.drop().then(() => { if (!job.view().record) o.back(); }, (e: unknown) => { console.warn(e); o.back(); }); } });
  const draw = (): void => {
    const v = job.view(), r = v.record;
    bar = null; left = null; at = null; side = null;
    if (!r) { root.replaceChildren(el('section', { className: 'lg-sec ui-card' }, [note('No look ahead here. Pick some changes on League rules, then Try it first.')])); return; }
    if (r.state === 'done') {
      job.see();
      const n = r.result!.seasons;
      root.replaceChildren(el('section', { className: 'lg-sec ui-card lg-look' }, [el('div', { className: 'lg-trial-box' }, [
        sub(`${n.length} season${n.length === 1 ? '' : 's'}, ${n.length === 1 ? n[0] : `${n[0]} to ${n[n.length - 1]}`}, ${r.league}`),
        whose(r), ...(r.note ? [note(r.note)] : []), ...tried(r), ...lookHistories(r, r.result!), whose(r), note(LOOK_WORDS.done),
        ...(o.use && r.world === o.world && !r.picks.setup ? [el('button', { text: LOOK_WORDS.use, onClick: () => { o.use!(r.picks); toast('Picked again, as they were then. Nothing applies until you press Apply.'); } })] : []), drop(),
      ])]));
      return;
    }
    bar = el('progress', { className: 'lg-trial-bar' }); bar.max = 1;
    bar.setAttribute('aria-label', 'Look ahead progress');
    left = note(''); at = el('b', { className: 'lg-look-at' }); side = note('');
    const paused = r.state === 'paused', why = paused ? r.note || LOOK_WORDS.paused : v.held ? LOOK_WORDS.held : !v.live ? LOOK_WORDS.elsewhere : '';
    const wake = v.live && canWake() && !wakeWanted() ? [el('button', { className: 'ghost lg-small-btn', text: 'Keep the screen on meanwhile', onClick: () => { setWakeWanted(true); lookWake(); draw(); } })] : [];
    root.replaceChildren(el('section', { className: 'lg-sec ui-card lg-look' }, [el('div', { className: 'lg-trial-box' }, [
      at, side, bar, ...(why ? [note(why)] : []), left, whose(r),
      el('div', { className: 'lg-look-btns' }, [
        paused ? el('button', { text: LOOK_WORDS.resume, onClick: () => job.resume() }) : el('button', { className: 'ghost', text: LOOK_WORDS.pause, onClick: () => job.pause() }),
        ...(r.result ? [el('button', { className: 'ghost', text: LOOK_WORDS.end, onClick: () => void job.finish().catch((e: unknown) => console.warn(e)) })] : [drop()]),
      ]),
      ...wake, note(LOOK_WORDS.background), note(LOOK_WORDS.staff), ...tried(r),
    ])]), ...(r.result ? [el('section', { className: 'lg-sec ui-card lg-look' }, [el('h3', { text: `${LOOK_WORDS.soFar}: ${r.result.seasons.join(', ')}` }), el('div', { className: 'lg-trial-box' }, lookHistories(r, r.result))])] : []));
    paint();
  };
  const off = job.on((e) => { if (!root.isConnected) { off(); return; } if (e.type === 'progress') paint(); else draw(); });
  draw();
  return root;
}
