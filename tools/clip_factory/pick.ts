/**
 * The clip factory's eye: which of a season's snaps are worth a clip, and what the clip says. Everything comes from
 * what the game already keeps: the play grade and its facts (src/league/warehouse/grade.ts), the store's wildness and
 * importance scores (keep.ts) and the row itself. The words are counted, never invented. Pure; make.mjs runs it in node.
 */
import { generateFranchise, type FranchiseState } from '../../src/franchise';
import { COL, DEFAULT_LEAGUE_SIM_CONFIG, MCOL, newWorld, outcomeOf, packWarehouse, pendingJobs, startYear, stepYear, yearLog, type LeagueWorld, type PackedWarehouse, type Warehouse } from '../../src/league';
import { MOVE_OUTCOMES, PLAY_KINDS, SLOTS } from '../../src/league/playlog';
import { replayPlay } from '../../src/league/replay';
import { pickPlays } from '../../src/league/store/digest';
import { buildSeasonIndex, emptyDictionary, emptySeen, gradeSeason, importanceOf, insanityOf, rollupOf, seasonFlags, seasonTables, stagesOf, type PlayGrade } from '../../src/league/warehouse';
import type { TeamSpec } from '../../src/teams';

export interface PickConfig {
  /** The clip's score: the grade (0–100) plus this much for each point of wildness and of importance. */
  perWild: number;
  perImportance: number;
  /** Only this many of the best-scored snaps are replayed to see how long they run and how they end. */
  shortlist: number;
  /** And this many of the best takeaways: late touchdowns outscore them all, and a batch wants both sides of the ball. */
  takeaways: number;
  /** Seconds from the snap to the end of the play a clip can hold (shorter: nothing to see; longer: over 15 s once cut). */
  minPlayS: number;
  maxPlayS: number;
  /** A play that is over the moment the ball is caught reads worse than one with a run after it (you see hands, not what they did): its score times this, when the catch is within `caughtLastS` of the end. */
  caughtLast: number;
  caughtLastS: number;
  /** Clips of one kind (KINDS), and with one man as the star, in a batch. */
  perKind: number;
  perStar: number;
}

export const DEFAULT_PICK: PickConfig = { perWild: 5, perImportance: 3, shortlist: 60, takeaways: 15, minPlayS: 2.5, maxPlayS: 9.5, caughtLast: 0.7, caughtLastS: 0.4, perKind: 1, perStar: 1 };

/** What kind of play it was, the first that fits: a batch shows different things. */
export const KINDS = ['pickSix', 'fumbleScore', 'takeaway', 'longPass', 'longRun', 'elusive', 'catchTd', 'runTd', 'big'] as const;
export type ClipKind = (typeof KINDS)[number];

export interface ClipPerson { name: string; position: string; jersey: number }

/** One clip, ready to film: the snap alone (it replays bit for bit), who is in it, and the words. */
export interface ClipSpec {
  id: string;
  kind: ClipKind;
  score: number;
  /** Why it was picked, in the game's own words. */
  why: string[];
  season: number;
  week: number;
  stage: 'regular' | 'playoff' | 'title';
  /** The situation, up before the snap ("4th and 9, down 4, 0:41 left"). */
  hook: string;
  /** What happened, up when it has happened. */
  payoff: string;
  /** The star: his name and number (the scorer, or the man who took the ball away). */
  star: string;
  starSlot: string | null;
  quarter: number;
  clock: string;
  down: string;
  /** [home, away] before and after the snap. */
  before: [number, number];
  after: [number, number];
  /** Snap to the end of the play, seconds. */
  playS: number;
  home: TeamSpec;
  away: TeamSpec;
  /** Whose ball: 0 home, 1 away. */
  offense: 0 | 1;
  people: Record<string, ClipPerson>;
  play: PackedWarehouse;
}

