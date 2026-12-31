/**
 * The quarter report (J, 2026-12-06: "words on move performance flash too briefly to be seen. Maybe end of each
 * quarter gives you a feedback report"): in a clocked game on the game screen, when a quarter ends a card sums up
 * YOUR play that quarter. Every number is counted from the engine's events of the snaps you played (your offense and
 * the snaps you defended), every tip from the coaching notes those snaps got (src/game/coach.ts `coachNote`) and those
 * counts: nothing is estimated or invented.
 *
 * Pure: no DOM, no clock. The screen folds each snap you play into a `QuarterTally` (`addSnap`), asks `endedQuarter`
 * whether a quarter ended since the last card, and shows `quarterReport` for it.
 */
import { ruledEvents, type GameClock, type HouseRuling, type MoveKind, type PlayState, type SeriesOutcome, type SimEvent } from '../../engine/src';
import type { CoachKey, CoachNote } from './coach';
import type { AdAnswered, AdDid } from './next/ad_plan';

/** The moves aimed at a man (the box score's: juke, spin, stiff-arm, truck, hurdle). */
export const REPORT_MOVES = ['juke', 'spin', 'stiffArm', 'truck', 'hurdle'] as const;
export type ReportMove = (typeof REPORT_MOVES)[number];

/** One side's counts over a quarter (your offense, or their offense against your defense). */
export interface SideCounts {
  snaps: number;
  carries: number;
  rushYds: number;
  attempts: number;
  completions: number;
  passYds: number;
  sacks: number;
  sackYds: number;
  /** Runs of `explosive.runYds` or more, catches of `explosive.passYds` or more. */
  explosive: number;
  /** Interceptions and lost fumbles. */
  turnovers: number;
  touchdowns: number;
  /** Each defender the carrier broke free of, once a carry (as the box score counts them). */
  brokenTackles: number;
}

/** A quarter of your snaps: both sides' counts, your carriers' moves, and the coaching notes your snaps got. */
export interface QuarterLine {
  offense: SideCounts;
  defense: SideCounts;
  /** Your carriers' aimed moves: [tried, won] by kind. */
  moves: Partial<Record<ReportMove, [number, number]>>;
  /** The coaching notes of your offensive snaps, by key (move notes also by move: `late:truck`). */
  notes: Record<string, number>;
  /** What the other sideline changed because of you (Smarter defense and offense; absent: nothing was read). */
  they?: TheyChanged;
}

/** What the other team changed over a quarter's snaps you played. */
export interface TheyChanged {
  /** Your snaps its defense had your calls to read on, and those it swapped its call on because of them. */
  read: number;
  swapped: number;
  /** What else it did about you, by how many snaps. */
  did: Partial<Record<AdDid, number>>;
  /** Plays of theirs changed at the line once they saw your loaded box. */
  checked: number;
}

/** Quarter number → its line (overtime periods go on past `clock.quarters`). */
export type QuarterTally = Readonly<Record<number, QuarterLine>>;

/** One snap you played, as the screen hands it over at the whistle. */
export interface QuarterSnap {
  /** The quarter the snap was played in (the clock's `quarter` at the snap). */
  quarter: number;
  /** Your side of the ball on it. */
  side: 'offense' | 'defense';
  /** The play at the whistle (its call tells a designed run). */
  play: Pick<PlayState, 'call'>;
  /** Every event of the play, in order. */
  events: readonly SimEvent[];
  /** The series' reading of it (src/game/session.ts `finishPlay`'s record). */
  outcome: SeriesOutcome;
  yards: number;
  /** The coaching note your snap got (offense; null: nothing to say). */
  note?: CoachNote | null;
  /** What your calls this game changed in their defense on it (your offense; `AdMemory.answered`; null: it read nothing). */
  answered?: AdAnswered | null;
  /** They saw your loaded box and changed the play (your defense). */
  checked?: boolean;
  /** A house rule that took the play back: only the events up to the throw count (as the box score). */
  ruling?: HouseRuling | null;
}

