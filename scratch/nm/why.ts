/**
 * Is a new play better in itself, or only because nobody knows it, or because the defense sends the wrong men?
 * (lane NM, branch only.) The most-run plays of a league's last seasons against the opening book's passes, on the
 * league's opening rosters, everything else the same: the same situations and seeds, coverage and rush drawn by the
 * engine's own coordinator, mastery fixed, the package and how well the defense knows the play set by hand.
 *
 *   node why.mjs <league folder> <snaps a cell>
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { applyPlay, defenseLayer, callDefense, resolveConfig, runPlay, startSeries, type PlaySetup } from '../../engine/src';
import { generateFranchise, lineupFor, matchLineups, withPersonnel } from '../../src/franchise';
import { deriveSeed } from '../../src/franchise/seeds';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueWorld } from '../../src/league';
import { DEFAULT_CALLER_CONFIG, familiarityLayerOf } from '../../src/league/adapt/staff';
import { practicePrep } from '../../src/league/adapt/learn';
import { worthOf } from '../../src/league/adapt/practice_rep';
import { baseBook, callInputs, carrierIdOf, compileProgram, motionsOf, type PlayProgram } from '../../src/league/adapt/program';

const dir = process.argv[2]!, N = Number(process.argv[3] ?? 240), game = DEFAULT_LEAGUE_SIM_CONFIG.game;
const w = (JSON.parse(gunzipSync(readFileSync(`${dir}/world.json.gz`)).toString()) as { world: LeagueWorld }).world;
const lines = readFileSync(`${dir}/seasons.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { seed: number; top: { id: string; n: number }[] }), seed = lines[0]!.seed;
const f = generateFranchise(seed, { league: { conferences: 1, divisionsPerConference: 3, teamsPerDivision: 4 } }), ids = f.league.teams.map((t) => t.id);
const { base, rc } = practicePrep(f, ids[0]!, {}, game), pairs = ids.map((t, i) => matchLineups(f, t, ids[(i + 5) % ids.length]!)!);

const run = new Map<string, number>();
for (const l of lines.slice(-3)) for (const t of l.top) if (!t.id.startsWith('base.')) run.set(t.id, (run.get(t.id) ?? 0) + t.n);
const book = baseBook().filter((p) => p.kind === 'pass'), fresh = [...run].sort((a, b) => b[1] - a[1]).map(([id]) => w.adapt!.lore[id]?.program).filter((p): p is PlayProgram => !!p && p.kind === 'pass').slice(0, 8);

function cell(p: PlayProgram, pkg: string, fam: number): { epa: number; se: number; yds: number } {
  let sum = 0, sq = 0, yds = 0;
  for (let i = 0; i < N; i++) {
    const s = deriveSeed(7, 'why', i), down = 1 + (i % 3), distance = [10, 7, 4, 2][i % 4]!, ytg = 20 + ((i * 17) % 60), start = startSeries(rc);
    const setup: PlaySetup = { seed: s, down, distance: Math.min(distance, ytg), yardsToGoal: ytg, spotX: start.drive.spotX }, call = { ...callDefense(setup, base, s * 7), packageId: pkg };
    const pc = resolveConfig(base, compileProgram(p, 0.9, s ^ 0x2545f491, DEFAULT_CALLER_CONFIG.mastery), defenseLayer(call), familiarityLayerOf(fam, base)), side = pairs[i % pairs.length]!;
    const q = withPersonnel(pc, setup, lineupFor(side[0], 'offense', setup, pkg), lineupFor(side[1], 'defense', setup, pkg));
    const end = runPlay({ config: pc, setup: q.setup, inputs: callInputs(p.id, carrierIdOf(p), motionsOf(p)), log: false }).state;
    const v = worthOf({ drive: rc, config: pc, setup: q.setup }, end, [], {});
    sum += v; sq += v * v; yds += applyPlay({ ...start, drive: { ...start.drive, down, distance: setup.distance, yardsToGoal: ytg } }, end, pc).last?.yards ?? 0;
  }
  const m = sum / N; return { epa: m, se: Math.sqrt((sq / N - m * m) / N), yds: yds / N };
}
const PK = ['nickel', 'base43'], FAM = [0.3, 0.6, 0.85];
for (const [group, plays] of [['base', book], ['new', fresh]] as const) for (const p of plays) {
  const cells = PK.flatMap((k) => FAM.map((x) => ({ pkg: k, fam: x, ...cell(p, k, x) })));
  console.log(JSON.stringify({ seed, group, id: p.id, men: p.formation.receivers.join(' '), n: N, cells: cells.map((c) => ({ ...c, epa: +c.epa.toFixed(3), se: +c.se.toFixed(3), yds: +c.yds.toFixed(2) })) }));
}
