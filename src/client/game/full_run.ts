/**
 * The full-play test on the game screen (docs/decisions/learned_matchups.md): a core play with all 22, a small map to pick
 * any man or group on, his two dials, and while the snap runs what the picked man is thinking. The rules are in
 * src/game/learned/full/; the screen runs this as a learned drill you watch (`LearnedRun`) and needs nothing else of it.
 */
import type { PlayerInput, PlaySetup, PlayState } from '../../../engine/src';
import { personnelFor, type LineupPlayer } from '../../franchise';
import { averageLineup } from '../../game/rep';
import { GROUP_IDS, LEARNINGS, dialsOf, groupOf, mapOf, setDials, shared, shortName, type GroupId, type Learning, type ManDials } from '../../game/learned/full/dials';
import { ASSIGNMENTS, SHARE, ringAt, type Assignment } from '../../game/learned/drill';
import { CORE, CORE_LOOKS, CORE_PLAYS, partsOf, placeName, type CorePart } from '../../game/learned/core_plays';
import { TRIAL, Trial, sideDials, type Tried } from '../../game/learned/full/trial';
import { DEFENSE_IDS, FullSession, SITUATIONS, SPEEDS, pickPlay, readFull } from '../../game/learned/full/session';
import { DialMinds, type Library, type Now } from '../../game/learned/full/minds';
import { describePlay, type NextPlay } from '../../game/session';
import { el } from '../ui';
import type { LearnedRun, PanelActs } from './learned_run';
import './learned_run.css';
import './full_run.css';

export const FULL_WORDS = {
  title: 'Full play', tile: 'All 22 · set how much each man has learned',
  groups: { everyone: 'Everyone', offense: 'Offense', defense: 'Defense', qb: 'QB', back: 'Back', receivers: 'Routes', line: 'O-line', front: 'D-line', backers: 'Backers', secondary: 'DBs' } as Record<GroupId, string>,
  parts: { no_lines: 'No lines', lines: 'Lines and carrier', lines_backers: 'And linebackers', full: 'All 22' } as Record<CorePart, string>,
  learning: 'Learned', strength: 'Assignment', keeps: (on: boolean, here: number) => `Keeps learning ${on ? 'on' : 'off'}${here ? ` · ${here} here` : ''}`,
  learned: (l: Learning) => (l === 'ai' ? "Today's AI" : l === 0 ? 'Empty' : l.toLocaleString()),
  mark: (l: Learning) => (l === 'ai' ? 'AI' : l >= 1000 ? `${l / 1000}k` : String(l)),
  strong: (s: Assignment) => (s === 'none' ? 'Off' : s === 'epa' ? 'EPA only' : s === 'line' ? 'Full' : `${SHARE[s] * 100}%`),
  explain: (s: Assignment) => (s === 'none' ? 'Nothing asked, nothing paid' : s === 'epa' ? 'Paid in EPA only' : s === 'line' ? 'Paid only for doing his job' : `${SHARE[s] * 100}% for his job, ${100 - SHARE[s] * 100}% EPA`),
  aiMan: 'Runs on today\u2019s AI, which always follows its assignment',
  mixed: 'They differ: a tap sets them all',
  same: 'Same snap', other: 'New snap', snap: 'Snap', call: (f: FullSession) => `${f.play.label} v ${f.settings.defense}`, men: 'Men and dials', play: 'Play', close: 'Play', score: (n: number, epa: number) => `${n} snap${n === 1 ? '' : 's'} · ${epa >= 0 ? '+' : ''}${epa.toFixed(2)} EPA each`,
  tryMany: `Try ${TRIAL.snaps}`, practice: `Practice ${TRIAL.snaps}`, practiced: 'Practiced · ', own: ' · with what they learned here', trying100: (n: number) => `${n} of ${TRIAL.snaps}…`,
  tried: (t: Tried) => `${t.yards.toFixed(1)} yds · ${t.epa >= 0 ? '+' : ''}${t.epa.toFixed(2)} EPA · ${Math.round(100 * t.good)}% good`,
  side: (d: ManDials | null) => (!d ? 'Mixed' : d.learning === 'ai' ? "Today's AI" : `${FULL_WORDS.learned(d.learning)}${d.learning === 0 ? '' : ` ${FULL_WORDS.strong(d.strength)}`}`),
  zone: 'Nobody has learned to guard an area yet: in a zone, a learned defender goes with the nearest receiver.',
  even: 'Near even: he mixes, and tends to keep going',
  none: 'No trained mind', stands: (why: string) => `No trained mind for this: ${why}. He stands.`,
  engine: (why: string) => `The engine does this part for him: ${why}.`, idle: (why: string) => `Nothing to decide: ${why}.`,
  lacked: (n: number) => `${n} ${n === 1 ? 'man' : 'men'} had no trained mind for part of it`,
  looksAt: (n: string) => ` · looking at ${n}`, trying: 'trying something', waiting: 'Waiting for the snap', ai: "Today's AI",
  onField: 'On the field', look: 'How they line up', defense: 'Defense', before: 'The man before', after: 'The next man', hold: 'Freeze', go: 'Go on',
  forget: 'Forget', forgetAll: 'Everyone forgets what he learned here',
};

