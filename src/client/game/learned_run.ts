/**
 * The learned Oklahoma drill on the game screen (docs/decisions/learned_matchups.md): its snaps, each man's assignment,
 * practice, what each man thinks his options are worth, and the question when you leave. The rules and the learning are
 * in src/game/learned/; the screen calls this and nothing else of it.
 */
import type { PlayerInput, PlayState } from '../../../engine/src';
import { personnelFor, type LineupPlayer } from '../../franchise';
import type { NextPlay } from '../../game/session';
import { averageLineup } from '../../game/rep';
import { wordsOf, type Side } from '../../game/learned/brain';
import { idsOf, lineUpRep, MATCHUP, matchupSetup, type LearnedSeat } from '../../game/learned/matchup';
import type { Assignment } from '../../game/learned/rep';
import { GOALS, situationWords } from '../../game/learned/situation';
import { MIND_ROWS, SIDES, SPEEDS, type LearnedSession, type RepStory } from '../../game/learned/session';
import { el } from '../ui';
import type { PracticeRunner } from './learned_practice';
import './learned_run.css';

export const LEARNED_WORDS = {
  title: 'Learned Oklahoma',
  tile: 'Two empty minds · you teach them',
  seats: { watch: 'Watch', carry: 'Carry', tackle: 'Tackle' } as Record<LearnedSeat, string>,
  man: { back: 'Ball carrier', tackler: 'Tackler' } as Record<Side, string>,
  job: 'assignment',
  asks: {
    back: { none: 'None', line: 'Reach the line', epa: 'EPA' },
    tackler: { none: 'None', line: 'Stop him', epa: 'EPA' },
  } as Record<Side, Record<Assignment, string>>,
  goal: 'Yards to the line', any: 'Any',
  learns: (on: boolean) => `Learning ${on ? 'on' : 'off'}`,
  practice: 'Practice', stop: (left: number) => `Stop (${left.toLocaleString()} to go)`, noJob: 'Give someone an assignment to practice',
  count: (reps: number) => (reps ? `${reps.toLocaleString()} reps learned from` : 'Knows nothing yet'),
  curve: (now: number) => `Reached the line, per 50 practice reps · now ${now}%`,
  seed: (n: number) => `Empty minds (seed ${n})`, seedNew: 'Empty, new seed', sure: 'Tap again to empty',
  stage: (reps: number) => (reps ? `As of ${reps.toLocaleString()} reps` : 'As of zero'), now: 'Now', earlier: 'Earlier', later: 'Later',
  sameMen: 'Same men', snap: 'Snap', settings: 'Settings', close: 'Done',
  who: (b: string, t: string) => `${b} back v ${t} tackler`,
  hint: { watch: '', carry: 'Steer · flick for moves', tackle: 'Steer · the button dives' } as Record<LearnedSeat, string>,
  mind: { none: 'No assignment', line: { back: 'Chance he makes it if he…', tackler: 'Chance he stops him if he…' } as Record<Side, string>, epa: 'EPA if he…' },
  trying: 'trying something', learned: 'Learned',
  send: {
    head: (n: number) => `Send your ${n} rep${n === 1 ? '' : 's'}?`,
    body: 'Share the file with Claude and it can go into the long training. It holds your inputs, nothing about you.',
    yes: 'Send', no: 'Not now', copy: 'Copy instead', copied: 'Copied: paste it to Claude', file: 'oklahoma_reps.json',
  },
};

/** The practice buttons, reps each. */
const PRACTICE_REPS = [100, 1000, 5000];
/** EPA bars run from here to here. */
const EPA_BAR = { lo: -2, hi: 3 };

export interface PanelActs { snap: () => void; again: () => void; redraw: () => void }

/** What the game screen needs of the drill. */
export interface LearnedRun {
  playId: string;
  title: string;
  seat(): LearnedSeat;
  snap(): NextPlay;
  inputs(s: PlayState, yours: readonly PlayerInput[]): PlayerInput[];
  whistle(s: PlayState): RepStory;
  score(): string;
  hint(): string;
  panel(acts: PanelActs): HTMLElement;
  speed(): number;
  idle(): void;
  /** You are leaving: true = it asks first and calls `go` itself. */
  leaving(go: () => void): boolean;
  /** A result stays up this long, and a watched rep snaps this long after lining up (null: it waits for Snap), ms. */
  resultMs: number;
  watchBeatMs: number | null;
}