export interface QuarterReportConfig {
  /** A run this long or longer, or a catch this long or longer, is an explosive play (yards). */
  explosive: { runYds: number; passYds: number };
  /** Show no card for a quarter with fewer of your snaps than this (both sides). */
  minSnaps: number;
  /** At most this many tips. */
  maxTips: number;
  /**
   * A move gets a tip when tried at least `minTries` times and won under `lowWinShare` of them; a move is praised
   * (only when nothing needs fixing) when won at least `praiseWins` times at `highWinShare` or better.
   */
  moveTip: { minTries: number; lowWinShare: number; praiseWins: number; highWinShare: number };
  /** A throwing habit gets a tip when its notes came up at least this many times. */
  minThrowNotes: number;
  /** Sacked at least this many times: a tip. */
  minSacks: number;
  words: QuarterReportWords;
}

export interface QuarterReportWords {
  /** "End of {period}". */
  title: string;
  /** The period's name: `quarter` with {n}, `overtime` with {n} past the first ("OT", "OT2"). */
  quarter: string;
  overtime: string;
  overtimeN: string;
  offense: string;
  defense: string;
  movesHead: string;
  tipsHead: string;
  /** The block on what the other team changed: its rows' names (`doing`: what its defense did about you) and values. */
  theyHead: string;
  they: { swapped: string; ofCalls: string; ofSnaps: string; checked: string; once: string; times: string; doing: Record<AdDid, string> };
  /** The moves' names as they read in a row and in a tip (plural). */
  moveNames: Record<ReportMove, string>;
  /** The flick for each move, as the flick pad draws it. */
  arrows: Record<ReportMove, string>;
  rows: {
    runs: string;
    passing: string;
    brokenTackles: string;
    sacked: string;
    explosive: string;
    turnovers: string;
    theirRuns: string;
    theirPassing: string;
    sacks: string;
    takeaways: string;
    explosiveAllowed: string;
    touchdownsAllowed: string;
    /** A move's row value: "{won} of {tried} won". */
    move: string;
  };
  values: {
    /** "{n} for {yds} yd · {avg} a carry". */
    runs: string;
    /** "{cmp} of {att} · {yds} yd · {avg} a throw". */
    passing: string;
    none: string;
  };
  /** A move's tip: "Your {moves} won {won} of {tried}: {advice}". */
  moveTip: string;
  /** The advice by the note that came up most on that move ({arrow}: its flick). */
  moveAdvice: { late: string; early: string; nobody: string; cooldown: string; plain: string };
  /** A move that paid: "Your {moves} won {won} of {tried}: keep flicking {arrow} on the cue". */
  movePraise: string;
  /** Throwing habits from the notes ({n}: how many throws). */
  throws: { late: string; coverage: string; behind: string; ahead: string };
  /** "Sacked {n} times: …". */
  sacked: string;
  /** Nothing to fix and nothing to praise. */
  clean: string;
}

