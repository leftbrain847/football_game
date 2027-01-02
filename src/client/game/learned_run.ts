/**
 * The learned Oklahoma drill on the game screen (docs/decisions/learned_matchups.md): its snaps, its settings before each
 * rep, its words after it, and the question when you leave. The rules and the learning are in src/game/learned/; the
 * screen calls this and nothing else of it.
 */
import type { PlayerInput, PlayState } from '../../../engine/src';
import { personnelFor, type LineupPlayer } from '../../franchise';
import type { NextPlay } from '../../game/session';
import { averageLineup } from '../../game/rep';
import { idsOf, lineUpRep, MATCHUP, matchupSetup, type LearnedSeat } from '../../game/learned/matchup';
import { LEVELS, SPEEDS, type LearnedSession, type Level, type RepStory } from '../../game/learned/session';
import { el } from '../ui';
import type { PracticeRunner } from './learned_practice';
import './learned_run.css';

export const LEARNED_WORDS = {
  title: 'Learned Oklahoma',
  tile: 'One on one · they learn from you',
  seats: { carry: 'Carry', tackle: 'Tackle', watch: 'Watch' } as Record<LearnedSeat, string>,
  learnBack: 'Offense learns', learnTackler: 'Defense learns', on: 'On', off: 'Off',
  snap: 'Snap', settings: 'Settings', reset: 'Reset learning', resetSure: 'Tap again to reset',
  who: (b: string, t: string) => `${b} back v ${t} tackler`,
  hint: { carry: 'Steer · flick for moves', tackle: 'Steer · the button dives', watch: '' } as Record<LearnedSeat, string>,
  practiced: (n: number, kept: number) => (n ? `${n.toLocaleString()} practice reps · changed ${kept} time${kept === 1 ? '' : 's'} today` : 'Fresh from the long training'),
  send: {
    head: (n: number) => `Send your ${n} rep${n === 1 ? '' : 's'}?`,
    body: 'Share the file with Claude and it can go into the next training for everyone. It holds your inputs, nothing about you.',
    yes: 'Send', no: 'Not now', copy: 'Copy instead', copied: 'Copied: paste it to Claude', file: 'oklahoma_reps.json',
  },
};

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
  /** A result stays up this long, and a watched rep snaps this long after lining up, ms. */
  resultMs: number;
  watchBeatMs: number;
}

export function learnedRun(session: LearnedSession, practice: PracticeRunner, keep: () => void): LearnedRun {
  let over = true;
  let reset = false;
  // All the settings before the first rep; after it a slim bar, so the back isn't behind them.
  let open = true;
  const set = session.settings;
  const sizeOf = (m: { body: { heightIn: number; weightLb: number } }): string => `${Math.floor(m.body.heightIn / 12)}'${m.body.heightIn % 12}" ${m.body.weightLb} lb`;
  const avg = (a: number[]): string => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '–');
  return {
    playId: MATCHUP.playId,
    title: LEARNED_WORDS.title,
    resultMs: 1900,
    watchBeatMs: 1500,
    seat: () => set.seat,
    speed: () => (set.seat === 'watch' ? set.speed : 1),
    snap() {
      if (over) session.begin(); else session.line();
      over = false;
      const config = session.config, setup = matchupSetup(config, session.seed, session.pair);
      const fresh = lineUpRep(config, setup), ids = idsOf(fresh);
      const onField: Record<string, LineupPlayer> = { ...personnelFor(fresh, averageLineup(), averageLineup()) };
      for (const side of ['back', 'tackler'] as const) {
        const p = onField[ids[side]], m = session.pair[side];
        if (p) onField[ids[side]] = { ...p, ratings: { ...p.ratings, ...m.ratings }, body: m.body };
      }
      return { offense: set.seat === 'tackle' ? 1 : 0, setup, config, onField, layers: [] };
    },
    inputs: (s, yours) => session.inputs(s, yours),
    whistle(s) {
      over = true;
      open = false;
      const { story, traces } = session.end(s);
      practice.saw(traces);
      return story;
    },
    score() {
      const t = session.tally[set.seat];
      return `${LEARNED_WORDS.seats[set.seat]} · rep ${session.rep} · ${avg(t)} yds a rep`;
    },
    hint: () => LEARNED_WORDS.hint[set.seat],
    panel(acts) {
      const W = LEARNED_WORDS;
      const pick = <T extends string | number>(name: string, items: readonly { id: T; label: string }[], on: T, go: (id: T) => void): HTMLElement => {
        const row = el('div', { className: 'lo-row' }, items.map((i) => {
          const b = el('button', { className: `lo-chip${i.id === on ? ' on' : ''}`, text: i.label, onClick: () => { if (i.id !== on) { go(i.id); keep(); } } });
          b.setAttribute('aria-pressed', String(i.id === on));
          return b;
        }));
        row.setAttribute('role', 'group');
        row.setAttribute('aria-label', name);
        return row;
      };
      const learns = (side: 'back' | 'tackler', label: string): HTMLElement => {
        const on = set.learn[side];
        const b = el('button', { className: `lo-chip${on ? ' on' : ''}`, text: `${label}: ${on ? W.on : W.off}`, onClick: () => { set.learn[side] = !on; keep(); acts.redraw(); } });
        b.setAttribute('aria-pressed', String(on));
        return b;
      };
      const snap = el('button', { className: 'next lo-snap', text: W.snap, onClick: acts.snap });
      const who = el('div', { className: 'lo-who', text: W.who(sizeOf(session.pair.back), sizeOf(session.pair.tackler)) });
      if (!open) return el('div', { className: 'lo-panel' }, [who, el('div', { className: 'lo-row' }, [el('button', { className: 'lo-chip', text: W.settings, onClick: () => { open = true; acts.redraw(); } }), snap])]);
      const again = el('button', { className: 'lo-reset', text: reset ? W.resetSure : W.reset, onClick: () => {
        if (reset) { practice.reset(); reset = false; keep(); acts.again(); } else { reset = true; acts.redraw(); }
      } });
      return el('div', { className: 'lo-panel' }, [
        who,
        pick('Who you are', (Object.keys(W.seats) as LearnedSeat[]).map((id) => ({ id, label: W.seats[id] })), set.seat, (id) => { set.seat = id; acts.again(); }),
        pick('Difficulty', (Object.keys(LEVELS) as Level[]).map((id) => ({ id, label: LEVELS[id].label })), set.level, (id) => { set.level = id; acts.again(); }),
        el('div', { className: 'lo-row' }, [learns('back', W.learnBack), learns('tackler', W.learnTackler)]),
        ...(set.seat === 'watch' ? [pick('Speed', SPEEDS.map((x) => ({ id: x, label: `${x}×` })), set.speed as (typeof SPEEDS)[number], (x) => { set.speed = x; acts.redraw(); })] : []),
        el('div', { className: 'lo-foot' }, [el('span', { text: W.practiced(session.practiced, session.changes) }), ...(session.practiced || reset ? [again] : [])]),
        snap,
      ]);
    },
    idle: () => practice.idle(),
    leaving(go) {
      keep();
      practice.stop();
      const sent = session.toSend();
      if (!sent) return false;
      askToSend(sent.reps.length, JSON.stringify(sent), go);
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