const worthWords = (a: Assignment, v: number): string => (a === 'epa' ? `${v >= 0 ? '+' : ''}${v.toFixed(1)}` : `${Math.round(100 * Math.min(1, Math.max(0, v)))}%`);

/** What both men think their options are worth, on the field while they play. */
class MindPanel {
  readonly root = el('div', { className: 'lo-mind' });
  private cols = {} as Record<Side, { head: HTMLElement; rows: { row: HTMLElement; bar: HTMLElement; num: HTMLElement }[] }>;
  constructor(private session: LearnedSession) {
    for (const side of SIDES) {
      const head = el('div', { className: 'lo-mind-head' });
      const rows = MIND_ROWS[side].map((r) => { const bar = el('i'), num = el('b'); return { bar, num, row: el('div', { className: 'lo-mind-row' }, [el('span', { text: r.label }), el('div', { className: 'lo-mind-bar' }, [bar]), num]) }; });
      this.cols[side] = { head, rows };
      this.root.appendChild(el('div', { className: `lo-mind-col ${side}` }, [head, ...rows.map((r) => r.row)]));
    }
    this.root.setAttribute('aria-hidden', 'true');
  }
  draw(): void {
    const W = LEARNED_WORDS;
    for (const side of SIDES) {
      const c = this.cols[side], m = this.session.mind[side], a = this.session.settings.asks[side], you = this.session.yours === side;
      c.head.textContent = `${you ? 'You' : W.man[side]}: ${a === 'none' ? W.mind.none : a === 'line' ? W.mind.line[side] : W.mind.epa}${m?.tried ? ` (${W.trying})` : ''}`;
      MIND_ROWS[side].forEach((r, i) => {
        const open = m ? r.of.filter((o) => !Number.isNaN(m.worth[o] ?? NaN)) : [], v = open.length ? Math.max(...open.map((o) => m!.worth[o]!)) : NaN;
        const R = c.rows[i]!, on = !!m && r.of.includes(m.option);
        R.row.className = `lo-mind-row${on ? ' on' : ''}${Number.isNaN(v) ? ' shut' : ''}`;
        const share = Number.isNaN(v) || a === 'none' ? 0 : a === 'epa' ? (v - EPA_BAR.lo) / (EPA_BAR.hi - EPA_BAR.lo) : v;
        R.bar.style.width = `${Math.round(100 * Math.min(1, Math.max(0, share)))}%`;
        R.num.textContent = Number.isNaN(v) ? '' : a === 'none' ? '0' : worthWords(a, v);
      });
    }
  }
}

/** How often the line was reached as practice went on. */
function curveOf(points: readonly number[]): HTMLElement {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), W = 300, H = 44;
  // Long runs are drawn in averages, so the line stays a line.
  const k = Math.max(1, Math.ceil(points.length / 60)), p: number[] = [];
  for (let i = 0; i < points.length; i += k) { const part = points.slice(i, i + k); p.push(part.reduce((a, b) => a + b, 0) / part.length); }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'lo-curve');
  const line = document.createElementNS(NS, 'polyline');
  line.setAttribute('points', p.map((v, i) => `${((i * W) / Math.max(1, p.length - 1)).toFixed(1)},${(H - 2 - (v / 100) * (H - 4)).toFixed(1)}`).join(' '));
  svg.appendChild(line);
  const box = el('div');
  box.appendChild(svg);
  return box;
}

