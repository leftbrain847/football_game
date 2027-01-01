/**
 * The league almanac: what the League screens show, read from a world's history, lore, staffs and hall. Facts only,
 * from games that were played: every line here is counted, never invented. Pure (no DOM); the screens in
 * src/client/league only lay these out.
 */
import { speedEdits, speedsAfter, weekFrom } from './adapt/speed_words';
import { learnedAfter, learnedFirst, learningEdits } from './learning/words';
import { teamsRan } from './film';
import { memoryOf, type MemoryLine } from '../franchise/career/memory';
import type { StatKey } from '../franchise/career/stats';
import type { FranchiseState, PlayerId, TeamId } from '../franchise/types';
import { teamName } from '../teams';
import type { PlayLore } from './adapt/learn';
import type { Style } from './adapt/staff';
import { leadersIn, type HallEntry, type Leader, type SeasonSummary } from './history';
import { epaPerSnap } from './match';
import type { InjuryTally } from './injury';

/** The parts of a world the almanac reads (a saved league plus its franchise). */
export interface AlmanacSource {
  /** The league's teams; the whole franchise when there is one (a hall of famer's moments are read from its careers). */
  franchise: Pick<FranchiseState, 'league'> & Partial<FranchiseState>;
  history: readonly SeasonSummary[];
  hall: readonly HallEntry[];
  adapt: { staffs: Record<TeamId, { style: Style; book: { program: { id: string; name: string }; origin: string }[] }>; lore: Record<string, PlayLore> } | null;
}

export interface AlmanacConfig {
  /** Leader boards on a season's page, in order: stat, label, unit. */
  leaders: { key: StatKey; label: string; unit: string; /** The honour in words, where "Led the league in" and the label don't read. */ led?: string }[];
  /** The leaders shown on a season's row in the list. */
  headline: StatKey[];
  /** Names on each leader board. */
  leadersShown: number;
  /** A play needs this share of the season's snaps to be the play of the year. */
  playOfYearShare: number;
  /** A play needs this many snaps in a season for its points-per-play to be on its trend. */
  trendSnaps: number;
  /** Plays listed in the lore (the most widely run first). */
  loreShown: number;
  /** A league record is only news once this many seasons came before it. */
  recordAfter: number;
  /** New plays named in a season's notes. */
  bornNamed: number;
  /** Teams named in the season notes' lines on defenses that changed. */
  schemesNamed: number;
  /** Teams named as the hardest hit by injuries. */
  hurtTeams: number;
  /** In-season depth chart changes listed on a season's page (the first, by week). */
  depthShown: number;
  /** Style words: where each leaning splits into low, middle and high (the style's own range, config `style`). */
  style: { runLean: [number, number]; trust: [number, number]; curiosity: [number, number]; copycat: [number, number] };
}

export const DEFAULT_ALMANAC_CONFIG: AlmanacConfig = {
  leaders: [
    { key: 'py', label: 'Passing', unit: 'yds' },
    { key: 'ry', label: 'Rushing', unit: 'yds' },
    { key: 'cy', label: 'Receiving', unit: 'yds' },
    { key: 'pt', label: 'Touchdown passes', unit: 'TD' },
    { key: 'rt', label: 'Rushing touchdowns', unit: 'TD' },
    { key: 'sk', label: 'Sacks', unit: 'sacks' },
    { key: 'ik', label: 'Interceptions', unit: 'INT' },
    { key: 'tk', label: 'Tackles', unit: 'tackles' },
    { key: 'bt', label: 'Broken tackles', unit: 'broken' },
    { key: 'fgm', label: 'Field goals', unit: 'FG' },
    { key: 'fgl', label: 'Longest field goal', unit: 'yds', led: 'Kicked the longest field goal in the league' },
    { key: 'xpm', label: 'Extra points', unit: 'XP' },
    { key: 'pny', label: 'Punting', unit: 'yds' },
    { key: 'jkw', label: 'Broken by a juke', unit: 'broken' },
    { key: 'snw', label: 'Broken by a spin', unit: 'broken' },
    { key: 'saw', label: 'Broken by a stiff-arm', unit: 'broken' },
    { key: 'trw', label: 'Broken by a truck', unit: 'broken' },
    { key: 'hdw', label: 'Broken by a hurdle', unit: 'broken' },
  ],
  headline: ['py', 'ry', 'cy'],
  leadersShown: 5,
  playOfYearShare: 0.01,
  trendSnaps: 20,
  loreShown: 40,
  recordAfter: 2,
  bornNamed: 3,
  schemesNamed: 3,
  hurtTeams: 3,
  depthShown: 12,
  // Splits a third of the way into each range in learn.ts's DEFAULT_ADAPT_CONFIG.style (runLean: about ±0.7 sd).
  style: { runLean: [-0.04, 0.04], trust: [1, 1.5], curiosity: [0.47, 0.73], copycat: [0.43, 0.67] },
};