export const DEFAULT_QUARTER_REPORT: QuarterReportConfig = {
  explosive: { runYds: 10, passYds: 20 },
  minSnaps: 1,
  maxTips: 3,
  moveTip: { minTries: 2, lowWinShare: 0.5, praiseWins: 2, highWinShare: 0.6 },
  minThrowNotes: 2,
  minSacks: 2,
  words: {
    title: 'End of {period}',
    quarter: 'Q{n}',
    overtime: 'OT',
    overtimeN: 'OT{n}',
    offense: 'Your offense',
    defense: 'Your defense',
    movesHead: 'Your moves',
    tipsHead: 'Coach says',
    theyHead: 'What they changed because of you',
    they: {
      swapped: 'Defensive calls',
      ofCalls: '{n} of {of}',
      ofSnaps: '{n} of {of} snaps',
      checked: 'Switched plays on your loaded box',
      once: 'once',
      times: '{n} times',
      doing: {
        run: 'Sat on the run', short: 'Jumped your short throws', medium: 'Walled off the middle', deep: 'Played deep', fake: 'Stopped biting on fakes',
        strong: 'Leaned to your strong side', weak: 'Leaned to your weak side', man: 'A man on your favorite target', drawn: 'Help moved to your throws',
      },
    },
    moveNames: { juke: 'jukes', spin: 'spins', stiffArm: 'stiff-arms', truck: 'trucks', hurdle: 'hurdles' },
    arrows: { juke: '← or →', spin: '↙ or ↘', stiffArm: '↖ or ↗', truck: '↑', hurdle: '↑ and back' },
    rows: {
      runs: 'Runs',
      passing: 'Passing',
      brokenTackles: 'Broken tackles',
      sacked: 'Sacked',
      explosive: 'Big plays',
      turnovers: 'Turnovers',
      theirRuns: 'Their runs',
      theirPassing: 'Their passing',
      sacks: 'Sacks',
      takeaways: 'Takeaways',
      explosiveAllowed: 'Big plays allowed',
      touchdownsAllowed: 'Touchdowns allowed',
      move: '{won} of {tried} won',
    },
    values: {
      runs: '{n} for {yds} yd · {avg} a carry',
      passing: '{cmp} of {att} · {yds} yd · {avg} a throw',
      none: 'None',
    },
    moveTip: 'Your {moves} won {won} of {tried}: {advice}',
    moveAdvice: {
      late: 'flick {arrow} when the cue lights, not after contact',
      early: 'wait for the cue to light, then flick {arrow}',
      nobody: 'save them for a man closing in, then flick {arrow} on the cue',
      cooldown: 'one move, then wait for the cue before the next',
      plain: 'flick {arrow} when the cue lights',
    },
    movePraise: 'Your {moves} won {won} of {tried}: keep flicking {arrow} on the cue',
    throws: {
      late: '{n} throws came late: let it go as his dot lights',
      coverage: '{n} throws went into coverage: throw to the open dot',
      behind: '{n} throws landed behind your man: lead him',
      ahead: '{n} throws sailed past your man: a shorter pull',
    },
    sacked: 'Sacked {n} times: throw sooner, or move the QB in the pocket',
    clean: 'Nothing to fix this quarter: keep it going',
  },
};

const emptySide = (): SideCounts => ({ snaps: 0, carries: 0, rushYds: 0, attempts: 0, completions: 0, passYds: 0, sacks: 0, sackYds: 0, explosive: 0, turnovers: 0, touchdowns: 0, brokenTackles: 0 });
const emptyLine = (): QuarterLine => ({ offense: emptySide(), defense: emptySide(), moves: {}, notes: {} });
const isReportMove = (m: MoveKind): m is ReportMove => (REPORT_MOVES as readonly string[]).includes(m);

/** One snap's counts for its offense, read from its events the way the box score reads them (src/franchise/career/stats.ts). */
export function snapCounts(snap: Pick<QuarterSnap, 'play' | 'events' | 'outcome' | 'yards' | 'ruling'>, c: QuarterReportConfig = DEFAULT_QUARTER_REPORT): { side: SideCounts; moves: Partial<Record<ReportMove, [number, number]>> } {
  const s = emptySide();
  const moves: Partial<Record<ReportMove, [number, number]>> = {};
  const events = ruledEvents(snap.events, snap.ruling ?? null);
  const gain = Math.round(snap.yards);
  let carrier: string | null = null, start: 'run' | 'catch' | null = null, sacked = false;
  const beaten = new Set<string>();
  s.snaps = 1;
  for (const e of events) {
    switch (e.type) {
      case 'throw': case 'spike': s.attempts += 1; break;
      case 'catch': s.completions += 1; carrier = e.receiverId; start = 'catch'; break;
      case 'handoff': case 'directSnap': carrier = e.toId; start = 'run'; break;
      case 'scramble': carrier = e.qbId; start = 'run'; break;
      case 'lateral': carrier = e.toId; break;
      case 'sack': s.sacks += 1; s.sackYds += Math.max(0, -Math.round(e.yards)); sacked = true; break;
      case 'brokenTackle':
        if (carrier && !beaten.has(`${carrier}|${e.defenderId}`)) { beaten.add(`${carrier}|${e.defenderId}`); s.brokenTackles += 1; }
        break;
      case 'move':
        if (e.defenderId && isReportMove(e.move)) {
          const m = moves[e.move] ?? [0, 0];
          moves[e.move] = [m[0] + 1, m[1] + (e.outcome === 'beat' ? 1 : 0)];
        }
        break;
      default: break;
    }
  }
  // A designed run with no handoff: the QB kept it (unless he was sacked).
  if (!start && snap.play.call.type === 'run' && !sacked) start = 'run';
  const turnover = snap.outcome === 'interception' || snap.outcome === 'fumbleLost';
  if (turnover) s.turnovers = 1;
  if (snap.outcome === 'touchdown') s.touchdowns = 1;
  if (start === 'run') {
    s.carries = 1;
    if (!turnover) s.rushYds = gain;
    if (!turnover && gain >= c.explosive.runYds) s.explosive = 1;
  } else if (start === 'catch' && !turnover) {
    s.passYds = gain;
    if (gain >= c.explosive.passYds) s.explosive = 1;
  }
  return { side: s, moves };
}

