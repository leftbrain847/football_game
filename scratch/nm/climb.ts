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
import { DEFAULT_WEIGH } from '../../src/league/learning/weigh'; // From `bfdfd717` on; `offense` from #900 on.
import { COL, PROGRAM_ORIGINS, SLOTS, callOfKey, outcomeOf, PLAY_KINDS } from '../../src/league/playlog';
import { withSandbox } from '../../src/league/sandbox';

type Year = ReturnType<typeof startYear>;
/**
 * A mixed league's summer. The same season is finished twice, once by each system, and each team keeps the staff its own
 * system made. Players, rosters and history come from the classic one. A new play belongs to the team that drew it up.
 */
function mixedSummer(j: Year, news: ReadonlySet<string>): LeagueWorld {
  const start = j.start, sand = { ...((start.franchise.extra?.['sandbox'] ?? {}) as Record<string, unknown>) };
  delete sand['learning'];
  const plain = withSandbox(start.franchise, sand as Parameters<typeof withSandbox>[1]), both = start.adaptNew!;
  const c = finishYear({ ...j, start: { ...start, franchise: plain, adapt: { ...both, defenses: undefined }, adaptNew: undefined } }).world!, n = finishYear(j).world!, C = c.adapt!, N = n.adaptNew!, year = j.season.year + 1;
  const staffs = Object.fromEntries(Object.keys(C.staffs).map((t) => [t, (news.has(t) ? N : C).staffs[t]!])), lore: typeof C.lore = {};
  for (const [mine, from] of [[false, C], [true, N]] as const) for (const [id, l] of Object.entries(from.lore)) if (l.born !== year ? !lore[id] : news.has(l.by ?? '') === mine) lore[id] = { ...l, teams: 0 };
  for (const st of Object.values(staffs)) for (const e of st.book) { const l = lore[e.program.id]; if (!l) throw new Error(`no lore for ${e.program.id}`); l.teams++; l.died = null; }
  const merged = { ...C, staffs, lore };
  return { ...c, franchise: { ...c.franchise, extra: { ...c.franchise.extra, sandbox: start.franchise.extra?.['sandbox'] } }, adapt: merged, adaptNew: { ...N, ...merged, defenses: N.defenses } };
}

const ARMS = {
  control: {},
  no_recognition: { recognition: false },
  offense_off: { offense: 'off' },
  no_invention: { invent: false },
  no_copying: { copy: false },
  no_invent_no_copy: { invent: false, copy: false },
  defense_off: { defense: 'off' },
  not_learning: { adaptive: false },
  new: { learning: { system: 'new' } },
  // New as it would be if J says yes to every recommendation standing at 05:00 ET: the matrix and honest practice off, offenses acting on their film too.
  yes: { learning: { system: 'new', matrix: { enabled: false }, practice: { enabled: false } }, offenseActs: true },
  mix_yes_a: { learning: { system: 'new', matrix: { enabled: false }, practice: { enabled: false } }, offenseActs: true, half: 0 },
  mix_yes_b: { learning: { system: 'new', matrix: { enabled: false }, practice: { enabled: false } }, offenseActs: true, half: 1 },
  // Lane NE: the proposed setup (order of 05:10 ET): the matrix off, offenses acting on their film too, the rest as shipped.
  prop: { learning: { system: 'new', matrix: { enabled: false } }, offenseActs: true },
  mix_prop_a: { learning: { system: 'new', matrix: { enabled: false } }, offenseActs: true, half: 0 },
  mix_prop_b: { learning: { system: 'new', matrix: { enabled: false } }, offenseActs: true, half: 1 },
  new_c2: { learning: { system: 'new', coaches: 2 } },
  new_evolve: { learning: { system: 'new', defenses: { enabled: true } } },
  // Half the teams learn by the new system and half by classic, then the same league with the halves swapped.
  mix_a: { learning: { system: 'new' }, half: 0 },
  mix_b: { learning: { system: 'new' }, half: 1 },
  // The same two with new's half seeing every league game (Coaches 2.0).
  mix_c2_a: { learning: { system: 'new', coaches: 2 }, half: 0 },
  mix_c2_b: { learning: { system: 'new', coaches: 2 }, half: 1 },
  // The same two with evolving defenses on for the teams on new.
  mix_evolve_a: { learning: { system: 'new', defenses: { enabled: true } }, half: 0 },
  mix_evolve_b: { learning: { system: 'new', defenses: { enabled: true } }, half: 1 },
  // Checks of the mixing itself: nobody on new must be the classic league, everybody on new the new one.
  mix_none: { learning: { system: 'new' }, half: -1 },
  mix_all: { learning: { system: 'new' }, half: 9 },
} as const;
type Arm = { recognition?: boolean; offense?: string; defense?: string; invent?: boolean; copy?: boolean; adaptive?: boolean; learning?: Record<string, unknown>; half?: number; offenseActs?: boolean };