export function learnedRun(session: LearnedSession, practice: PracticeRunner, keep: () => void): LearnedRun {
  let over = true, sure: 'same' | 'new' | null = null, open = true, acts: PanelActs | null = null, shown: HTMLElement | null = null;
  const set = session.settings, W = LEARNED_WORDS, mind = new MindPanel(session);
  const sizeOf = (m: { body: { heightIn: number; weightLb: number } }): string => `${Math.floor(m.body.heightIn / 12)}'${m.body.heightIn % 12}" ${m.body.weightLb} lb`;
  document.body.appendChild(mind.root);
  mind.draw();
  const chip = (text: string, on: boolean | null, go: () => void): HTMLButtonElement => {
    const b = el('button', { className: `lo-chip${on ? ' on' : ''}`, text, onClick: () => { go(); keep(); } });
    if (on !== null) b.setAttribute('aria-pressed', String(on));
    return b;
  };
  const row = (name: string, kids: HTMLElement[]): HTMLElement => { const r = el('div', { className: 'lo-row' }, kids); r.setAttribute('role', 'group'); r.setAttribute('aria-label', name); return r; };
  const changed = (): void => { practice.set(); acts?.again(); };
  const anyJob = (): boolean => SIDES.some((s) => set.asks[s] !== 'none' && set.learn[s]);

  /** What the last rep taught each man, in words. */
  const lessons = (): HTMLElement[] => SIDES.flatMap((s) => {
    const l = practice.lessons[s], a = set.asks[s];
    return l ? [el('div', { className: 'lo-lesson', text: `${W.man[s]} ${W.learned.toLowerCase()}: ${wordsOf(s, l.option)} ${worthWords(a, l.from)} → ${worthWords(a, l.to)}` })] : [];
  });
  const practiceRow = (): HTMLElement => (session.left
    ? row(W.practice, [chip(W.stop(session.left), true, () => practice.practice(0))])
    : row(W.practice, PRACTICE_REPS.map((n) => { const b = chip(`${W.practice} ${n.toLocaleString()}`, null, () => { set.stage = null; practice.practice(n); acts?.redraw(); }); b.disabled = !anyJob(); return b; })));
  const progress = (): HTMLElement[] => [
    el('div', { className: 'lo-count', text: anyJob() || session.reps ? W.count(session.reps) : W.noJob }),
    ...(session.curve.length > 1 ? [curveOf(session.curve), el('div', { className: 'lo-count', text: W.curve(session.curve[session.curve.length - 1]!) })] : []),
  ];
  const stages = (): HTMLElement[] => {
    if (session.stages.length < 2) return [];
    const last = session.stages.length, at = set.stage ?? last;
    const move = (to: number): void => { set.stage = to >= last ? null : to; acts?.again(); };
    const a = chip(`‹ ${W.earlier}`, null, () => move(at - 1)), b = chip(`${W.later} ›`, null, () => move(at + 1));
    a.disabled = at <= 0; b.disabled = at >= last;
    return [el('div', { className: 'lo-row lo-stages' }, [a, el('span', { text: set.stage === null ? W.now : W.stage(session.stages[set.stage]!.reps) }), b])];
  };
  const snapBtn = (): HTMLElement => el('button', { className: 'next lo-snap', text: W.snap, onClick: () => acts?.snap() });
  const empty = (kind: 'same' | 'new', label: string): HTMLElement => el('button', { className: 'lo-reset', text: sure === kind ? W.sure : label, onClick: () => {
    if (sure !== kind) { sure = kind; acts?.redraw(); return; }
    sure = null; set.stage = null; session.tally = [];
    practice.reset(kind === 'new' ? practice.seed + 1 : practice.seed);
    keep(); acts?.again();
  } });

  function build(): HTMLElement {
    const who = el('div', { className: 'lo-who' }, [el('b', { text: situationWords(session.spec.sit) }), el('span', { text: W.who(sizeOf(session.pair.back), sizeOf(session.pair.tackler)) })]);
    if (!open) return el('div', { className: 'lo-panel' }, [...lessons(), ...progress(), ...stages(), practiceRow(), el('div', { className: 'lo-row' }, [chip(W.settings, null, () => { open = true; acts?.redraw(); }), snapBtn()])]);
    const job = (s: Side): HTMLElement => el('div', { className: 'lo-job' }, [
      el('div', { className: 'lo-job-head' }, [el('span', { text: `${W.man[s]}: ${W.job}` }), (() => { const b = el('button', { className: `lo-learn${set.learn[s] ? ' on' : ''}`, text: W.learns(set.learn[s]), onClick: () => { set.learn[s] = !set.learn[s]; practice.set(); keep(); acts?.redraw(); } }); b.setAttribute('aria-pressed', String(set.learn[s])); return b; })()]),
      row(`${W.man[s]} ${W.job}`, (['none', 'line', 'epa'] as const).map((a) => chip(W.asks[s][a], set.asks[s] === a, () => { set.asks[s] = a; changed(); }))),
    ]);
    return el('div', { className: 'lo-panel' }, [
      who,
      row('Who you are', (Object.keys(W.seats) as LearnedSeat[]).map((id) => chip(W.seats[id], set.seat === id, () => { set.seat = id; acts?.again(); }))),
      job('back'), job('tackler'),
      el('div', { className: 'lo-job' }, [el('span', { text: W.goal }), row(W.goal, [...GOALS, 'any' as const].map((g) => chip(g === 'any' ? W.any : String(g), set.goal === g, () => { set.goal = g; changed(); })))]),
      row('Reps', [chip(W.sameMen, set.same, () => { set.same = !set.same; acts?.redraw(); }), ...SPEEDS.map((x) => chip(`${x}×`, set.speed === x, () => { set.speed = x; acts?.redraw(); }))]),
      practiceRow(), ...progress(),
      el('div', { className: 'lo-foot' }, [empty('same', W.seed(practice.seed)), empty('new', W.seedNew)]),
      el('div', { className: 'lo-row lo-end' }, [chip(W.close, null, () => { open = false; acts?.redraw(); }), snapBtn()]),
    ]);
  }
  // Practice moves the count and the curve while the panel is up: it is redrawn in place, at most four times a second.
  let due = false;
  practice.onChange = () => {
    if (due) return;
    due = true;
    window.setTimeout(() => { due = false; if (shown?.isConnected) { const next = build(); shown.replaceWith(next); shown = next; } }, 250);
  };

  return {
    playId: MATCHUP.playId,
    title: W.title,
    resultMs: 1900,
    watchBeatMs: null,
    seat: () => set.seat,
    speed: () => (set.seat === 'watch' ? set.speed : 1),
    snap() {
      if (over) session.begin(); else session.line();
      over = false;
      const { config, sit } = session.scene, setup = matchupSetup(config, session.seed, session.pair, sit);
      const fresh = lineUpRep(config, setup), ids = idsOf(fresh);
      const onField: Record<string, LineupPlayer> = { ...personnelFor(fresh, averageLineup(), averageLineup()) };
      for (const side of SIDES) {
        const p = onField[ids[side]], m = session.pair[side];
        if (p) onField[ids[side]] = { ...p, ratings: { ...p.ratings, ...m.ratings }, body: m.body };
      }
      mind.draw();
      return { offense: set.seat === 'tackle' ? 1 : 0, setup, config, onField, layers: [] };
    },
    inputs(s, yours) { const out = session.inputs(s, yours); mind.draw(); return out; },
    whistle(s) {
      over = true;
      open = false;
      const { story, traces } = session.end(s);
      practice.saw(traces);
      return story;
    },
    score() {
      const t = session.tally, sit = situationWords(session.spec.sit);
      return t.length ? `${sit} · reached it ${t.filter((x) => x.made).length} of ${t.length}` : sit;
    },
    hint: () => W.hint[set.seat],
    panel(a) { acts = a; shown = build(); return shown; },
    idle: () => practice.idle(),
    leaving(go) {
      keep();
      practice.stop();
      const sent = session.toSend(practice.seed), leave = (): void => { mind.root.remove(); go(); };
      if (!sent) { leave(); return true; }
      askToSend(sent.reps.length, JSON.stringify(sent), leave);
      return true;
    },
  };
}