const addSide = (a: SideCounts, b: SideCounts): SideCounts => {
  const out = { ...a };
  for (const k of Object.keys(b) as (keyof SideCounts)[]) out[k] += b[k];
  return out;
};

/** The note's counting key: a move note by its move too (`late:truck`), a throw note by its key alone. */
export const noteKey = (n: Pick<CoachNote, 'key' | 'move'>): string | null => (n.key ? (n.move ? `${n.key}:${n.move}` : n.key) : null);

/** Fold one snap you played into the tally (a new object; the tally given is untouched). */
export function addSnap(tally: QuarterTally, snap: QuarterSnap, c: QuarterReportConfig = DEFAULT_QUARTER_REPORT): QuarterTally {
  const line = tally[snap.quarter] ?? emptyLine();
  const { side, moves } = snapCounts(snap, c);
  const next: QuarterLine = { ...line, moves: { ...line.moves }, notes: { ...line.notes } };
  const a = snap.side === 'offense' ? snap.answered : null, checked = snap.side === 'defense' && !!snap.checked;
  if (a || checked) {
    const was = line.they ?? { read: 0, swapped: 0, did: {}, checked: 0 };
    next.they = {
      read: was.read + (a ? 1 : 0), swapped: was.swapped + (a?.swapped ? 1 : 0), checked: was.checked + (checked ? 1 : 0),
      did: a?.did ? { ...was.did, [a.did]: (was.did[a.did] ?? 0) + 1 } : was.did,
    };
  }
  if (snap.side === 'defense') {
    next.defense = addSide(line.defense, side);
  } else {
    next.offense = addSide(line.offense, side);
    for (const m of REPORT_MOVES) {
      const add = moves[m];
      if (!add) continue;
      const was = next.moves[m] ?? [0, 0];
      next.moves[m] = [was[0] + add[0], was[1] + add[1]];
    }
    const k = snap.note ? noteKey(snap.note) : null;
    if (k) next.notes[k] = (next.notes[k] ?? 0) + 1;
  }
  return { ...tally, [snap.quarter]: next };
}

/**
 * The quarter that ended since the last card (`shown`: the last quarter already reported or passed over), or null.
 * Between quarters the clock already reads the next one; at the final whistle it still reads the last.
 */
export function endedQuarter(clock: Pick<GameClock, 'quarter' | 'phase'> | null | undefined, shown: number): number | null {
  if (!clock) return null;
  const ended = clock.phase === 'final' ? clock.quarter : clock.quarter - 1;
  return ended > shown ? ended : null;
}

/** The period's name: Q1…Q4, then OT, OT2 … (`quarters`: regulation's count). */
export function periodName(quarter: number, quarters: number, w: QuarterReportWords = DEFAULT_QUARTER_REPORT.words): string {
  const ot = quarter - quarters;
  return ot <= 0 ? w.quarter.replace('{n}', String(quarter)) : ot === 1 ? w.overtime : w.overtimeN.replace('{n}', String(ot));
}