const armId = process.argv[2]!, arm = (ARMS as Record<string, Arm>)[armId], seed = Number(process.argv[3]), seasons = Number(process.argv[4]), out = process.argv[5]!;
if (!arm) throw new Error(`no arm ${armId}`);
if (arm.recognition === false) DEFAULT_FAMILIARITY.enabled = false;
if (arm.invent === false) DEFAULT_ADAPT_CONFIG.invent.maxIdeas = 0;
if (arm.offenseActs) { if (!('offense' in DEFAULT_WEIGH)) throw new Error('offenses cannot act on their film on this commit'); (DEFAULT_WEIGH as { offense: boolean }).offense = true; }
if (arm.copy === false) DEFAULT_ADAPT_CONFIG.copy.max = 0;

const D = DEFAULT_LEAGUE_SIM_CONFIG;
const cfg: LeagueSimConfig = { ...D, calendar: { ...D.calendar, regularSeasonWeeks: 11 }, schedule: { ...D.schedule, gamesPerSeason: 10, byeWindow: { first: 3, last: 9 } }, playoffs: { ...D.playoffs, perConference: 4, byes: 0 } };

mkdirSync(out, { recursive: true });
const worldFile = `${out}/world.json.gz`, linesFile = `${out}/seasons.jsonl`;
let w: LeagueWorld, done = 0;
// FROM: start from another run's aged league instead of a new one, and play only the seasons after it (what one more
// season is like with one thing changed). DEF: settings of the defense's chooser to change, as JSON (bundle.mjs asks it).
const from = process.env.FROM;
(globalThis as { nmDef?: unknown }).nmDef = process.env.DEF ? JSON.parse(process.env.DEF) : undefined;
if (from && !existsSync(worldFile)) {
  const c = JSON.parse(gunzipSync(readFileSync(`${from}/world.json.gz`)).toString()) as { done: number; world: LeagueWorld };
  w = c.world; done = c.done; writeFileSync(linesFile, '');
} else if (existsSync(worldFile)) {
  if (from) throw new Error('a run from an aged league is not picked up again');
  const c = JSON.parse(gunzipSync(readFileSync(worldFile)).toString()) as { done: number; world: LeagueWorld };
  w = c.world; done = c.done;
  const lines = readFileSync(linesFile, 'utf8').split('\n').filter(Boolean).slice(0, done);
  if (lines.length !== done) throw new Error('lines and world disagree');
  writeFileSync(linesFile, lines.map((l) => `${l}\n`).join(''));
} else {
  let f = generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 3, teamsPerDivision: 4 } });
  if (arm.offense || arm.defense) f = withSandbox(f, { speed: trimSpeed({ offense: arm.offense ?? 'normal', defense: arm.defense ?? 'normal' }) });
  if (arm.learning) f = withSandbox(f, { learning: arm.learning } as Parameters<typeof withSandbox>[1]);
  w = newWorld(f, { adaptive: arm.adaptive !== false });
  if (arm.half !== undefined) w = { ...w, adaptNew: w.adapt! };
}

// Mixed leagues: which teams learn by the new system (every other team as drawn up, so each division has both), and each
// team's own results. bundle_mix.mjs makes a game ask `newTeams` which system a staff learns by.
const newTeams: ReadonlySet<string> | null = arm.half === undefined ? null : new Set(w.franchise.league.teams.map((t) => t.id).sort().filter((_, i) => arm.half === 9 || i % 2 === arm.half));
(globalThis as { nmNew?: ReadonlySet<string> | null }).nmNew = newTeams;
const TWO = (): { g: number; w: number; pf: number; pa: number } => ({ g: 0, w: 0, pf: 0, pa: 0 });