/** "Send your 34 reps?": the phone's share sheet with the file, or a download where there is none. */
function askToSend(n: number, text: string, go: () => void): void {
  const W = LEARNED_WORDS.send;
  const file = new File([text], W.file, { type: 'application/json' });
  const close = (): void => { root.remove(); go(); };
  const send = (): void => {
    const can = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
    if (can) return void navigator.share({ files: [file] }).then(close, (e: unknown) => { if (!(e instanceof DOMException && e.name === 'AbortError')) save(); });
    save();
  };
  const save = (): void => {
    const url = URL.createObjectURL(file), a = el('a');
    a.href = url;
    a.download = W.file;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    close();
  };
  const yes = el('button', { className: 'next', text: W.yes, onClick: send });
  // Some hosts refuse sharing and downloads both: the text itself can still be copied and pasted.
  const copy = el('button', { className: 'lo-reset lo-copy', text: W.copy, onClick: () => { void navigator.clipboard?.writeText(text).then(() => { copy.textContent = W.copied; window.setTimeout(close, 1200); }, () => { /* refused: Send and Not now are still there */ }); } });
  const root = el('div', { className: 'lo-ask' }, [el('div', { className: 'lo-ask-card' }, [
    el('b', { text: W.head(n) }), el('p', { text: W.body }),
    el('div', { className: 'lo-ask-acts' }, [el('button', { className: 'lo-chip', text: W.no, onClick: close }), yes]),
    copy,
  ])]);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', W.head(n));
  document.body.appendChild(root);
  yes.focus();
}