export interface ReportRow { label: string; value: string; tone: 'good' | 'bad' | 'plain' }

export interface QuarterReport {
  quarter: number;
  title: string;
  offense: ReportRow[];
  defense: ReportRow[];
  moves: ReportRow[];
  /** What the other team changed because of you (none: it changed nothing). */
  they: ReportRow[];
  tips: string[];
}

const fill = (t: string, v: Record<string, string | number>): string => t.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));
const avg = (yds: number, n: number): string => (n > 0 ? (yds / n).toFixed(1) : '0.0');

/** A tip and how much it matters (the larger first; ties keep the order they were found in). */
interface Tip { text: string; weight: number }

/** The tips for a quarter: what its notes and counts say to fix, most first, at most `maxTips`; else one move that paid; else `clean`. */
export function quarterTips(line: QuarterLine, c: QuarterReportConfig = DEFAULT_QUARTER_REPORT): string[] {
  const W = c.words, T = c.moveTip;
  const tips: Tip[] = [];
  for (const m of REPORT_MOVES) {
    const [tried, won] = line.moves[m] ?? [0, 0];
    if (tried < T.minTries || won / tried >= T.lowWinShare) continue;
    // The note that came up most on this move says what to change.
    const why = (['late', 'early', 'nobody', 'cooldown'] as const).reduce<{ k: keyof QuarterReportWords['moveAdvice']; n: number }>((best, k) => {
      const n = line.notes[`${k}:${m}`] ?? 0;
      return n > best.n ? { k, n } : best;
    }, { k: 'plain', n: 0 });
    const advice = fill(W.moveAdvice[why.k], { arrow: W.arrows[m] });
    tips.push({ text: fill(W.moveTip, { moves: W.moveNames[m], won, tried, advice }), weight: tried - won });
  }
  const notes = (...keys: CoachKey[]): number => keys.reduce((n, k) => n + (line.notes[k] ?? 0), 0);
  const habits: [keyof QuarterReportWords['throws'], number][] = [
    ['late', notes('lateThrow', 'caughtLate')],
    ['coverage', notes('coverage', 'picked')],
    ['behind', notes('behind', 'caughtBehind')],
    ['ahead', notes('ahead')],
  ];
  for (const [k, n] of habits) if (n >= c.minThrowNotes) tips.push({ text: fill(W.throws[k], { n }), weight: n });
  if (line.offense.sacks >= c.minSacks) tips.push({ text: fill(W.sacked, { n: line.offense.sacks }), weight: line.offense.sacks });
  if (tips.length) return tips.map((t, i) => ({ ...t, i })).sort((a, b) => b.weight - a.weight || a.i - b.i).slice(0, c.maxTips).map((t) => t.text);
  // Nothing to fix: the move that paid best, if one did.
  let best: { m: ReportMove; tried: number; won: number } | null = null;
  for (const m of REPORT_MOVES) {
    const [tried, won] = line.moves[m] ?? [0, 0];
    if (won < T.praiseWins || won / tried < T.highWinShare) continue;
    if (!best || won > best.won) best = { m, tried, won };
  }
  if (best) return [fill(W.movePraise, { moves: W.moveNames[best.m], won: best.won, tried: best.tried, arrow: W.arrows[best.m] })];
  return line.offense.snaps > 0 ? [W.clean] : [];
}

/** What the other team changed because of you: calls swapped, what it did most, plays changed at the line. Only what happened. */
export function theyRows(t: TheyChanged | undefined, w: QuarterReportWords = DEFAULT_QUARTER_REPORT.words): ReportRow[] {
  if (!t) return [];
  const T = w.they, most = (Object.entries(t.did) as [AdDid, number][]).reduce<[AdDid, number] | null>((best, x) => (!best || x[1] > best[1] ? x : best), null);
  return [
    ...(t.swapped ? [{ label: T.swapped, value: fill(T.ofCalls, { n: t.swapped, of: t.read }), tone: 'plain' as const }] : []),
    ...(most ? [{ label: T.doing[most[0]], value: fill(T.ofSnaps, { n: most[1], of: t.read }), tone: 'plain' as const }] : []),
    ...(t.checked ? [{ label: T.checked, value: t.checked === 1 ? T.once : fill(T.times, { n: t.checked }), tone: 'plain' as const }] : []),
  ];
}

