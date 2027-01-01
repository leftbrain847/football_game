/**
 * Why scoring climbs (lane NM, 2026-12-31; branch only, never on main). One 12-team league, 10 games a team, on the
 * game exactly as shipped, with at most one thing changed. A line of JSON a season in <out>/seasons.jsonl; the world
 * after each season in <out>/world.json.gz, so a stopped run picks up where it was.
 *
 *   node climb.mjs <arm> <seed> <seasons> <out folder>
 *
 * Arms change exported defaults or the league's own setting before anything runs; no game code is edited.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, newWorld, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_ADAPT_CONFIG } from '../../src/league/adapt/learn';
import { trimSpeed } from '../../src/league/adapt/speed';
import { DEFAULT_FAMILIARITY } from '../../src/league/adapt/staff';
import { COL, PROGRAM_ORIGINS, SLOTS, callOfKey, outcomeOf, PLAY_KINDS } from '../../src/league/playlog';
import { withSandbox } from '../../src/league/sandbox';

const ARMS = {
  control: {},
  no_recognition: { recognition: false },
  offense_off: { offense: 'off' },
  no_invention: { invent: false },
  no_copying: { copy: false },
  no_invent_no_copy: { invent: false, copy: false },
  defense_off: { defense: 'off' },
  not_learning: { adaptive: false },
} as const;
type Arm = { recognition?: boolean; offense?: string; defense?: string; invent?: boolean; copy?: boolean; adaptive?: boolean };

const armId = process.argv[2]!, arm = (ARMS as Record<string, Arm>)[armId], seed = Number(process.argv[3]), seasons = Number(process.argv[4]), out = process.argv[5]!;
if (!arm) throw new Error(`no arm ${armId}`);
if (arm.recognition === false) DEFAULT_FAMILIARITY.enabled = false;
if (arm.invent === false) DEFAULT_ADAPT_CONFIG.invent.maxIdeas = 0;
if (arm.copy === false) DEFAULT_ADAPT_CONFIG.copy.max = 0;

const D = DEFAULT_LEAGUE_SIM_CONFIG;
const cfg: LeagueSimConfig = { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };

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
  let f = generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 3, teamsPerDivision: 4 } });
  if (arm.offense || arm.defense) f = withSandbox(f, { speed: trimSpeed({ offense: arm.offense ?? 'normal', defense: arm.defense ?? 'normal' }) });
  w = newWorld(f, { adaptive: arm.adaptive !== false });
}

const round = (v: number, d = 4): number => Number(v.toFixed(d));
for (let y = done + 1; y <= seasons; y++) {
  const t0 = Date.now();
  let j = startYear(w, cfg, { log: true });
  const s = { games: 0, pts: 0, snaps: 0, runs: 0, drives: 0, yards: 0, epa: 0, td: 0, turnovers: 0, big: 0, throws: 0, yac: 0, fam: 0, mastery: 0 };
  const byOrigin: Record<string, [number, number, number, number]> = {}, plays: Record<string, [number, number, number]> = {}, families: Record<string, [number, number, number]> = {}, packs: Record<string, number> = {}, famBins: Record<string, [number, number]> = {}, playPacks: Record<string, Record<string, [number, number, number]>> = {};
  while (pendingJobs(j).length) {
    const rs = pendingJobs(j).map((x) => playJob(j.context, x));
    for (const r of rs) {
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
        const pl = (plays[id] ??= [0, 0, 0]); pl[0]++; pl[1] += yd; pl[2] += e;
        const fa = (families[L.families[p[COL.family]!]!] ??= [0, 0, 0]); fa[0]++; fa[1] += yd; fa[2] += e;
        const pk = callOfKey(L.calls[p[COL.call]!]!).packageId; packs[pk] = (packs[pk] ?? 0) + 1;
        const pp = ((playPacks[id] ??= {})[pk] ??= [0, 0, 0]); pp[0]++; pp[1] += yd; pp[2] += e;
      }
      delete r.log; // Counted; the year doesn't need to hold it.
    }
    j = withResults(j, rs);
  }
  const t1 = Date.now(), before = w.adapt;
  w = finishYear(j).world!;
  const h = w.history.at(-1)!, top = Object.entries(plays).sort((a, b) => b[1][0] - a[1][0]).slice(0, 8), tidy = (m: Record<string, number[]>): Record<string, number[]> => Object.fromEntries(Object.entries(m).sort((a, b) => b[1][0]! - a[1][0]!).map(([k, l]) => [k, l.map((v) => round(v, 1))]));
  const newer = (byOrigin['invented']?.[0] ?? 0) + (byOrigin['copied']?.[0] ?? 0);
  const line = {
    arm: armId, seed, y, games: s.games, ppg: round(s.pts / s.games, 2), ppd: round(s.pts / s.drives, 3), drives: round(s.drives / s.games, 2), snaps: round(s.snaps / s.games, 1), yps: round(s.yards / s.snaps, 3), epa: round(s.epa / s.snaps),
    big: round(s.big / s.snaps), td: round(s.td / s.games, 2), turnovers: round(s.turnovers / s.games, 2), run: round(s.runs / s.snaps), throws: round(s.throws / s.snaps), newShare: round(newer / s.snaps), topShare: round(top[0]![1][0] / s.snaps), known: round(s.fam / s.snaps), mastery: round(s.mastery / s.snaps),
    byOrigin: tidy(byOrigin), families: tidy(families), packs, famBins: tidy(famBins), top: top.map(([id, l]) => ({ id, n: l[0], yds: round(l[1] / l[0], 2), epa: round(l[2] / l[0], 3), parent: before?.lore[id]?.parent, program: id.startsWith('base.') ? undefined : before?.lore[id]?.program, teams: before?.lore[id]?.teams, packs: tidy(playPacks[id] ?? {}) })),
    adapt: h.adapt ? { tried: h.adapt.tried, invented: h.adapt.invented, copied: h.adapt.copied, dropped: h.adapt.dropped, books: h.adapt.books } : null, archetypes: h.archetypes, gamesS: round((t1 - t0) / 1000, 0), summerS: round((Date.now() - t1) / 1000, 1),
  };
  appendFileSync(linesFile, `${JSON.stringify(line)}\n`);
  writeFileSync(`${worldFile}.tmp`, gzipSync(JSON.stringify({ done: y, world: w }))); renameSync(`${worldFile}.tmp`, worldFile);
  console.log(`${armId} ${seed} y${y} ppg ${line.ppg} ppd ${line.ppd} yps ${line.yps} new ${line.newShare} top ${line.topShare} known ${line.known} ${line.gamesS}+${line.summerS}s`);
}