/** A frame's share for going over the last snap, between snaps, ms. */
const STUDY_MS = 8;

const colour = (l: Learning): string => `learn-${l === 'ai' ? 'ai' : LEARNINGS.indexOf(l)}`;

/** The picked man's thoughts, on the field while the snap runs. */
class ThoughtCard {
  readonly root = el('div', { className: 'fp-card' });
  private head = el('b'); private sub = el('div', { className: 'fp-card-sub' }); private rows = el('div'); private foot = el('div', { className: 'fp-card-foot' });
  private acts = el('div', { className: 'fp-card-acts' });
  constructor(step: (by: -1 | 1) => void, hold: () => boolean) {
    const btn = (text: string, label: string, go: (b: HTMLElement) => void): HTMLElement => { const b: HTMLButtonElement = el('button', { text, onClick: () => go(b) }); b.setAttribute('aria-label', label); return b; };
    for (const b of [btn('‹', FULL_WORDS.before, () => step(-1)), btn(FULL_WORDS.hold, FULL_WORDS.hold, (b) => { b.textContent = hold() ? FULL_WORDS.go : FULL_WORDS.hold; }), btn('›', FULL_WORDS.after, () => step(1))]) this.acts.appendChild(b);
    for (const x of [this.head, this.sub, this.rows, this.foot, this.acts]) this.root.appendChild(x);
  }
  draw(name: string, d: ManDials, now: Now | null, who: string, lacked: number): void {
    const W = FULL_WORDS;
    this.head.textContent = `${name} · ${W.learned(d.learning)}${d.learning === 'ai' ? '' : ` · ${W.strong(d.strength)}`}`;
    this.root.classList.toggle('none', now?.kind === 'none');
    this.sub.textContent = d.learning === 'ai' ? '' : !now ? W.waiting : now.kind === 'none' ? W.stands(now.why) : now.kind === 'idle' ? W.idle(now.why) : now.kind === 'engine' ? W.engine(now.why) : `${now.matchup}${who}${now.tried ? ` (${W.trying})` : ''}`;
    const rows = now?.kind === 'mind' ? now.rows : [];
    while (this.rows.childElementCount > rows.length) this.rows.lastElementChild!.remove();
    while (this.rows.childElementCount < rows.length) this.rows.appendChild(el('div', { className: 'lo-mind-row' }, [el('span'), el('div', { className: 'lo-mind-bar' }, [el('i')]), el('b')]));
    const open = rows.filter((r) => !Number.isNaN(r.worth)).map((r) => r.worth), lo = Math.min(0, ...open), span = Math.max(1e-6, Math.max(0, ...open) - lo);
    rows.forEach((r, i) => {
      const e = this.rows.children[i]!, shut = Number.isNaN(r.worth);
      e.className = `lo-mind-row${now?.kind === 'mind' && now.picked === i ? ' on' : ''}${shut ? ' shut' : ''}`;
      e.children[0]!.textContent = r.label;
      (e.children[1]!.firstElementChild as HTMLElement).style.width = shut || open.every((v) => v === 0) ? '0%' : `${Math.round((100 * (r.worth - lo)) / span)}%`;
      e.children[2]!.textContent = shut ? '' : r.worth === 0 ? '0' : r.worth.toFixed(2);
    });
    const best = Math.max(...open), took = now?.kind === 'mind' ? rows[now.picked]?.worth ?? NaN : NaN, even = now?.kind === 'mind' && !now.tried && took < best && best !== took;
    this.foot.textContent = [even ? W.even : '', lacked ? W.lacked(lacked) : ''].filter(Boolean).join(' · ');
  }
}

export interface FullOptions { stored: unknown; keep: (v: unknown) => void; library: Library; start: number }