const DOWN = ['', '1st', '2nd', '3rd', '4th'];
const BEAT = MOVE_OUTCOMES.indexOf('beat');
const ORD = ['', '1st', '2nd', '3rd', '4th'];
export const clockWords = (tenths: number): string => { const s = Math.floor(tenths / 10); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Down and distance as a broadcast says it. */
export function downWords(down: number, distance: number, toGoal: number): string {
  const d = Math.max(1, Math.round(distance));
  return `${DOWN[down] ?? down} & ${d >= Math.round(toGoal) ? 'goal' : d}`;
}

export interface HookFacts { down: number; distance: number; toGoal: number; lead: number; quarter: number; clockTenths: number; stage: ClipSpec['stage'] }

/** The situation in one short line: the stage when it matters, the score, the down, the clock when it is late. */
export function hookOf(f: HookFacts): string {
  const late = f.quarter >= 4 && f.clockTenths <= 3000, close = Math.abs(f.lead) <= 8;
  const score = f.lead === 0 ? 'Tied' : `${f.lead > 0 ? 'Up' : 'Down'} ${Math.abs(f.lead)}`;
  const when = f.quarter > 4 ? 'Overtime' : `${clockWords(f.clockTenths)} left`;
  const parts = [f.stage === 'title' ? 'Title game' : f.stage === 'playoff' ? 'Playoffs' : ''];
  if (close || late) parts.push(score);
  parts.push(downWords(f.down, f.distance, f.toGoal));
  parts.push(late ? when : `${ORD[f.quarter] ?? 'OT'} quarter`);
  return parts.filter(Boolean).join('. ');
}

export interface PayoffFacts { kind: ClipKind; yards: number; beaten: number; touchdown: boolean; pass: boolean; defScored: boolean; outcome: string; winner: boolean; stage: ClipSpec['stage']; secondsLeft: number; late: boolean }

/** What happened, in one short line. Every number is the row's. */
export function payoffOf(f: PayoffFacts): string {
  const y = Math.round(f.yards);
  const what = f.defScored ? `${f.outcome === 'interception' ? 'Interception' : 'Fumble'} returned for a touchdown`
    : f.outcome === 'interception' ? 'Intercepted'
      : f.outcome === 'fumbleLost' ? 'Fumble. Recovered by the defense'
        : f.touchdown ? `${y}-yard touchdown${f.pass ? ' pass' : ' run'}` : `${y}-yard ${f.pass ? 'gain' : 'run'}`;
  const men = f.beaten >= 2 && !f.defScored ? `${f.beaten} men beaten` : '';
  const win = f.winner && f.stage === 'title' ? 'It won the title' : f.winner && (f.stage === 'playoff' || f.late) ? 'The winning score' : '';
  return [what, men, win].filter(Boolean).join('. ');
}

export function kindOf(f: { outcome: string; defScored: boolean; pass: boolean; yards: number; touchdown: boolean; beaten: number }): ClipKind {
  if (f.defScored) return f.outcome === 'interception' ? 'pickSix' : 'fumbleScore';
  if (f.outcome === 'interception' || f.outcome === 'fumbleLost') return 'takeaway';
  if (f.beaten >= 3) return 'elusive';
  if (f.yards >= 30) return f.pass ? 'longPass' : 'longRun';
  if (f.touchdown) return f.pass ? 'catchTd' : 'runTd';
  return 'big';
}

/** The batch: best score first, no more than `perKind` of a kind, `perStar` of a man, one a game. */
export function chooseClips<T extends { score: number; kind: ClipKind; star: string; game: number }>(cands: readonly T[], n: number, cfg: PickConfig = DEFAULT_PICK): T[] {
  const kinds = new Map<string, number>(), stars = new Map<string, number>(), games = new Set<number>(), out: T[] = [];
  for (const c of [...cands].sort((a, b) => b.score - a.score || a.game - b.game)) {
    if (out.length >= n) break;
    if ((kinds.get(c.kind) ?? 0) >= cfg.perKind || (stars.get(c.star) ?? 0) >= cfg.perStar || games.has(c.game)) continue;
    kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1); stars.set(c.star, (stars.get(c.star) ?? 0) + 1); games.add(c.game);
    out.push(c);
  }
  return out;
}

