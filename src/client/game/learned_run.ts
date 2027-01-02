/**
 * A learned drill on the game screen (docs/decisions/learned_matchups.md): its snaps, each man's assignment,
 * practice, what each man thinks his options are worth, and the question when you leave. The rules and the learning are
 * in src/game/learned/; the screen calls this and nothing else of it.
 */
import type { PlayerInput, PlayState, Vec } from '../../../engine/src';
import { personnelFor, type LineupPlayer } from '../../franchise';
import type { NextPlay } from '../../game/session';
import { averageLineup } from '../../game/rep';
import { ASSIGNMENTS, lineUp, SIDES, type Assignment, type Sent, type Side } from '../../game/learned/drill';
import type { LearnedSeat } from '../../game/learned/matchup';
import { SPEEDS, type LearnedSession, type RepStory, type Stage } from '../../game/learned/session';
import type { Inset } from '../../game/still_camera';
import { el } from '../ui';
import type { PracticeRunner } from './learned_practice';
import './learned_run.css';

export const LEARNED_WORDS = {
  watch: 'Watch',
  job: 'assignment',
  asks: { none: 'None', epa: 'EPA' },
  /** In the lab, how strongly he follows his assignment. */
  strong: { none: 'Off', epa: 'EPA only', q25: '25%', q50: '50%', q75: '75%', line: 'Full' } as Record<Assignment, string>,
  any: 'Any',
  /** The trained levels, and the mind he has on this phone. */
  learnedTo: 'How much he has learned (reps)', level: (reps: number) => (reps ? reps.toLocaleString() : 'Empty'), yours: 'Yours',
  learns: (on: boolean) => `Learning ${on ? 'on' : 'off'}`,
  practice: 'Practice', stop: (left: number) => `Stop (${left.toLocaleString()} to go)`, noJob: 'Give someone an assignment to practice',
  count: (reps: number) => (reps ? `${reps.toLocaleString()} rep${reps === 1 ? '' : 's'} learned from` : 'Knows nothing yet'),
  curve: (what: string, now: number) => `${what}, per 50 practice reps · now ${now}%`,
  seed: (n: number) => `Empty minds (seed ${n})`, seedNew: 'Empty, new seed', sure: 'Tap again to empty',
  stage: (reps: number) => (reps ? `As of ${reps.toLocaleString()} reps` : 'As of zero'), now: 'Now', earlier: 'Earlier', later: 'Later',
  sameMen: 'Same men', snap: 'Snap', settings: 'Settings', close: 'Done',
  /** What he says is what he believes, not the odds: after 1,000 reps both men can be far too sure. */
  thinks: 'He thinks it works if he…',
  mind: { none: 'No assignment', epa: 'EPA if he…', mixed: 'Mix of job and EPA if he…' },
  lead: 'the play gets going first',
  trying: 'trying something', learned: 'Learned',
  send: {
    head: (n: number) => `Send your ${n} rep${n === 1 ? '' : 's'}?`,
    body: 'Share the file with Claude and it can go into the long training. It holds your inputs, nothing about you.',
    yes: 'Send', no: 'Not now', copy: 'Copy instead', copied: 'Copied: paste it to Claude', file: (id: string) => `${id.replace('learned_', '')}_reps.json`,
  },
};

/** More lines than this on a man's panel in the lab, and only what is open to him now is shown. */
const MIND_LINES = 8;
/** The practice buttons, reps each. */
const PRACTICE_REPS = [100, 1000, 5000];
/** EPA bars run from here to here. */
const EPA_BAR = { lo: -2, hi: 3 };
const SEATS: readonly LearnedSeat[] = ['watch', 'carry', 'tackle'];
const sideOf = (seat: LearnedSeat): Side | null => (seat === 'carry' ? 'back' : seat === 'tackle' ? 'tackler' : null);

export interface PanelActs { snap: () => void; again: () => void; redraw: () => void }