/**
 * The card for a quarter: null when you played fewer than `minSnaps` snaps in it (all simmed, say). Rows read as
 * counted: runs and passing with their averages, broken tackles, sacks, big plays, turnovers; your defense's the
 * same from the other side; each move you tried with how many won.
 */
export function quarterReport(tally: QuarterTally, quarter: number, quarters: number, c: QuarterReportConfig = DEFAULT_QUARTER_REPORT): QuarterReport | null {
  const line = tally[quarter];
  if (!line || line.offense.snaps + line.defense.snaps < c.minSnaps) return null;
  const W = c.words, R = W.rows, V = W.values;
  const o = line.offense, d = line.defense;
  const row = (label: string, value: string | number, tone: ReportRow['tone'] = 'plain'): ReportRow => ({ label, value: String(value), tone });
  const offense: ReportRow[] = o.snaps === 0 ? [] : [
    row(R.runs, o.carries ? fill(V.runs, { n: o.carries, yds: o.rushYds, avg: avg(o.rushYds, o.carries) }) : V.none),
    row(R.passing, o.attempts ? fill(V.passing, { cmp: o.completions, att: o.attempts, yds: o.passYds, avg: avg(o.passYds, o.attempts) }) : V.none),
    row(R.brokenTackles, o.brokenTackles, o.brokenTackles > 0 ? 'good' : 'plain'),
    row(R.sacked, o.sacks, o.sacks > 0 ? 'bad' : 'plain'),
    row(R.explosive, o.explosive, o.explosive > 0 ? 'good' : 'plain'),
    row(R.turnovers, o.turnovers, o.turnovers > 0 ? 'bad' : 'plain'),
  ];
  const defense: ReportRow[] = d.snaps === 0 ? [] : [
    row(R.theirRuns, d.carries ? fill(V.runs, { n: d.carries, yds: d.rushYds, avg: avg(d.rushYds, d.carries) }) : V.none),
    row(R.theirPassing, d.attempts ? fill(V.passing, { cmp: d.completions, att: d.attempts, yds: d.passYds, avg: avg(d.passYds, d.attempts) }) : V.none),
    row(R.sacks, d.sacks, d.sacks > 0 ? 'good' : 'plain'),
    row(R.takeaways, d.turnovers, d.turnovers > 0 ? 'good' : 'plain'),
    row(R.explosiveAllowed, d.explosive, d.explosive > 0 ? 'bad' : 'plain'),
    row(R.touchdownsAllowed, d.touchdowns, d.touchdowns > 0 ? 'bad' : 'plain'),
  ];
  const moves: ReportRow[] = [];
  for (const m of REPORT_MOVES) {
    const [tried, won] = line.moves[m] ?? [0, 0];
    if (!tried) continue;
    const name = W.moveNames[m];
    moves.push(row(name.charAt(0).toUpperCase() + name.slice(1), fill(R.move, { won, tried }), won * 2 >= tried ? 'good' : 'bad'));
  }
  return { quarter, title: fill(W.title, { period: periodName(quarter, quarters, W) }), offense, defense, moves, they: theyRows(line.they, W), tips: quarterTips(line, c) };
}

/** The report as plain lines (the share of it a test or a log reads; the screen draws the same rows). */
export function reportText(r: QuarterReport, w: QuarterReportWords = DEFAULT_QUARTER_REPORT.words): string {
  const block = (head: string, rows: ReportRow[]): string[] => (rows.length ? [head, ...rows.map((x) => `  ${x.label}: ${x.value}`)] : []);
  return [r.title, ...block(w.offense, r.offense), ...block(w.movesHead, r.moves), ...block(w.defense, r.defense), ...block(w.theyHead, r.they), ...(r.tips.length ? [w.tipsHead, ...r.tips.map((t) => `  ${t}`)] : [])].join('\n');
}
