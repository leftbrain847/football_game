/**
 * What the two sliders do (lane NS, 2026-12-31; branch only, never on main). One league, one setting, several seasons.
 * Built on lane NM's climb.ts. A line of JSON a season in <out>/seasons.jsonl; the world in <out>/world.json.gz, so a
 * stopped run picks up where it was.
 *
 *   node slide.mjs <coaches> <players> <seed> <seasons> <out folder> [paysN] [big] [classic]
 *
 * paysN: a house rule gives N points for a hurdle, from season 1. big: 32 teams on the real schedule (else 12 teams, 10 games).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { DECISIONS, RULE_MOVES, type CustomRule, type Tendencies } from '../../../engine/src';
import { generateFranchise } from '../../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, newWorld, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig, type LeagueWorld } from '../../../src/league';
import { COL, PROGRAM_ORIGINS, SLOTS, callOfKey, outcomeOf, PLAY_KINDS } from '../../../src/league/playlog';
import { applySandbox, sandboxOf } from '../../../src/league/sandbox';
import { DEFAULT_WEIGH } from '../../../src/league/learning/weigh';
import { learningOf } from '../../../src/league/learning/config';
import { adaptInUse } from '../../../src/league/learning/state';
import { setRules } from '../../../src/league';

const [coachesS, playersS, seedS, seasonsS, out, ...flags] = process.argv.slice(2) as [string, string, string, string, string, ...string[]];
const coaches = Number(coachesS), players = Number(playersS), seed = Number(seedS), seasons = Number(seasonsS);
const pay = Number(flags.find((f) => f.startsWith('pays'))?.slice(4) ?? 0), pays = pay > 0, big = flags.includes('big'), classic = flags.includes('classic'), proposed = flags.includes('proposed');
// The proposed setup (the guide's order of 05:10 ET, January 1): the matrix off in the league's own settings, and offenses
// acting on their film too. That second one is a constant of the build, not a setting, so it is turned on here for the run.
if (proposed) DEFAULT_WEIGH.offense = true;
const armId = `${proposed ? "proposed_" : ""}${proposed ? 'proposed_' : ''}${classic ? 'classic' : `c${coaches}_p${players}`}${pays ? `_pays${pay}` : ''}${big ? '_big' : ''}`;
const HURDLE = DECISIONS.move.indexOf('hurdle');
const PAYS: CustomRule = { name: 'Hurdles pay', when: [{ id: 'move', n: RULE_MOVES.indexOf('hurdle') }], then: { id: 'offensePoints', n: pay } };

const D = DEFAULT_LEAGUE_SIM_CONFIG;
const cfg: LeagueSimConfig = big ? D : { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };

mkdirSync(out, { recursive: true });
const worldFile = `${out}/world.json.gz`, linesFile = `${out}/seasons.jsonl`;
let w: LeagueWorld, done = 0;
if (existsSync(worldFile)) {
  const c = JSON.parse(gunzipSync(readFileSync(worldFile)).toString()) as { done: number; world: LeagueWorld };
  w = c.world; done = c.done;
  const lines = readFileSync(linesFile, 'utf8').split('\n').filter(Boolean).slice(0, done);
  if (lines.length !== done) throw new Error('lines and world disagree');
  writeFileSync(linesFile, lines.map((l) => `${l}\n`).join(''));
} else {
  const f = generateFranchise(seed, big ? {} : { league: { conferences: 1, divisionsPerConference: 3, teamsPerDivision: 4 } });
  w = newWorld(f, { adaptive: true });
  if (!classic) w = applySandbox(w, { ...sandboxOf(w.franchise), learning: { system: 'new', coaches, players, ...(proposed ? { matrix: { enabled: false } } : {}) } });
  if (pays) w = setRules(w, { customRules: { list: [PAYS] } });
}

/** How alike teams are: the mean over pairs of the snaps two teams' mixes share (1: the same mix). */
const alike = (m: Record<string, Record<string, number>>): number => {
  const mixes = Object.values(m).map((x) => { const t = Object.values(x).reduce((a, b) => a + b, 0); return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v / t])); });
  let sum = 0, n = 0;
  for (let i = 0; i < mixes.length; i++) for (let k = 0; k < i; k++) { sum += Object.entries(mixes[i]!).reduce((a, [id, v]) => a + Math.min(v, mixes[k]![id] ?? 0), 0); n++; }
  return n ? sum / n : 0;
};
if (proposed && done === 0) console.log(JSON.stringify(learningOf(w.franchise)), JSON.stringify(DEFAULT_WEIGH));
const sdOf = (x: number[]): number => { const m = x.reduce((a, b) => a + b, 0) / x.length; return Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / x.length); };
const round = (v: number, d = 4): number => Number(v.toFixed(d));
for (let y = done + 1; y <= seasons; y++) {
  const t0 = Date.now();
  let j = startYear(w, cfg, { log: true });
  const s = { games: 0, pts: 0, snaps: 0, runs: 0, drives: 0, yards: 0, epa: 0, td: 0, turnovers: 0, big: 0, throws: 0, yac: 0, fam: 0, mastery: 0 };
  const offMix: Record<string, Record<string, number>> = {}, defMix: Record<string, Record<string, number>> = {};
  const careers: Record<string, Tendencies> = w.tendencies ?? {};
  const byOrigin: Record<string, [number, number, number, number]> = {}, plays: Record<string, [number, number, number]> = {}, families: Record<string, [number, number, number]> = {}, packs: Record<string, number> = {}, famBins: Record<string, [number, number]> = {}, playPacks: Record<string, Record<string, [number, number, number]>> = {};
  while (pendingJobs(j).length) {
    const jobs = pendingJobs(j), rs = jobs.map((x) => playJob(j.context, x));
    for (const [gi, r] of rs.entries()) {
      const sides = [jobs[gi]!.home, jobs[gi]!.away];
      s.games++; s.pts += r.score[0] + r.score[1]; s.runs += r.calls[0].run + r.calls[1].run;
      const L = r.log!; let last = '';
      for (const p of L.plays) {
        const kind = PLAY_KINDS[p[COL.kind]!];
        if (kind === 'kickoff' || kind === 'punt' || kind === 'fieldGoal') last = '';
        if (kind !== 'scrimmage') continue;
        // A drive: snaps in a row by one offense in one half, with no kick between.
        const q = p[COL.quarter]!, key = `${p[COL.offense]}|${q <= 2 ? 1 : q <= 4 ? 2 : q}`;
        if (key !== last) { s.drives++; last = key; }
        const yd = p[COL.yards]! / 100, e = p[COL.epa]! / 100, o = outcomeOf(p[COL.outcome]!), prog = L.programs[p[COL.program]!]!, id = prog.kind === 'engine' ? prog.id : prog.program.id;
        s.snaps++; s.yards += yd; s.epa += e; if (yd >= 20) s.big++; if (o === 'touchdown') s.td++; if (o === 'interception' || o === 'fumbleLost') s.turnovers++; if (p[COL.tt]! >= 0) s.throws++;
        const c = L.contexts[p[COL.ctx]!] ?? [-1, -1], fam = c[1]; s.mastery += c[0]; s.fam += Math.max(0, fam);
        const b = fam < 0 ? 'none' : `${Math.min(9, Math.floor(fam * 10))}`, fb = (famBins[b] ??= [0, 0]); fb[0]++; fb[1] += e;
        const from = PROGRAM_ORIGINS[p[COL.origin]!] ?? '?', org = from === 'copied' && id.startsWith('base.') ? 'base' : from, bo = (byOrigin[org] ??= [0, 0, 0, 0]);
        bo[0]++; bo[1] += yd; bo[2] += e; if (yd >= 20) bo[3]++;
        const o_ = (offMix[sides[p[COL.offense]!]!] ??= {}), d_ = (defMix[sides[1 - p[COL.offense]!]!] ??= {}), ck = L.calls[p[COL.call]!]!;
        o_[id] = (o_[id] ?? 0) + 1; d_[ck] = (d_[ck] ?? 0) + 1;
        const pl = (plays[id] ??= [0, 0, 0]); pl[0]++; pl[1] += yd; pl[2] += e;
        const fa = (families[L.families[p[COL.family]!]!] ??= [0, 0, 0]); fa[0]++; fa[1] += yd; fa[2] += e;
        const pk = callOfKey(L.calls[p[COL.call]!]!).packageId; packs[pk] = (packs[pk] ?? 0) + 1;
        const pp = ((playPacks[id] ??= {})[pk] ??= [0, 0, 0]); pp[0]++; pp[1] += yd; pp[2] += e;
      }
      delete r.log; // Counted; the year doesn't need to hold it.
    }
    j = withResults(j, rs);
  }
  const t1 = Date.now(), before = adaptInUse(w);
  w = finishYear(j).world!;
  const h = w.history.at(-1)!, top = Object.entries(plays).sort((a, b) => b[1][0] - a[1][0]).slice(0, 8), tidy = (m: Record<string, number[]>): Record<string, number[]> => Object.fromEntries(Object.entries(m).sort((a, b) => b[1][0]! - a[1][0]!).map(([k, l]) => [k, l.map((v) => round(v, 1))]));
  const newer = (byOrigin['invented']?.[0] ?? 0) + (byOrigin['copied']?.[0] ?? 0);
  // Carriers' moves this season, from the records the league banked.
  let hurdles = 0, moves = 0, carries = 0;
  for (const t of Object.values(j.season.learned ?? {})) { const r = t.move ?? []; for (let i = 0; i < DECISIONS.move.length; i++) { const n = r[2 * i] ?? 0; carries += n; if (i) moves += n; if (i === HURDLE) hurdles += n; } }
  void careers;
  const recs = Object.values(h.records);
  /** Teams that ran each new play at least 5 times: whose season it first showed up in is worked out from the lines. */
  const ran: Record<string, number> = {};
  for (const m of Object.values(offMix)) for (const [id, n] of Object.entries(m)) if (!id.startsWith('base.') && n >= 5) ran[id] = (ran[id] ?? 0) + 1;
  const line = {
    build: process.env.BUILD ?? '?', coaches, players, pays, teams32: big, alikeOff: round(alike(offMix)), alikeDef: round(alike(defMix)), hurdleShare: round(hurdles / Math.max(1, moves)), hurdlesPerCarry: round(hurdles / Math.max(1, carries), 5),
    sdWin: round(sdOf(recs.map((r) => (r[0] + r[2] / 2) / Math.max(1, r[0] + r[1] + r[2])))), sdMargin: round(sdOf(recs.map((r) => (r[3] - r[4]) / Math.max(1, r[0] + r[1] + r[2]))), 2), champion: h.champion, ran,
    arm: armId, seed, y, games: s.games, ppg: round(s.pts / s.games, 2), ppd: round(s.pts / s.drives, 3), drives: round(s.drives / s.games, 2), snaps: round(s.snaps / s.games, 1), yps: round(s.yards / s.snaps, 3), epa: round(s.epa / s.snaps),
    big: round(s.big / s.snaps), td: round(s.td / s.games, 2), turnovers: round(s.turnovers / s.games, 2), run: round(s.runs / s.snaps), throws: round(s.throws / s.snaps), newShare: round(newer / s.snaps), topShare: round(top[0]![1][0] / s.snaps), known: round(s.fam / s.snaps), mastery: round(s.mastery / s.snaps),
    byOrigin: tidy(byOrigin), families: tidy(families), packs, famBins: tidy(famBins), top: top.map(([id, l]) => ({ id, n: l[0], yds: round(l[1] / l[0], 2), epa: round(l[2] / l[0], 3), parent: before?.lore[id]?.parent, program: id.startsWith('base.') ? undefined : before?.lore[id]?.program, teams: before?.lore[id]?.teams, packs: tidy(playPacks[id] ?? {}) })),
    adapt: h.adapt ? { tried: h.adapt.tried, invented: h.adapt.invented, copied: h.adapt.copied, dropped: h.adapt.dropped, books: h.adapt.books } : null, archetypes: h.archetypes, gamesS: round((t1 - t0) / 1000, 0), summerS: round((Date.now() - t1) / 1000, 1),
  };
  appendFileSync(linesFile, `${JSON.stringify(line)}\n`);
  writeFileSync(`${worldFile}.tmp`, gzipSync(JSON.stringify({ done: y, world: w }))); renameSync(`${worldFile}.tmp`, worldFile);
  console.log(`${armId} ${seed} y${y} ppg ${line.ppg} ppd ${line.ppd} yps ${line.yps} new ${line.newShare} top ${line.topShare} known ${line.known} ${line.gamesS}+${line.summerS}s`);
}
