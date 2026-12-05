/**
 * Play rep from a play's page in the League section: the play over and over on the game screen (its `rep` mode,
 * src/game/rep.ts for the rules), from the side picked. The defenses offered on offense are the calls the play
 * faced most in the league's record; the players are average men unless the test setup brings others in (the
 * franchise on screen first, then the quick-play league). Nothing is saved: the league and the franchise stay as
 * they are. The game screen loads on first use (its own chunk).
 */
import { leagueBase, leagueOf, repCalls } from '../../league';
import { callLabel } from '../../league/insight/labels';
import type { PlayProgram } from '../../league/adapt/program';
import type { CoverageType } from '../../../engine/src';
import type { FranchiseState } from '../../franchise';
import type { RepSide } from '../../game';
import type { PlayRecordView } from './playview';

export interface PlayRepOptions {
  state: FranchiseState;
  play: PlayProgram;
  name: string;
  side: RepSide;
  /** The play's record (the page's read of the plays store), for the calls it faced. */
  record: Promise<PlayRecordView | null>;
  /** Back to the play page. */
  onBack: () => void;
}

export async function startPlayRep(o: PlayRepOptions): Promise<void> {
  const rec = await o.record.catch(() => null);
  const calls = repCalls(rec?.calls ?? null).map((c) => ({
    label: callLabel(c.key),
    call: { ...c.call, coverage: c.call.coverage as CoverageType },
  }));
  const s = o.state;
  // Your team (its look) against another league team; the players on the field are the rep's, not theirs.
  const teams = s.league.teams;
  const home = teams.find((t) => t.id === s.userTeamId) ?? teams[0];
  const away = teams.find((t) => t.id !== home?.id);
  if (!home || !away) return o.onBack();
  const [{ runGame }, { sourceOf, testPlayers }] = await Promise.all([import('../game/screen'), import('../tutorial')]);
  runGame(home, away, o.onBack, {
    base: leagueBase(leagueOf(s)?.rules ?? {}),
    rep: { play: o.play, name: o.name, side: o.side, calls, players: () => testPlayers(sourceOf('This franchise', s)) },
  });
}