export function fullRun(o: FullOptions): LearnedRun & { session: FullSession } {
  const W = FULL_WORDS;
  let onField: Record<string, LineupPlayer> = {}, np: NextPlay | null = null;
  // Average men on both sides, each with his own ratings and body.
  const withMen = (setup: PlaySetup, fresh: PlayState): PlaySetup => {
    onField = { ...personnelFor(fresh, averageLineup(), averageLineup()) };
    const men = Object.entries(onField);
    return { ...setup, ratings: Object.fromEntries(men.map(([id, p]) => [id, p.ratings])), bodies: Object.fromEntries(men.flatMap(([id, p]) => (p.body ? [[id, p.body]] : []))) };
  };
  const session: FullSession = new FullSession(readFull(o.stored), o.start, new DialMinds(o.library), withMen), set = session.settings;
  let picked: string[] = ['RB'], over = true, tab: 'men' | 'play' = 'men', acts: PanelActs | null = null;
  // Many snaps with no screen, a few ms a frame while lined up: what a setting is worth. The last few stay for comparing.
  let trial: Trial | null = null, said = 0;
  const trials: { what: string; tried: Tried }[] = [];
  let practiced = 0;
  const learnsNow = (): boolean => session.spots.some((x) => { const d = dialsOf(set.dials, x.place); return d.keeps && d.learning !== 'ai' && d.strength !== 'none'; });
  const tryMany = (learn: boolean): void => { trial = new Trial(set, o.library, withMen, session.minds, learn ? (o.start ^ Math.imul(++practiced, 0x9e3779b1)) >>> 0 : null); said = 0; acts?.redraw(); };
  const whatOf = (t: Trial): string => `${t.practice === null ? '' : W.practiced}${session.play.label}: ${sides()}${t.practice === null && learnsNow() && session.spots.some((x) => session.minds.learnedHere(x.id) > 0) ? W.own : ''}`;
  const sides = (): string => { const on = session.spots.map((x) => x.place); return `${W.side(sideDials(set.dials, 'offense', on))} v ${W.side(sideDials(set.dials, 'defense', on))}`; };
  const tryOn = (until: () => boolean): void => {
    if (!trial) return;
    trial.run(until);
    if (trial.done) { trials.unshift({ what: whatOf(trial), tried: trial.tried }); trials.length = Math.min(trials.length, 3); trial = null; if (up) acts?.redraw(); }
    else if (trial.n >= said + 10) { said = trial.n; if (up) acts?.redraw(); }
  };
  let frozen = false;
  /** Lined up, the panel over the field. */
  let up = true;
  const card = new ThoughtCard((by) => {
    const ids: string[] = session.spots.map((x) => x.place), i = Math.max(0, ids.findIndex((x) => picked.includes(x)));
    picked = [ids[(i + by + ids.length) % ids.length]!];
    drawCard();
    if (up) acts?.redraw();
  }, () => (frozen = !frozen));
  document.body.appendChild(card.root);
  const spotOf = (place: string): FullSession['spots'][number] => session.spots.find((x) => x.place === place) ?? session.spots[0]!;
  const drawCard = (): void => {
    const me = spotOf(picked.find((x) => session.spots.some((y) => y.place === x)) ?? 'RB'), now = session.minds.nowOf(me.id), nameOf = (id: string | null): string => shortName(session.spots.find((x) => x.id === id)?.place ?? ''), who = now?.kind !== 'mind' ? '' : now.to ? W.looksAt(nameOf(now.to)) : now.foe ? ` v ${nameOf(now.foe)}` : '';
    card.draw(shortName(me.place), dialsOf(set.dials, me.place), now, who, session.minds.lacked.size);
  };
  const keep = (): void => o.keep(set);
  const chip = (text: string, on: boolean | null, go: () => void): HTMLButtonElement => {
    const b = el('button', { className: `lo-chip${on ? ' on' : ''}`, text, onClick: () => { go(); keep(); } });
    if (on !== null) b.setAttribute('aria-pressed', String(on));
    return b;
  };
  const row = (name: string, kids: HTMLElement[], cls = ''): HTMLElement => { const r = el('div', { className: `lo-row ${cls}` }, kids); r.setAttribute('role', 'group'); r.setAttribute('aria-label', name); return r; };
  /** A dial changed: the same snap lines up again with it. */
  const turn = (to: Partial<ManDials>): void => { set.dials = setDials(set.dials, picked, to); acts?.again(); };

  function map(): HTMLElement {
    const at = mapOf(session.spots, session.config.sport.field.widthYds), root = el('div', { className: 'fp-map' });
    for (const s of session.spots) {
      const d = dialsOf(set.dials, s.place), p = at[s.place]!, on = picked.includes(s.place);
      const b = el('button', { className: `fp-man ${s.side} ${colour(d.learning)}${on ? ' on' : ''}${session.minds.lacked.has(s.id) ? ' lacked' : ''}`, onClick: () => { picked = [s.place]; drawCard(); acts?.redraw(); } }, [el('span', { text: shortName(s.place) }), el('i', { text: W.mark(d.learning) })]);
      b.style.left = `${(100 * p.x).toFixed(2)}%`;
      b.style.top = `${p.row * 20}%`;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', `${placeName(s.place, set.look)}, ${W.learned(d.learning)}, ${W.strong(d.strength)}`);
      root.appendChild(b);
    }
    return root;
  }
  function menTab(): HTMLElement[] {
    const learned = shared(set.dials, picked, 'learning'), strength = shared(set.dials, picked, 'strength'), keeps = shared(set.dials, picked, 'keeps');
    const group = GROUP_IDS.find((g) => { const ids = groupOf(g); return ids.length === picked.length && ids.every((id) => picked.includes(id)); });
    const who = picked.length === 1 ? shortName(picked[0]!) : group ? W.groups[group] : `${picked.length}`;
    const job = picked.length === 1 ? session.jobs[spotOf(picked[0]!).id]?.words ?? null : null;
    const jobs = row(W.strength, ASSIGNMENTS.map((s) => chip(W.strong(s), strength === s && learned !== 'ai', () => turn({ strength: s }))));
    // Today's AI has no such dial: it is shown, and waits for a man who learns.
    if (learned === 'ai') for (const b of jobs.querySelectorAll('button')) b.disabled = true;
    const hereOf = (id: string): number => session.minds.learnedHere(id), here = picked.length === 1 ? hereOf(spotOf(picked[0]!).id) : 0, anyKept = session.spots.some((x) => hereOf(x.id) > 0);
    const keepsOn = el('button', { className: `lo-learn${keeps && learned !== 'ai' ? ' on' : ''}`, text: W.keeps(!!keeps && learned !== 'ai', here), onClick: () => { turn({ keeps: !keeps }); keep(); } });
    keepsOn.setAttribute('aria-pressed', String(!!keeps));
    const forget = el('button', { className: 'lo-learn', text: W.forget, onClick: () => { session.minds.forget(); acts?.again(); } });
    forget.setAttribute('aria-label', W.forgetAll);
    keepsOn.disabled = learned === 'ai';
    return [
      el('div', { className: 'fp-side' }, [row('Who', GROUP_IDS.map((g) => chip(W.groups[g], group === g, () => { picked = [...groupOf(g)]; drawCard(); acts?.redraw(); })), 'fp-groups'),
        map()]),
      el('div', { className: 'fp-side' }, [
      el('div', { className: 'fp-who' }, [el('b', { text: who }), ...(job ? [el('span', { text: job })] : [])]),
      el('div', { className: 'lo-job' }, [el('div', { className: 'lo-job-head' }, [el('span', { text: W.learning }), ...(anyKept ? [forget] : []), keepsOn]), row(W.learning, LEARNINGS.map((l) => chip(W.learned(l), learned === l, () => turn({ learning: l }))), 'fp-six')]),
      el('div', { className: 'lo-job' }, [el('span', { text: `${W.strength}: ${learned === 'ai' ? W.aiMan : strength === undefined ? W.mixed : W.explain(strength)}` }), jobs]),
      ]),
    ];
  }
  function playTab(): HTMLElement[] {
    const again = (f: () => void) => (): void => { f(); acts?.again(); };
    return [
      row(W.play, CORE_PLAYS.map((p) => chip(p.label, set.play === p.id, again(() => pickPlay(set, p.id)))), 'fp-plays'),
      el('div', { className: 'lo-count', text: session.play.idea }),
      row(W.onField, partsOf(session.play).map((x) => chip(W.parts[x], set.part === x, again(() => { set.part = x; })))),
      // A run with only the lines has nobody out wide to line up another way.
      ...(set.part === 'lines' || set.part === 'lines_backers' ? [] : [row(W.look, CORE_LOOKS.map((x) => chip(CORE.looks[x].label, set.look === x, again(() => { set.look = x; }))), 'fp-looks')]),
      row(W.defense, DEFENSE_IDS.map((d) => chip(`v ${CORE.defenses[d].label}`, set.defense === d, again(() => { set.defense = d; })))),
      row('Situation', SITUATIONS.map((x) => chip(x.words, set.down === x.down && set.distance === x.distance, again(() => { set.down = x.down; set.distance = x.distance; })))),
      row('Snaps', [chip(W.same, set.same, () => { set.same = !set.same; acts?.redraw(); }), chip(W.other, null, again(() => session.reroll())), ...SPEEDS.map((x) => chip(`${x}×`, set.speed === x, () => { set.speed = x; acts?.redraw(); }))]),
    ];
  }
  const build = (): HTMLElement => el('div', { className: 'lo-panel fp-panel' }, [
    row('Settings', [chip(W.men, tab === 'men', () => { tab = 'men'; acts?.redraw(); }), chip(W.call(session), tab === 'play', () => { tab = 'play'; acts?.redraw(); })]),
    ...(tab === 'men' ? [el('div', { className: 'fp-sides' }, menTab())] : playTab()),
    ...(session.zoneUntaught ? [el('div', { className: 'lo-count', text: W.zone })] : []),
    ...(session.minds.lacked.size ? [el('div', { className: 'lo-count', text: W.lacked(session.minds.lacked.size) })] : []),
    ...trials.map((t) => el('div', { className: 'fp-tried' }, [el('span', { text: t.what }), el('b', { text: W.tried(t.tried) })])),
    el('div', { className: 'lo-row lo-end' }, [...(trial ? [chip(W.trying100(trial.n), true, () => { trial = null; acts?.redraw(); })] : [chip(W.tryMany, null, () => tryMany(false)), ...(learnsNow() ? [chip(W.practice, null, () => tryMany(true))] : [])]), el('button', { className: 'next lo-snap', text: W.snap, onClick: () => acts?.snap() })]),
  ]);

  return {
    session,
    get playId() { return session.play.id; },
    title: W.title,
    resultMs: 2600,
    watchBeatMs: null,
    seat: () => 'watch',
    speed: () => (frozen ? 0 : set.speed),
    wide: true,
    // Everyone on the field, and the spots his team mates are sent to, clear of the card (at the top upright, on the left sideways).
    still: {
      men: (s) => [...s.disks.map((d) => (s.phase === 'live' ? { pos: d.pos, vel: d.vel } : { pos: d.pos })), ...Object.values(session.jobs).flatMap((j) => (j.kind === 'route' && j.spot ? [{ pos: j.spot }] : []))],
      inset: (w, h) => (w < h ? { top: 300, right: 6, bottom: 90, left: 6 } : { top: 44, right: 20, bottom: 24, left: 290 }),
    },
    defender: (s) => s.disks.find((d) => d.side === 'defense')!.id,
    stick: false, throws: false,
    // The picked man, and where his job is if it is a place (a receiver's spot, a zone, a gap).
    marks(s) { const me = s.disks.find((d) => d.id === spotOf(picked[0]!).id), at = me && session.jobs[me.id]?.spot; return [...(me ? [ringAt(me.pos, 0.9)] : []), ...(at ? [ringAt(at, 0.5)] : [])]; },
    snap() {
      // Lined up again with something changed: a trial under way was of the old setting.
      trial = null;
      if (over) session.begin(); else session.line();
      over = false;
      // A man this part of the play leaves out can't stay picked.
      if (!picked.some((x) => session.spots.some((y) => y.place === x))) picked = [session.spots.some((x) => x.place === 'RB') ? 'RB' : session.spots[0]!.place];
      up = true;
      card.root.hidden = true;
      drawCard();
      return (np = { offense: 0, setup: session.setup, config: session.config, onField, layers: [] });
    },
    inputs(s: PlayState, yours: readonly PlayerInput[]) { const out = [...session.inputs(s), ...yours]; if (np) np.config = session.config; if (up && s.phase === 'live') { up = false; card.root.hidden = false; } drawCard(); return out; },
    whistle(s) {
      over = true;
      const r = session.end(s), told = describePlay(s.result!, r.outcome as Parameters<typeof describePlay>[1], r.yards, { onField, toGo: session.setup.distance ?? 10 });
      return { headline: told.headline, detail: `${told.detail ? `${told.detail} · ` : ''}${r.epa >= 0 ? '+' : ''}${r.epa.toFixed(1)} EPA`, good: r.epa > 0 };
    },
    score() {
      const t = session.tally, what = W.call(session);
      return t.length ? `${what} · ${W.score(t.length, t.reduce((a, x) => a + x.epa, 0) / t.length)}` : what;
    },
    hint: () => '',
    panel(a) { acts = a; return build(); },
    idle() { const t0 = performance.now(); const late = (): boolean => performance.now() - t0 > STUDY_MS; if (!session.minds.study(late)) tryOn(late); },
    leaving(go) { keep(); card.root.remove(); go(); return true; },
  };
}