export interface TeamTag { id: TeamId; abbr: string; name: string }

export function teamTag(src: Pick<AlmanacSource, 'franchise'>, id: TeamId): TeamTag {
  const t = src.franchise.league.teams.find((x) => x.id === id);
  return { id, abbr: t?.abbreviation ?? id, name: t ? teamName(t) : id };
}

/** "12–5" or "11–5–1". */
export const recordText = (r: readonly number[]): string => `${r[0]}–${r[1]}${r[2] ? `–${r[2]}` : ''}`;
const pct = (r: readonly number[]): number => { const n = (r[0] ?? 0) + (r[1] ?? 0) + (r[2] ?? 0); return n ? ((r[0] ?? 0) + (r[2] ?? 0) / 2) / n : 0; };
/** Thousands with a comma: 4,210. */
export const num = (v: number): string => Math.round(v).toLocaleString('en-US');
const ordinal = (n: number): string => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`; };

/** Teams best first by win share, then point difference, points scored, id. */
export function rankRecords(records: SeasonSummary['records'], ids: readonly TeamId[]): TeamId[] {
  return [...ids].filter((id) => records[id]).sort((a, b) => {
    const x = records[a]!, y = records[b]!;
    return pct(y) - pct(x) || (y[3] - y[4]) - (x[3] - x[4]) || y[3] - x[3] || (a < b ? -1 : 1);
  });
}

// --- the seasons list -----------------------------------------------------------------------------------------------

export interface LeaderTag { label: string; unit: string; id: PlayerId; name: string; pos: string; team: TeamTag; value: number }

export interface SeasonRow {
  year: number;
  champion: TeamTag | null;
  /** The final: "beat Harbor 27–20" (with "in overtime"). */
  final: string;
  best: { team: TeamTag; record: string } | null;
  leaders: LeaderTag[];
}

const leaderTag = (src: Pick<AlmanacSource, 'franchise'>, l: Leader, label: string, unit: string): LeaderTag =>
  ({ label, unit, id: l.id, name: l.name, pos: l.pos, team: teamTag(src, l.team), value: l.value });

function finalText(src: Pick<AlmanacSource, 'franchise'>, h: SeasonSummary): string {
  const f = h.playoffs[h.playoffs.length - 1];
  if (!f || !h.champion) return '';
  const champHome = f.h === h.champion, other = teamTag(src, champHome ? f.a : f.h), mine = champHome ? f.s[0] : f.s[1], theirs = champHome ? f.s[1] : f.s[0];
  return `beat ${other.name} ${mine}–${theirs}${f.ot ? ' in overtime' : ''}`;
}

/** Every season, newest first. */
export function seasonRows(src: AlmanacSource, cfg: AlmanacConfig = DEFAULT_ALMANAC_CONFIG): SeasonRow[] {
  return [...src.history].reverse().map((h) => {
    const top = rankRecords(h.records, Object.keys(h.records))[0];
    return {
      year: h.year,
      champion: h.champion ? teamTag(src, h.champion) : null,
      final: finalText(src, h),
      best: top ? { team: teamTag(src, top), record: recordText(h.records[top]!) } : null,
      leaders: cfg.headline.flatMap((k) => {
        const l = leadersIn(h, k)?.[0], spec = cfg.leaders.find((x) => x.key === k);
        return l && spec ? [leaderTag(src, l, spec.label, spec.unit)] : [];
      }),
    };
  });
}

// --- one season -----------------------------------------------------------------------------------------------------

export interface StandingRow { team: TeamTag; record: string; pf: number; pa: number; runShare: number; champion: boolean; playoffs: boolean }
export interface StandingGroup { conference: string; division: string; rows: StandingRow[] }
export interface BracketRound { round: number; label: string; games: { home: TeamTag; away: TeamTag; score: [number, number]; ot: boolean; winner: TeamId }[] }

export interface SeasonPage {
  year: number;
  champion: TeamTag | null;
  final: string;
  standings: StandingGroup[];
  bracket: BracketRound[];
  boards: { label: string; unit: string; rows: LeaderTag[] }[];
  injuries: { league: InjuryTally; hardest: { team: TeamTag; injuries: number; gamesLost: number; seasonEnding: number }[] } | null;
  /** The season's notes, in words. */
  notes: string[];
  /** The staffs' in-season depth chart changes (the first `depthShown`, by week), each in words; `total` of them in all. */
  depth: { total: number; rows: { week: number; team: TeamTag; id: PlayerId; text: string }[] };
  /** Plays the staffs drew up after this season that the lore still has (the notes name the first few): each links to its page. */
  newPlays: PlayTag[];
  averages: SeasonSummary['averages'];
}

/** What a playoff round is called, counted back from the final. */
export function roundLabel(round: number, rounds: number): string {
  const back = rounds - round;
  return back === 0 ? 'Final' : back === 1 ? 'Semifinals' : back === 2 ? 'Quarterfinals' : `Round ${round}`;
}

/** Titles a team had won before (and including) `year`, and whether it also won the season before. */
function titleRun(history: readonly SeasonSummary[], team: TeamId, year: number): { titles: number; streak: number } {
  const upTo = history.filter((h) => h.year <= year);
  let streak = 0;
  for (let i = upTo.length - 1; i >= 0 && upTo[i]!.champion === team; i--) streak++;
  return { titles: upTo.filter((h) => h.champion === team).length, streak };
}

/** The notes for a season: the title, the best record, league records, the staffs' offseason, injuries, moves. */
export function seasonNotes(src: AlmanacSource, year: number, cfg: AlmanacConfig = DEFAULT_ALMANAC_CONFIG): string[] {
  const i = src.history.findIndex((h) => h.year === year), h = src.history[i];
  if (!h) return [];
  const out: string[] = [];
  if (h.champion) {
    const c = teamTag(src, h.champion), run = titleRun(src.history, h.champion, year);
    out.push(run.streak >= 2 ? `${c.name} won it ${run.streak === 2 ? 'back to back' : `${run.streak} years running`}.` : run.titles === 1 ? `${c.name} won their first title.` : `${c.name} won their ${ordinal(run.titles)} title.`);
  }
  const ranked = rankRecords(h.records, Object.keys(h.records)), top = ranked[0];
  if (top && top !== h.champion) {
    const lost = [...h.playoffs].reverse().find((g) => g.h === top || g.a === top);
    const rounds = Math.max(0, ...h.playoffs.map((g) => g.r));
    const t = teamTag(src, top), rec = recordText(h.records[top]!);
    out.push(lost ? `${t.name} had the best record (${rec}) but went out in the ${roundLabel(lost.r, rounds).toLowerCase()}.` : `${t.name} had the best record (${rec}) and missed the playoffs.`);
  }
  if (i >= cfg.recordAfter) for (const k of cfg.headline) {
    const l = leadersIn(h, k)?.[0], spec = cfg.leaders.find((x) => x.key === k);
    if (!l || !spec) continue;
    const before = Math.max(0, ...src.history.slice(0, i).map((x) => leadersIn(x, k)?.[0]?.value ?? 0));
    if (l.value > before) out.push(`${l.name} set a league record: ${num(l.value)} ${spec.label.toLowerCase()} yards.`);
  }
  if (i > 0 && JSON.stringify(src.history[i - 1]!.rules) !== JSON.stringify(h.rules)) out.push('New rules were in force this season.');
  for (const e of speedEdits(h.speeds, speedsAfter(src.history[i - 1]?.speeds))) out.push(`${e.week > 1 ? `${weekFrom(e.week).replace(/^./, (c) => c.toUpperCase())}, the` : 'The'} league’s ${e.side}s ${{ Off: i > 0 || e.week > 1 ? 'stopped adapting' : 'did not adapt', Slow: 'adapted slowly', Normal: 'adapted as usual again', Fast: 'adapted fast' }[e.after]}.`);
  for (const e of learningEdits(h.learning, i ? learnedAfter(src.history[i - 1]!.learning) : learnedFirst(h.learning))) out.push(`${e.week > 1 ? `${weekFrom(e.week).replace(/^./, (c) => c.toUpperCase())}, ` : ''}${e.week > 1 ? e.label.replace(/^./, (c) => c.toLowerCase()) : e.label}: ${e.before} → ${e.after}.`);
  const mv = moveNote(h.tape.moves);
  if (mv) out.push(mv);
  const a = h.adapt;
  if (a) {
    const named = a.born.map((id) => src.adapt?.lore[id]?.program.name).filter((n): n is string => !!n).slice(0, cfg.bornNamed);
    if (a.invented) out.push(`After the season, staffs drew up ${a.invented} new play${a.invented === 1 ? '' : 's'} out of ${a.tried} tried${named.length ? ` (${named.join(', ')})` : ''}.`);
    if (a.copied) out.push(`Teams copied ${a.copied} play${a.copied === 1 ? '' : 's'} they saw work for someone else.`);
    if (a.died.length) out.push(`${a.died.length} play${a.died.length === 1 ? '' : 's'} left the league: no team kept ${a.died.length === 1 ? 'it' : 'them'}.`);
  }
  out.push(...schemeNotes(src, h, cfg.schemesNamed));
  const dn = depthNote(h.depth);
  if (dn) out.push(dn);
  if (h.injuries) {
    const l = h.injuries.league;
    out.push(`${l.n} injuries: ${l.seasonEnding} ended a season, ${num(l.gamesLost)} games missed in all.`);
  }
  const m = h.moves;
  out.push(`In the offseason ${m.retired} players retired, ${m.drafted} rookies were drafted and ${m.trades} trade${m.trades === 1 ? '' : 's'} went through.`);
  return out;
}

/** Who changed defense after a season, and who copied whose: a line each, the first few named. */
export function schemeNotes(src: Pick<AlmanacSource, 'franchise'>, h: Pick<SeasonSummary, 'adapt'>, named: number = DEFAULT_ALMANAC_CONFIG.schemesNamed): string[] {
  const all = h.adapt?.schemeMoves ?? [], tag = (t: TeamId): string => teamTag(src, t).name;
  const more = (n: number): string => (n > named ? `; and ${n - named} more` : '');
  const moved = all.filter((m) => m.from !== m.to), copied = all.filter((m) => m.of);
  return [
    ...(moved.length ? [`Changed defense after the season: ${moved.slice(0, named).map((m) => `${tag(m.t)}, ${schemeName(m.from)} to ${schemeName(m.to)}`).join('; ')}${more(moved.length)}.`] : []),
    ...(copied.length ? [`Borrowed from a top defense: ${copied.slice(0, named).map((m) => `${tag(m.t)} from ${tag(m.of!)}`).join('; ')}${more(copied.length)}.`] : []),
  ];
}

/** A defensive scheme's name: "Cover 3", "Tampa 2", "Man". */
export const schemeName = (k: string): string => k.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

/** A season's in-season depth chart changes in one line (counted), or null when there were none. */
export function depthNote(depth: SeasonSummary['depth']): string | null {
  if (!depth?.length) return null;
  const won = depth.filter((d) => d.k === 'promote').length, moved = depth.filter((d) => d.k === 'move').length, trials = depth.filter((d) => d.trial).length;
  const teams = new Set(depth.map((d) => d.t)).size;
  const parts = [...(won ? [`${won} backup${won === 1 ? '' : 's'} took the starting job`] : []), ...(moved ? [`${moved} player${moved === 1 ? '' : 's'} started at a new position${trials ? ` (${trials} on a trial)` : ''}`] : [])];
  return `In season, ${teams} staff${teams === 1 ? '' : 's'} changed ${depth.length === 1 ? 'a starter' : `starters ${depth.length} times`}: ${parts.join(', ')}.`;
}

/** One in-season change in words: "Jo Smith took over at RB from Al Jones" / "Jo Smith (DE) moved to RB, ahead of Al Jones". */
export function depthText(d: NonNullable<SeasonSummary['depth']>[number]): string {
  if (d.k === 'promote') return `${d.name} took over at ${d.slot}${d.out ? ` from ${d.out}` : ''}`;
  return `${d.name} (${d.from}) moved to ${d.slot}${d.out ? `, ahead of ${d.out}` : ''}${d.trial ? ', a trial' : ''}`;
}

const MOVE_WORDS: Record<string, [string, string]> = { juke: ['juke', 'jukes'], spin: ['spin', 'spins'], stiffArm: ['stiff-arm', 'stiff-arms'], truck: ['truck', 'trucks'], hurdle: ['hurdle', 'hurdles'] };

/** A season's carrier moves from its tape (`Tape.moves`): tackles broken by a move, and the move that broke the most. */
export function moveNote(moves: Readonly<Record<string, readonly [number, number]>> | undefined): string | null {
  if (!moves) return null;
  const by = new Map<string, [number, number]>();
  for (const [k, [a, w]] of Object.entries(moves)) { const m = k.slice(0, k.indexOf('|')), o = by.get(m) ?? [0, 0]; by.set(m, [o[0] + a, o[1] + w]); }
  const won = [...by.values()].reduce((x, v) => x + v[1], 0), tries = [...by.values()].reduce((x, v) => x + v[0], 0);
  if (!won) return null;
  const [top, [ta, tw]] = [...by.entries()].sort((a, b) => b[1][1] - a[1][1] || (a[0] < b[0] ? -1 : 1))[0]!;
  const w = MOVE_WORDS[top] ?? [top, top];
  return `Ball carriers broke ${num(won)} tackles with a move in ${num(tries)} tries; the ${w[0]} broke the most (${num(tw)} of ${num(ta)}).`;
}

/** A season's page. */
export function seasonPage(src: AlmanacSource, year: number, cfg: AlmanacConfig = DEFAULT_ALMANAC_CONFIG): SeasonPage | null {
  const h = src.history.find((x) => x.year === year);
  if (!h) return null;
  const inPlayoffs = new Set(h.playoffs.flatMap((g) => [g.h, g.a]));
  const standings: StandingGroup[] = src.franchise.league.conferences.flatMap((c) => c.divisions.map((d) => ({
    conference: c.name, division: d.name,
    rows: rankRecords(h.records, d.teams).map((id) => {
      const r = h.records[id]!;
      return { team: teamTag(src, id), record: recordText(r), pf: r[3], pa: r[4], runShare: r[5], champion: id === h.champion, playoffs: inPlayoffs.has(id) };
    }),
  })));
  const rounds = Math.max(0, ...h.playoffs.map((g) => g.r));
  const bracket: BracketRound[] = [];
  for (let r = 1; r <= rounds; r++) {
    const games = h.playoffs.filter((g) => g.r === r).map((g) => ({ home: teamTag(src, g.h), away: teamTag(src, g.a), score: g.s, ot: g.ot, winner: g.s[0] >= g.s[1] ? g.h : g.a }));
    if (games.length) bracket.push({ round: r, label: roundLabel(r, rounds), games });
  }
  const boards = cfg.leaders.map((s) => ({ label: s.label, unit: s.unit, rows: (leadersIn(h, s.key) ?? []).slice(0, cfg.leadersShown).map((l) => leaderTag(src, l, s.label, s.unit)) })).filter((b) => b.rows.length);
  const injuries = h.injuries ? {
    league: h.injuries.league,
    hardest: Object.entries(h.injuries.teams).sort((a, b) => b[1][3] - a[1][3] || b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1)).slice(0, cfg.hurtTeams)
      .map(([id, x]) => ({ team: teamTag(src, id), injuries: x[0], gamesLost: x[3], seasonEnding: x[2] })),
  } : null;
  const depth = { total: h.depth?.length ?? 0, rows: (h.depth ?? []).slice(0, cfg.depthShown).map((d) => ({ week: d.wk, team: teamTag(src, d.t), id: d.id, text: depthText(d) })) };
  const newPlays = (h.adapt?.born ?? []).flatMap((id) => { const l = src.adapt?.lore[id]; return l ? [{ id, name: l.program.name }] : []; });
  return { year, champion: h.champion ? teamTag(src, h.champion) : null, final: finalText(src, h), standings, bracket, boards, injuries, depth, notes: seasonNotes(src, year, cfg), newPlays, averages: h.averages };
}

// --- the playbook lore ----------------------------------------------------------------------------------------------

export interface TrendPoint { year: number; teams: number; snaps: number; epa: number | null }

/** A play named somewhere (play of the year, a staff's signature, a season's new plays): its lore id, for its page. */
export interface PlayTag { id: string; name: string }

export interface LoreRow {
  id: string;
  name: string;
  kind: 'run' | 'pass';
  /** Who drew it up (null: the standard book every team started with). */
  by: TeamTag | null;
  born: number;
  died: number | null;
  teams: number;
  peakTeams: number;
  snaps: number;
  /** Points added per play over its whole life (null: too few snaps on film). */
  epa: number | null;
  trend: TrendPoint[];
  /** The user drew it up (the play designer). */
  user: boolean;
  /** The play it grew from (`PlayLore.parent`), by name, if the lore still has it. */
  from: string | null;
  /** That play's id (its page), when the lore still has it. */
  fromId: string | null;
}

/** Teams that ran a play in a season (from the season's film). */
const teamsRunning = (h: SeasonSummary, id: string): number => teamsRan(h, id);

/** A play's seasons on film: teams that ran it, snaps, and points added per play when there were enough snaps. */
export function playTrend(history: readonly SeasonSummary[], id: string, cfg: AlmanacConfig = DEFAULT_ALMANAC_CONFIG): TrendPoint[] {
  return history.map((h) => {
    const l = h.tape.plays[id], snaps = l?.[0] ?? 0;
    return { year: h.year, teams: teamsRunning(h, id), snaps, epa: snaps >= cfg.trendSnaps ? epaPerSnap(l) : null };
  }).filter((p) => p.snaps > 0);
}

/** Every play the league remembers, most widely run first (then most snaps). */
export function loreRows(src: AlmanacSource, cfg: AlmanacConfig = DEFAULT_ALMANAC_CONFIG): LoreRow[] {
  if (!src.adapt) return [];
  return Object.keys(src.adapt.lore).map((id) => loreRow(src, id, cfg)!).sort((a, b) => b.peakTeams - a.peakTeams || b.snaps - a.snaps || (a.id < b.id ? -1 : 1)).slice(0, cfg.loreShown);
}

/**
 * One play's row, whatever its rank (the lore list shows the top `loreShown`; a play's page opens from anywhere a
 * play is named). Null when the lore doesn't have it (a play since forgotten, the standard league with no staffs).
 */
export function loreRow(src: AlmanacSource, id: string, cfg: AlmanacConfig = DEFAULT_ALMANAC_CONFIG): LoreRow | null {
  const l = src.adapt?.lore[id];
  if (!l) return null;
  const trend = playTrend(src.history, id, cfg), snaps = trend.reduce((a, p) => a + p.snaps, 0);
  const pts = src.history.reduce((a, h) => a + (h.tape.plays[id]?.[5] ?? 0), 0);
  const parent = l.parent ? src.adapt!.lore[l.parent] : undefined;
  return {
    id, name: l.program.name, kind: l.program.kind, by: l.by ? teamTag(src, l.by) : null, born: l.born, died: l.died, teams: l.teams, peakTeams: l.peakTeams,
    snaps, epa: snaps >= cfg.trendSnaps ? pts / 100 / snaps : null, trend,
    user: !!l.user, from: parent ? parent.program.name : null, fromId: parent ? l.parent! : null,
  };
}

export interface PlayOfYear { year: number; id: string; name: string; epa: number; snaps: number; teams: number }

/** Each season's best play by points added per play, among plays with a real share of the season's snaps. */
export function playsOfTheYear(src: AlmanacSource, cfg: AlmanacConfig = DEFAULT_ALMANAC_CONFIG): PlayOfYear[] {
  return [...src.history].reverse().flatMap((h) => {
    const total = Object.values(h.tape.plays).reduce((a, l) => a + l[0], 0);
    const best = Object.entries(h.tape.plays).filter(([, l]) => l[0] >= cfg.playOfYearShare * total && l[0] >= cfg.trendSnaps)
      .sort((a, b) => epaPerSnap(b[1]) - epaPerSnap(a[1]) || (a[0] < b[0] ? -1 : 1))[0];
    if (!best) return [];
    const [id, l] = best;
    return [{ year: h.year, id, name: src.adapt?.lore[id]?.program.name ?? 'A play since forgotten', epa: epaPerSnap(l), snaps: l[0], teams: teamsRunning(h, id) }];
  });
}

export interface CopycatSummary {
  /** New plays that more than one team ran. */
  spread: number;
  /** Seasons from a play's first snap to its widest reach, on average (null: none has spread yet). */
  meanYears: number | null;
  fastest: { id: string; name: string; years: number; teams: number; by: TeamTag | null } | null;
}

/** How fast copycats spread an invented play: from its first season on film to the season most teams ran it. */
export function copycats(src: AlmanacSource): CopycatSummary {
  if (!src.adapt) return { spread: 0, meanYears: null, fastest: null };
  const runs = Object.entries(src.adapt.lore).filter(([, l]) => l.by !== null).flatMap(([id, l]) => {
    const t = playTrend(src.history, id);
    if (!t.length) return [];
    const peak = Math.max(...t.map((p) => p.teams));
    if (peak < 2) return [];
    const at = t.find((p) => p.teams === peak)!;
    return [{ id, name: l.program.name, years: at.year - t[0]!.year, teams: peak, by: l.by ? teamTag(src, l.by) : null }];
  });
  if (!runs.length) return { spread: 0, meanYears: null, fastest: null };
  const fastest = [...runs].sort((a, b) => b.teams / (a.years + 1) - a.teams / (b.years + 1) || b.teams - a.teams)[0]!;
  return { spread: runs.length, meanYears: runs.reduce((a, r) => a + r.years, 0) / runs.length, fastest };
}

// --- styles ---------------------------------------------------------------------------------------------------------

export interface StyleRow {
  team: TeamTag;
  /** Run share of calls last season (%), or null before the first season. */
  runShare: number | null;
  words: string[];
  book: number;
  invented: number;
  copied: number;
  /** The play it ran most last season. */
  signature: string | null;
  /** Its id (its page opens when the lore has it). */
  signatureId: string | null;
}

const tier = (v: number, [lo, hi]: [number, number]): 0 | 1 | 2 => (v < lo ? 0 : v > hi ? 2 : 1);
export const STYLE_WORDS = {
  runLean: ['Pass first', 'Balanced', 'Run first'],
  trust: ['Spreads the calls around', 'Leans on what works', 'Rides its best plays'],
  curiosity: ['Set in its ways', 'Tries a few ideas', 'Always tinkering'],
  copycat: ['Goes its own way', 'Borrows now and then', 'Copies what wins'],
} as const;

/** How each staff calls the game, in words, with its book and its signature play. */
export function styleRows(src: AlmanacSource, cfg: AlmanacConfig = DEFAULT_ALMANAC_CONFIG): StyleRow[] {
  if (!src.adapt) return [];
  const last = src.history[src.history.length - 1];
  return Object.entries(src.adapt.staffs).map(([id, st]) => {
    const s = st.style, mine = last?.tape.teams?.[id] ?? {};
    const sig = Object.entries(mine).sort((a, b) => b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
    return {
      team: teamTag(src, id), runShare: last?.records[id]?.[5] ?? null,
      words: [STYLE_WORDS.runLean[tier(s.runLean, cfg.style.runLean)], STYLE_WORDS.trust[tier(s.trust, cfg.style.trust)], STYLE_WORDS.curiosity[tier(s.curiosity, cfg.style.curiosity)], STYLE_WORDS.copycat[tier(s.copycat, cfg.style.copycat)]],
      book: st.book.length, invented: st.book.filter((e) => e.origin === 'invented').length, copied: st.book.filter((e) => e.origin === 'copied').length,
      signature: sig ? (src.adapt!.lore[sig]?.program.name ?? st.book.find((e) => e.program.id === sig)?.program.name ?? null) : null,
      signatureId: sig ?? null,
    };
  }).sort((a, b) => (a.team.name < b.team.name ? -1 : 1));
}

export interface DiversityPoint { year: number; distinct: number; overlap: number; invented: number; meanBook: number }

/** The league's variety each season: distinct plays in use and how alike two teams' books are (0–1). */
export const diversity = (src: Pick<AlmanacSource, 'history'>): DiversityPoint[] =>
  src.history.flatMap((h) => (h.adapt ? [{ year: h.year, distinct: h.adapt.books.distinct, overlap: h.adapt.books.overlap, invented: h.adapt.books.invented, meanBook: h.adapt.books.meanBook }] : []));

// --- the hall of fame -----------------------------------------------------------------------------------------------

/** His career moments in words, newest first; none without a whole franchise to read them from. */
function hallMoments(f: AlmanacSource['franchise'], id: PlayerId): MemoryLine[] {
  return f.players && f.extra && typeof f.seed === 'number' ? memoryOf(f as FranchiseState, id).reverse() : [];
}

/** A hall of famer's row: his entry, years, teams, honours, and his career moments in words, newest first (kept in the save when he retired). */
export interface HallRow { entry: HallEntry; years: string; teams: TeamTag[]; honours: string[]; moments: MemoryLine[] }

/** Seasons a player led the league in each stat: "Led the league in rushing 3 times (2031, 2032, 2035)". */
export function honoursOf(history: readonly SeasonSummary[], id: PlayerId, cfg: AlmanacConfig = DEFAULT_ALMANAC_CONFIG): string[] {
  return cfg.leaders.flatMap((s) => {
    const years = history.filter((h) => leadersIn(h, s.key)?.[0]?.id === id).map((h) => h.year);
    if (!years.length) return [];
    return [`${s.led ?? `Led the league in ${s.label.toLowerCase()}`} ${years.length === 1 ? `in ${years[0]}` : `${years.length} times (${years.join(', ')})`}`];
  });
}

/** The hall, latest retirements first (then most games). */
export function hallRows(src: AlmanacSource, cfg: AlmanacConfig = DEFAULT_ALMANAC_CONFIG): HallRow[] {
  return [...src.hall].sort((a, b) => b.last - a.last || b.gp - a.gp || (a.id < b.id ? -1 : 1)).map((e) => ({
    entry: e, years: e.first === e.last ? String(e.first) : `${e.first}–${e.last}`, teams: e.teams.map((t) => teamTag(src, t)), honours: honoursOf(src.history, e.id, cfg),
    moments: hallMoments(src.franchise, e.id),
  }));
}

/** The men you followed who have retired, latest first: hall of famers and the rest (`LeagueWorld.kept`), as the hall tells them. */
export function retiredFollows(src: AlmanacSource & { kept?: readonly HallEntry[] | undefined }, follow: readonly PlayerId[]): HallRow[] {
  const mine = new Set(follow);
  return hallRows({ ...src, hall: [...src.hall, ...(src.kept ?? [])].filter((e) => mine.has(e.id)) });
}