const round = (v: number, d = 4): number => Number(v.toFixed(d));
for (let y = done + 1; y <= seasons; y++) {
  const t0 = Date.now();
  let j = startYear(w, cfg, { log: true });
  const s = { games: 0, pts: 0, snaps: 0, runs: 0, drives: 0, yards: 0, epa: 0, td: 0, turnovers: 0, big: 0, throws: 0, yac: 0, fam: 0, mastery: 0 };
  const byOrigin: Record<string, [number, number, number, number]> = {}, plays: Record<string, [number, number, number]> = {}, families: Record<string, [number, number, number]> = {}, packs: Record<string, number> = {}, famBins: Record<string, [number, number]> = {}, playPacks: Record<string, Record<string, [number, number, number]>> = {};
  const cross = TWO(), all = { new: TWO(), classic: TWO() };
  while (pendingJobs(j).length) {
    const rs = pendingJobs(j).map((x) => playJob(j.context, x));
    for (const r of rs) {
      s.games++; s.pts += r.score[0] + r.score[1]; s.runs += r.calls[0].run + r.calls[1].run;
      if (newTeams) {
        const put = (t: { g: number; w: number; pf: number; pa: number }, k: 0 | 1): void => { t.g++; t.pf += r.score[k]; t.pa += r.score[1 - k]!; t.w += r.score[k] > r.score[1 - k]! ? 1 : r.score[0] === r.score[1] ? 0.5 : 0; };
        const h = newTeams.has(r.home), a = newTeams.has(r.away);
        put(all[h ? 'new' : 'classic'], 0); put(all[a ? 'new' : 'classic'], 1);
        if (h !== a) put(cross, h ? 0 : 1);
      }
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
  w = newTeams ? mixedSummer(j, newTeams) : finishYear(j).world!;
  const h = w.history.at(-1)!, top = Object.entries(plays).sort((a, b) => b[1][0] - a[1][0]).slice(0, 8), tidy = (m: Record<string, number[]>): Record<string, number[]> => Object.fromEntries(Object.entries(m).sort((a, b) => b[1][0]! - a[1][0]!).map(([k, l]) => [k, l.map((v) => round(v, 1))]));
  const newer = (byOrigin['invented']?.[0] ?? 0) + (byOrigin['copied']?.[0] ?? 0);
  const line = {
    arm: armId, seed, y, games: s.games, ppg: round(s.pts / s.games, 2), ppd: round(s.pts / s.drives, 3), drives: round(s.drives / s.games, 2), snaps: round(s.snaps / s.games, 1), yps: round(s.yards / s.snaps, 3), epa: round(s.epa / s.snaps),
    big: round(s.big / s.snaps), td: round(s.td / s.games, 2), turnovers: round(s.turnovers / s.games, 2), run: round(s.runs / s.snaps), throws: round(s.throws / s.snaps), newShare: round(newer / s.snaps), topShare: round(top[0]![1][0] / s.snaps), known: round(s.fam / s.snaps), mastery: round(s.mastery / s.snaps),
    byOrigin: tidy(byOrigin), families: tidy(families), packs, famBins: tidy(famBins), top: top.map(([id, l]) => ({ id, n: l[0], yds: round(l[1] / l[0], 2), epa: round(l[2] / l[0], 3), parent: before?.lore[id]?.parent, program: id.startsWith('base.') ? undefined : before?.lore[id]?.program, teams: before?.lore[id]?.teams, packs: tidy(playPacks[id] ?? {}) })),
    adapt: h.adapt ? { tried: h.adapt.tried, invented: h.adapt.invented, copied: h.adapt.copied, dropped: h.adapt.dropped, books: h.adapt.books } : null, archetypes: h.archetypes, gamesS: round((t1 - t0) / 1000, 0), summerS: round((Date.now() - t1) / 1000, 1), ...(newTeams ? { cross, all } : {}),
  };
  appendFileSync(linesFile, `${JSON.stringify(line)}\n`);
  writeFileSync(`${worldFile}.tmp`, gzipSync(JSON.stringify({ done: y, world: w }))); renameSync(`${worldFile}.tmp`, worldFile);
  console.log(`${armId} ${seed} y${y} ppg ${line.ppg} ppd ${line.ppd} yps ${line.yps} new ${line.newShare} top ${line.topShare} known ${line.known} ${line.gamesS}+${line.summerS}s`);
}
