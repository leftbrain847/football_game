/**
 * News that breaks during the scouting year: injuries, big games, slumps, suspensions, juniors going back to
 * school, and testing-week standouts. News changes what is true (an injury costs ceiling) or what the public sees
 * (a big game lifts his stats' signal), and is drawn per prospect and week, so it doesn't depend on order.
 */
import { POSITION_SPECS, type Position } from '../positions';
import { deriveSeed } from '../seeds';
import { DEFAULT_SCOUTING_CONFIG, categoryOf, type FacetKey, type ScoutingConfig } from './config';
import { INJURIES } from './names';
import { overallOf } from '../ratings';
import { chance, clamp, type Rand, seeded } from './rand';
import type { ScoutingState, NewsItem } from './season';
import { windowOf } from './calendar';
import type { NewsKind, Prospect } from './types';

const pick = <T>(rand: Rand, list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;

const BIG_GAME: Partial<Record<Position, readonly string[]>> = {
  QB: ['Threw for five touchdowns in a comeback win.', 'Picked apart a top-ranked defence without a turnover.'],
  RB: ['Ran for over two hundred yards in the rain.', 'Broke a ninety-yard run to win the rivalry game.'],
  WR: ['Caught three touchdowns in one half.', 'Torched the conference’s best corner all afternoon.'],
  TE: ['Caught the winning score in double coverage.', 'Dominated as a blocker and a receiver in a road upset.'],
  DE: ['Three sacks and a forced fumble in a shutout.', 'Lived in the backfield all game.'],
  DT: ['Collapsed the pocket all night: two sacks from the inside.', 'Blew up a goal-line stand on his own.'],
  LB: ['Fifteen tackles and an interception in a road win.', 'Called the defence and made every big stop.'],
  CB: ['Two interceptions against a ranked passing attack.', 'Shut down the other team’s top receiver.'],
  S: ['A pick-six and a game-saving tackle.', 'Read the quarterback’s eyes all day: two interceptions.'],
};
const LINE = ['Did not allow a pressure against a fearsome front.', 'Pancaked his way through a hundred-snap game.'];
const KICK = ['Hit a fifty-five-yarder to win it.', 'Perfect on the day in a swirling wind.'];
const SLUMP = ['A rough afternoon: benched in the second half.', 'Struggled badly against the best team on the schedule.', 'Three straight quiet games have people wondering.'];

function newsLine(kind: NewsKind, p: Prospect, rand: Rand): string {
  switch (kind) {
    case 'injured': return `Left the game with a ${pick(rand, INJURIES)}; out for the season.`;
    case 'big_game': return pick(rand, BIG_GAME[p.position] ?? (p.position === 'K' || p.position === 'P' ? KICK : LINE));
    case 'slump': return pick(rand, SLUMP);
    case 'suspended': return `Suspended ${2 + Math.floor(rand() * 3)} games for breaking team rules.`;
    case 'returns_to_school': return 'Announced he will return to school for another season: out of this class.';
    case 'testing_star': return `Lit up the Proving Grounds: ${p.truth.measurables.forty.toFixed(2)} in the 40.`;
    case 'testing_flop': return `A slow day at the Proving Grounds: ${p.truth.measurables.forty.toFixed(2)} in the 40.`;
  }
}

/** His speed against the class at his position, in class spreads (what makes testing news and media hype). */
export function speedZ(p: Prospect, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): number {
  const mean = (POSITION_SPECS[p.position].baseline.speed ?? 50) + cfg.class.talentMean;
  return (p.truth.ratings.speed - mean) / Math.sqrt(cfg.class.talentSd * cfg.class.talentSd + cfg.class.keySd * cfg.class.keySd);
}

/** Shift every public skill signal by `d` points (big games and slumps). */
function nudgeSignal(p: Prospect, d: number): Prospect {
  const sig: Partial<Record<FacetKey, number>> = {};
  for (const [k, v] of Object.entries(p.publicSignal) as [FacetKey, number][]) sig[k] = categoryOf(k) === 'skill' ? Math.round((v + d) * 10) / 10 : v;
  return { ...p, publicSignal: sig };
}

/** This week's news and the prospects it changed. */
export function drawNews(s: ScoutingState, cfg: ScoutingConfig = DEFAULT_SCOUTING_CONFIG): { prospects: Prospect[]; news: NewsItem[] } {
  const win = windowOf(s.week, cfg), N = cfg.season.news, news: NewsItem[] = [];
  const onBoard = new Set(s.boards[s.boards.length - 1]?.ids ?? []);
  const prospects = s.prospects.map((p0) => {
    if (p0.withdrawn) return p0;
    let p = p0;
    const rand = seeded(deriveSeed(s.seed, 'news', s.year, s.week, p.id));
    const say = (kind: NewsKind): void => { const text = newsLine(kind, p, rand); news.push({ week: s.week, prospectId: p.id, kind, text }); p = { ...p, story: [...p.story, { kind, text, week: s.week }] }; };
    if (win === 'fall') {
      if (chance(rand, N.injured)) {
        const ovr = overallOf(p.position, p.truth.ratings);
        p = { ...p, truth: { ...p.truth, potential: Math.max(ovr, p.truth.potential - cfg.season.injuryCost), injuryRisk: clamp(p.truth.injuryRisk + 10, 1, 99) } };
        say('injured');
      } else if (chance(rand, N.bigGame)) { p = nudgeSignal(p, cfg.season.newsSwing); say('big_game'); }
      else if (chance(rand, N.slump)) { p = nudgeSignal(p, -cfg.season.newsSwing); say('slump'); }
      const susp = p.truth.flags.find((f) => f === 'suspension' || f === 'off_field');
      if (susp && !p.rumors.includes(susp) && chance(rand, N.suspended)) { p = { ...p, rumors: [...p.rumors, susp] }; say('suspended'); }
      if (p.seasons <= 3 && chance(rand, N.returnsToSchool)) { p = { ...p, withdrawn: true }; say('returns_to_school'); }
    }
    if (win === 'testing' && p.testingInvite && !p.skipsDrills && onBoard.has(p.id)) {
      const z = speedZ(p, cfg);
      if (z > cfg.season.testingNewsZ) say('testing_star');
      else if (z < -cfg.season.testingNewsZ) say('testing_flop');
    }
    return p;
  });
  return { prospects, news };
}