/** What the game screen needs of the drill. */
export interface LearnedRun {
  playId: string;
  title: string;
  seat(): LearnedSeat;
  snap(): NextPlay;
  inputs(s: PlayState, yours: readonly PlayerInput[]): Sent[];
  /** The defender you play, and whether the stick is your man's from snap to whistle (a man without the ball) and he throws. */
  defender(s: PlayState): string;
  /** Lines on the field the man you are is told. */
  marks?(s: PlayState): Vec[][];
  /** Open on the wide camera. */
  wide?: boolean;
  /** Watched from a camera that stands still (src/game/still_camera.ts): who must be in the picture, and the part of the screen something lies over. */
  still?: { men(s: PlayState): { pos: Vec; vel?: Vec }[]; inset(w: number, h: number): Inset };
  stick: boolean;
  throws: boolean;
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

const worthWords = (a: Assignment, v: number): string => (a !== 'line' ? a !== 'epa' ? v.toFixed(2) : `${v >= 0 ? '+' : ''}${v.toFixed(1)}` : `${Math.round(100 * Math.min(1, Math.max(0, v)))}%`);

/** What both men think their options are worth, on the field while they play. */
class MindPanel {
  readonly root = el('div', { className: 'lo-mind' });
  private cols = {} as Record<Side, { head: HTMLElement; rows: { row: HTMLElement; bar: HTMLElement; num: HTMLElement }[] }>;
  constructor(private session: LearnedSession) {
    for (const side of SIDES) {
      const head = el('div', { className: 'lo-mind-head' });
      const rows = session.drill.rows[side].map((r) => { const bar = el('i'), num = el('b'); return { bar, num, row: el('div', { className: 'lo-mind-row' }, [el('span', { text: r.label }), el('div', { className: 'lo-mind-bar' }, [bar]), num]) }; });
      this.cols[side] = { head, rows };
      this.root.appendChild(el('div', { className: `lo-mind-col ${side}` }, [head, ...rows.map((r) => r.row)]));
    }
    this.root.setAttribute('aria-hidden', 'true');
    if (session.drill.strength) for (const side of SIDES) if (session.drill.rows[side].length > MIND_LINES) this.cols[side].head.parentElement!.classList.add('long');
  }
  /** `lead`: the play is on, and it isn't theirs to decide yet (a route being run to the throw). */
  draw(lead = false): void {
    const W = LEARNED_WORDS, D = this.session.drill;
    for (const side of SIDES) {
      const c = this.cols[side], m = this.session.mind[side], a = this.session.settings.asks[side], you = this.session.yours === side;
      if (lead) { c.head.textContent = `${you ? 'You' : D.words.man[side]}: ${W.lead}`; continue; }
      c.head.textContent = `${you ? 'You' : D.words.man[side]}: ${a === 'none' ? W.mind.none : a === 'line' ? (D.strength ? W.thinks : D.words.chance[side]) : a === 'epa' ? W.mind.epa : W.mind.mixed}${m?.tried ? ` (${W.trying})` : ''}`;
      D.rows[side].forEach((r, i) => {
        const open = m ? r.of.filter((o) => !Number.isNaN(m.worth[o] ?? NaN)) : [], v = open.length ? Math.max(...open.map((o) => m!.worth[o]!)) : NaN;
        const R = c.rows[i]!, on = !!m && r.of.includes(m.option);
        R.row.className = `lo-mind-row${on ? ' on' : ''}${Number.isNaN(v) ? ' shut' : ''}`;
        const share = Number.isNaN(v) || a === 'none' ? 0 : a === 'line' ? v : (v - EPA_BAR.lo) / (EPA_BAR.hi - EPA_BAR.lo);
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

export function learnedRun(session: LearnedSession, practice: PracticeRunner, keep: () => void, trained: readonly Stage[] = []): LearnedRun {
  let over = true, sure: 'same' | 'new' | null = null, open = true, acts: PanelActs | null = null, shown: HTMLElement | null = null;
  const set = session.settings, W = LEARNED_WORDS, D = session.drill, V = D.words, lab = D.strength, mind = new MindPanel(session);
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
  /** A trained mind is shown as he is, trying nothing out, until you turn his learning on. */
  const learning = (s: Side, on: boolean): void => { set.learn[s] = on; practice.set(); };
  const anyJob = (): boolean => SIDES.some((s) => set.asks[s] !== 'none' && set.learn[s]);

  /** What the last rep taught each man, in words. */
  const lessons = (): HTMLElement[] => SIDES.flatMap((s) => {
    const l = practice.lessons[s], a = set.asks[s];
    return l ? [el('div', { className: 'lo-lesson', text: `${V.man[s]} ${W.learned.toLowerCase()}: ${D.options[s][l.option]?.words ?? ''} ${worthWords(a, l.from)} → ${worthWords(a, l.to)}` })] : [];
  });
  const practiceRow = (): HTMLElement => (session.left
    ? row(W.practice, [chip(W.stop(session.left), true, () => practice.practice(0))])
    : row(W.practice, PRACTICE_REPS.map((n) => { const b = chip(`${W.practice} ${n.toLocaleString()}`, null, () => { set.stage = null; practice.practice(n); acts?.redraw(); }); b.disabled = !anyJob(); return b; })));
  const progress = (): HTMLElement[] => [
    el('div', { className: 'lo-count', text: anyJob() || session.reps ? W.count(session.reps) : W.noJob }),
    ...(session.curve.length > 1 ? [curveOf(session.curve), el('div', { className: 'lo-count', text: W.curve(V.curve, session.curve[session.curve.length - 1]!) })] : []),
  ];
  const stages = (): HTMLElement[] => {
    // With a trained mind in, what the two of them were earlier isn't these two.
    if (session.stages.length < 2 || SIDES.some((s) => session.level[s] !== undefined)) return [];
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
    const who = el('div', { className: 'lo-who' }, [el('b', { text: V.sit(session.spec.sit) }), el('span', { text: `${sizeOf(session.pair.back)} ${V.who.back} v ${sizeOf(session.pair.tackler)} ${V.who.tackler}` })]);
    if (!open) return el('div', { className: 'lo-panel' }, [...lessons(), ...progress(), ...stages(), practiceRow(), el('div', { className: 'lo-row' }, [chip(W.settings, null, () => { open = true; acts?.redraw(); }), snapBtn()])]);
    const job = (s: Side): HTMLElement => el('div', { className: 'lo-job' }, [
      el('div', { className: 'lo-job-head' }, [el('span', { text: lab ? `${V.man[s]}: ${V.job[s].toLowerCase()}` : `${V.man[s]}: ${W.job}` }), (() => { const b = el('button', { className: `lo-learn${set.learn[s] ? ' on' : ''}`, text: W.learns(set.learn[s]), onClick: () => { set.learn[s] = !set.learn[s]; practice.set(); keep(); acts?.redraw(); } }); b.setAttribute('aria-pressed', String(set.learn[s])); return b; })()]),
      row(`${V.man[s]} ${W.job}`, (lab ? ASSIGNMENTS : (['none', 'line', 'epa'] as const)).map((a) => chip(lab ? W.strong[a] : a === 'line' ? V.job[s] : W.asks[a as 'none' | 'epa'], set.asks[s] === a, () => { set.asks[s] = a; changed(); }))),
      // How much he has learned: a trained mind of so many reps, or the one this phone taught.
      ...(trained.length ? [el('span', { text: W.learnedTo }), row(`${V.man[s]}: ${W.learnedTo}`, [...trained.map((t) => chip(W.level(t.reps), session.level[s] === t.reps, () => { practice.load(s, { reps: t.reps, mind: t[s] }); learning(s, false); set.stage = null; acts?.again(); })),
        chip(W.yours, session.level[s] === undefined, () => { if (session.level[s] !== undefined) { practice.load(s, null); learning(s, true); } acts?.again(); })])] : []),
    ]);
    const goals = (): HTMLElement => { const r = row(V.goal, [...D.goals, 'any' as const].map((g) => chip(g === 'any' ? W.any : D.goalWords?.(g) ?? String(g), set.goal === g, () => { set.goal = g; changed(); }))); r.classList.add('goals'); if (D.goals.length > 6) r.classList.add('many'); return r; };
    return el('div', { className: `lo-panel set${lab ? ' lab' : ''}` }, [
      who,
      row('Who you are', SEATS.map((id) => chip(sideOf(id) ? V.seat[sideOf(id)!] : W.watch, set.seat === id, () => { set.seat = id; acts?.again(); }))),
      job('back'), job('tackler'),
      el('div', { className: 'lo-job' }, [el('span', { text: V.goal }), goals()]),
      row('Reps', [chip(W.sameMen, set.same, () => { set.same = !set.same; acts?.redraw(); }), ...SPEEDS.map((x) => chip(`${x}×`, set.speed === x, () => { set.speed = x; acts?.redraw(); }))]),
      ...(lab ? [...progress(), practiceRow()] : [practiceRow(), ...progress()]),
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
    playId: D.playId,
    title: lab ? V.tile : V.title,
    stick: !!D.mine,
    throws: !!D.throws,
    wide: lab && lineUp(D, session.scene.config, D.setup(session.scene.config, session.seed, session.spec)).call.type === 'pass',
    marks: (s) => D.marks?.(s, session.scene, sideOf(set.seat), D.men(s)) ?? [],
    defender: (s) => D.men(s).tackler,
    resultMs: 1900,
    watchBeatMs: null,
    seat: () => set.seat,
    speed: () => (set.seat === 'watch' ? set.speed : 1),
    snap() {
      if (over) session.begin(); else session.line();
      over = false;
      const { config } = session.scene, setup = D.setup(config, session.seed, session.spec);
      const fresh = lineUp(D, config, setup), ids = D.men(fresh);
      const onField: Record<string, LineupPlayer> = { ...personnelFor(fresh, averageLineup(), averageLineup()) };
      for (const side of SIDES) {
        const p = onField[ids[side]], m = session.pair[side];
        if (p) onField[ids[side]] = { ...p, ratings: { ...p.ratings, ...m.ratings }, body: m.body };
      }
      mind.draw();
      return { offense: set.seat === 'tackle' ? 1 : 0, setup, config, onField, layers: [] };
    },
    inputs(s, yours) { const out = session.inputs(s, yours); mind.draw(lab && s.phase === 'live' && !D.live(s) && !SIDES.some((x) => session.mind[x])); return out; },
    whistle(s) {
      over = true;
      open = false;
      const { story, traces } = session.end(s);
      practice.saw(traces);
      return story;
    },
    score() {
      const t = session.tally, sit = V.sit(session.spec.sit);
      return t.length ? `${sit} · ${V.tally(t.filter((x) => x.made).length, t.length)}` : sit;
    },
    hint: () => { const s = sideOf(set.seat); return s ? V.hint[s] : ''; },
    panel(a) { acts = a; shown = build(); return shown; },
    idle: () => practice.idle(),
    leaving(go) {
      keep();
      practice.stop();
      const sent = session.toSend(practice.seed), leave = (): void => { mind.root.remove(); go(); };
      if (!sent) { leave(); return true; }
      askToSend(sent.reps.length, JSON.stringify(sent), W.send.file(D.id), leave);
      return true;
    },
  };
}

/** "Send your 34 reps?": the phone's share sheet with the file, or a download where there is none. */
function askToSend(n: number, text: string, name: string, go: () => void): void {
  const W = LEARNED_WORDS.send;
  const file = new File([text], name, { type: 'application/json' });
  const close = (): void => { root.remove(); go(); };
  const send = (): void => {
    const can = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
    if (can) return void navigator.share({ files: [file] }).then(close, (e: unknown) => { if (!(e instanceof DOMException && e.name === 'AbortError')) save(); });
    save();
  };
  const save = (): void => {
    const url = URL.createObjectURL(file), a = el('a');
    a.href = url;
    a.download = name;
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
