/** Shared by the league sim client tests: a tiny league and worker stand-ins that run the real handler in-process. */
import { generateFranchise, type FranchiseState } from '../../src/franchise';
import { handleSim, newSimWorker, type SimReply, type SimRequest } from '../../src/league';
import type { WorkerLike } from '../../src/client/league/pool';
import { SMALL } from '../league/fixtures';
import { quickLearn } from '../league/quick_learn';

export const TINY = quickLearn({ ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } });
export const mine = (): FranchiseState => {
  const f = generateFranchise(21, { league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 2 } });
  return { ...f, userTeamId: f.league.teams[0]!.id };
};

/** A worker without a thread: the real handler, messages cloned both ways, answers on a later task. `breakOn`: the nth game (or `breaks` message) errors. */
export function standIn(log: SimRequest['type'][], breakOn = Infinity, breaks: SimRequest['type'] = 'game'): () => WorkerLike {
  let games = 0;
  return () => {
    let st = newSimWorker();
    const w: WorkerLike = {
      onmessage: null, onerror: null,
      postMessage(m) {
        log.push(m.type);
        const c = structuredClone(m);
        setTimeout(() => {
          if (c.type === breaks && ++games >= breakOn) { w.onerror?.(new Event('error')); return; }
          const r = handleSim(st, c);
          st = r.state;
          if (r.reply) w.onmessage?.({ data: structuredClone(r.reply) } as MessageEvent<SimReply>);
        }, 0);
      },
      terminate() {},
    };
    return w;
  };
}