export interface PlayedSeason { franchise: FranchiseState; log: Warehouse; world: Pick<LeagueWorld, 'rules'> }

/** A league's first season, every snap logged (about five minutes on one core for 32 teams). `tick` hears each game; `maxGames` stops early (a quick look). */
export function simSeason(seed: number, tick: (games: number) => void = () => {}, maxGames = Infinity): PlayedSeason {
  const world = newWorld(generateFranchise(seed), { adaptive: true });
  let j = startYear(world, DEFAULT_LEAGUE_SIM_CONFIG, { log: true }), games = 0;
  while (pendingJobs(j).length && games < maxGames) { j = stepYear(j); tick(++games); }
  return { franchise: world.franchise, log: yearLog(j)!, world: { rules: world.rules } };
}

/** The season's `n` clips. */
export function pickClips(s: PlayedSeason, seed: number, n: number, cfg: PickConfig = DEFAULT_PICK): ClipSpec[] {
  const { franchise, log: wh } = s, season = wh.games[0]?.season ?? 0;
  const dict = emptyDictionary(), flags = seasonFlags(rollupOf(buildSeasonIndex(wh, dict, { season }), dict, { rules: s.world.rules }), emptySeen());
  // A league's first season is all firsts (first snap ever of its play), which say nothing about the snap itself.
  const told = flags.filter((f) => f.kind === 'longestPlay' || f.kind === 'biggestEpa');
  const grades = gradeSeason(wh, { flags: told }), tables = seasonTables(wh), stages = stagesOf(wh);
  const scored = grades.filter((g) => PLAY_KINDS[wh.plays[g.row]![COL.kind]!] === 'scrimmage').map((g) => {
    const wild = insanityOf(wh, g.row, g, tables), big = importanceOf(wh, g.row, g, { stages, flags: told, best: null });
    return { g, score: g.score + cfg.perWild * wild.score + cfg.perImportance * big.score, why: [...new Set([...big.why, ...wild.why, ...g.reasons.map((r) => r.words)])] };
  }).sort((a, b) => b.score - a.score || a.g.row - b.g.row);
  const took = (c: { g: PlayGrade }): boolean => ['interception', 'fumbleLost'].includes(outcomeOf(wh.plays[c.g.row]![COL.outcome]!));
  const short = [...new Set([...scored.slice(0, cfg.shortlist), ...scored.filter(took).slice(0, cfg.takeaways)])];
  const cands = short.flatMap((c) => { const r = specOf(wh, franchise, seed, c.g, c.score, c.why, tables.movesBy.get(c.g.row) ?? [], stages, cfg); return r ? [r] : []; });
  return chooseClips(cands.map((spec) => ({ ...spec, spec })), n, cfg).map((c) => c.spec);
}

type Cand = ClipSpec & { game: number };

function specOf(wh: Warehouse, fr: FranchiseState, seed: number, g: PlayGrade, score: number, why: string[], moves: readonly (readonly number[])[], stages: readonly ClipSpec['stage'][], cfg: PickConfig): Cand | null {
  const r = wh.plays[g.row]!, at = (c: keyof typeof COL): number => r[COL[c]]!, game = wh.games[at('game')]!;
  const home = fr.league.teams.find((t) => t.id === game.home), away = fr.league.teams.find((t) => t.id === game.away);
  if (!home || !away) return null;
  let start = -1, count = 0, caught = -1, tickMs = 50, pass = false, lastCarrier: string | null = null, taker: string | null = null, scorer: string | null = null;
  replayPlay(wh, g.row, { each: (st, c) => {
    tickMs = c.sim.tickMs;
    if (start < 0 && st.phase !== 'presnap') start = count;
    if (st.ball.status === 'inFlight') pass = true;
    if ('carrierId' in st.ball && st.ball.carrierId) lastCarrier = st.ball.carrierId;
    for (const e of st.events) if (e.type === 'catch' || e.type === 'interception') caught = count;
    for (const e of st.events) if (e.type === 'interception') taker = e.defenderId; else if (e.type === 'fumble') taker = e.recoveredById; else if (e.type === 'touchdown') scorer = e.scorerId;
    count++;
  } });
  const playS = ((count - 1 - start) * tickMs) / 1000;
  if (start < 0 || playS < cfg.minPlayS || playS > cfg.maxPlayS) return null;
  if (caught >= 0 && ((count - 1 - caught) * tickMs) / 1000 <= cfg.caughtLastS) score *= cfg.caughtLast;
  const off: 0 | 1 = at('offense') === 0 ? 0 : 1, sides = (o: number, d: number): [number, number] => (off === 0 ? [o, d] : [d, o]);
  const before = sides(at('scoreOff'), at('scoreDef'));
  const next = wh.plays[g.row + 1], same = next && next[COL.game] === at('game');
  const after: [number, number] = same ? (next[COL.offense] === 0 ? [next[COL.scoreOff]!, next[COL.scoreDef]!] : [next[COL.scoreDef]!, next[COL.scoreOff]!]) : game.final ?? before;
  const outcome = outcomeOf(at('outcome')), touchdown = outcome === 'touchdown', beaten = new Set(moves.filter((m) => m[MCOL.outcome] === BEAT && m[MCOL.defender]! >= 0).map((m) => m[MCOL.defender]!)).size;
  const f = { outcome, defScored: g.facts.defScored, pass, yards: at('yards') / 100, touchdown, beaten };
  const kind = kindOf(f), stage = stages[at('game')] ?? 'regular';
  const people: Record<string, ClipPerson> = {};
  for (const u of [wh.units[at('unitO')]!, wh.units[at('unitD')]!]) for (const k of u) { const id = wh.players[k]?.id, p = id ? fr.players[id] : undefined; if (id && p) people[id] = { name: `${p.firstName} ${p.lastName}`, position: p.position, jersey: p.jersey }; }
  // The star: the man who took it away, else who scored, else the last man with the ball.
  const starSlot = outcome === 'interception' || outcome === 'fumbleLost' ? taker ?? lastCarrier : scorer ?? lastCarrier;
  const star = slotPerson(wh, r, starSlot), who = star ? people[star] : undefined;
  if (!who) return null;
  return {
    id: `${seed}_${season(game)}_${g.row}`, kind, score: Math.round(score * 10) / 10, why, season: season(game), week: game.week ?? 0, stage,
    hook: hookOf({ down: at('down'), distance: at('distance'), toGoal: at('yardsToGoal'), lead: at('scoreOff') - at('scoreDef'), quarter: at('quarter'), clockTenths: at('clock'), stage }),
    payoff: payoffOf({ ...f, kind, winner: g.facts.goAhead, stage, secondsLeft: g.facts.secondsLeft, late: g.facts.late }),
    star: `${who.name}, ${who.position} #${who.jersey}`, starSlot,
    quarter: at('quarter'), clock: clockWords(at('clock')), down: downWords(at('down'), at('distance'), at('yardsToGoal')), before, after, playS,
    home, away, offense: off, people, play: packWarehouse(pickPlays(wh, [g.row])), game: at('game'),
  };
}

const season = (g: { season?: number }): number => g.season ?? 0;

/** The player id at an engine slot name (`SLOTS`) of a row. */
function slotPerson(wh: Warehouse, r: readonly number[], slot: string | null): string | null {
  const k = slot ? SLOTS.indexOf(slot as (typeof SLOTS)[number]) : -1;
  if (k < 0) return null;
  const key = [...wh.units[r[COL.unitO]!]!, ...wh.units[r[COL.unitD]!]!][k] ?? -1;
  return key >= 0 ? wh.players[key]?.id ?? null : null;
}
