/**
 * The league sim's panel: sim a season, 5 or 10; while one runs, its progress and Stop; when it ends, what changed. The
 * one place that starts a run of seasons (J, 2026-12-22: Team is where you play and sim; docs/decisions/reorg_2026_12_22.md).
 * The run itself is an app-level job (job.ts, job_app.ts): it goes on, saved after every week, wherever you are in the app.
 */
import { leagueOf, usableCheckpoint } from '../../league';
import { regularSeasonOver } from '../../league/season';
import type { FranchiseState } from '../../franchise';
import { worldKey } from '../../league/store/chunks';
import { el } from '../ui';
import { canWake, setWakeWanted, wakeWanted } from '../wake_lock';
import { offersWake, type SimHost } from './job';
import { holdWakeForSim, leagueSim } from './job_app';
import { timeLeftWords } from './sim';
import { followedLines } from '../tips/followed';
import { tipBox } from '../tips/wait';
import { learnWords } from './learn';
import { decidesOf, summerWaits, type Simming } from '../../league/decide';
import { seasonOver, summerReady } from '../../league/myseason';
import { DECIDES_WORDS, simmingChoice } from '../franchise/decides';
import { toast } from '../kit';
import './league.css';

export const SIM_PANEL_UI = {
  /** The sim buttons: seasons per run. */
  runs: [1, 5, 10],
};

export interface SimPanelOptions {
  /** The franchise as it is now (the hub's). */
  state: () => FranchiseState;
  /** What the job saves through after every week and season. */
  host: SimHost;
  /** What changed over the seasons last simmed, until dismissed (./what_changed.ts); null: nothing to say. */
  changed?: () => HTMLElement | null;
  /** Keep what several seasons in one go do with the summers' questions. */
  decide?: (s: Simming) => void;
}

/** Stops the last panel made: one is on screen at a time. */
let hush: (() => void) | null = null;

/** The panel, drawing itself as the run goes on; it stops listening once it has left the page. */
export function simPanel(o: SimPanelOptions): HTMLElement {
  const simBox = el('section', { className: 'lg-sim' });
  simBox.setAttribute('aria-live', 'polite');
  const job = leagueSim(), world = worldKey(o.state());
  /** The sim is running for this league (another league's run shows as busy, without its progress). */
  const mine = (): boolean => job.busy(world);
  const busy = (): boolean => job.busy();
  /** One box for the whole run: the panel is drawn again at every step, the tip stays until it has been read. */
  let tips: HTMLElement | null = null;
  const tipsNow = (): HTMLElement => (tips ??= tipBox(() => followedLines(o.state())));
  const draw = (): void => {
    const v = job.view();
    if (!mine()) tips = null;
    if (busy() && !mine()) {
      simBox.className = 'lg-sim';
      simBox.replaceChildren(
        el('div', { className: 'lg-sim-top' }, [el('span', { className: 'ui-kicker', text: 'Another league is simming' })]),
        el('p', { className: 'ui-note', text: 'One league sims at a time. Its chip opens it; stop it there to sim this one.' }),
      );
      return;
    }
    if (mine()) {
      simBox.className = 'lg-sim live';
      const live = el('span', { className: 'lg-live', text: 'Live' });
      const said = v.note ? [el('p', { className: 'ui-note lg-sim-said', text: v.note })] : [];
      if (!v.progress) {
        simBox.replaceChildren(el('div', { className: 'lg-sim-top' }, [live, el('span', { className: 'lg-sim-run', text: 'Starting…' })]), tipsNow(), ...said, ...wakeOffer(v.seasons));
        return;
      }
      const p = v.progress;
      if (p.learning) {
        // Before the year's first game: the practice games its expected points are learned from (./learn.ts).
        const bar = el('progress', { className: 'lg-progress' });
        bar.max = p.learning.games; bar.value = p.learning.done;
        bar.setAttribute('aria-label', 'Practice games played');
        simBox.replaceChildren(
          el('div', { className: 'lg-sim-top' }, [live, el('span', { className: 'lg-sim-run', text: learnWords(p.learning) })]),
          bar,
          el('div', { className: 'lg-sim-foot' }, [
            el('span', { className: 'lg-sim-eta', text: 'Once per rulebook. The season starts right after.' }),
            el('button', { className: 'ghost lg-sim-stop', text: 'Stop', onClick: () => job.stop() }),
          ]),
          tipsNow(),
          ...said,
        );
        return;
      }
      const stage = p.stage === 'season' ? `Week ${p.week}` : p.stage === 'playoffs' ? 'Playoffs' : 'Offseason';
      const bar = el('progress', { className: 'lg-progress' });
      bar.max = 1; bar.value = p.share;
      bar.setAttribute('aria-label', 'Sim progress');
      // The season as a strip: one block per week, then the playoffs and the offseason.
      const at = p.stage === 'season' ? p.week - 1 : p.stage === 'playoffs' ? p.weeks : p.weeks + 1;
      const strip = el('div', { className: 'lg-weeks' }, Array.from({ length: p.weeks + 2 }, (_, i) =>
        el('span', { className: `${i < at ? 'done' : i === at ? 'now' : ''}${i >= p.weeks ? ' post' : ''}` })));
      strip.setAttribute('aria-hidden', 'true');
      simBox.replaceChildren(
        el('div', { className: 'lg-sim-top' }, [live, el('span', { className: 'lg-sim-run', text: p.seasons > 1 ? `Season ${p.season} of ${p.seasons}` : 'Simming the league' })]),
        el('div', { className: 'lg-sim-board' }, [
          el('b', { className: 'lg-sim-year', text: String(p.year) }),
          el('span', { className: 'lg-sim-stage' }, [el('b', { text: stage }), ...(p.stage === 'season' ? [el('span', { text: ` of ${p.weeks}` })] : [])]),
        ]),
        strip,
        bar,
        el('div', { className: 'lg-sim-foot' }, [
          el('span', { className: 'lg-sim-eta', text: timeLeftWords(p.secondsLeft) }),
          el('button', { className: 'ghost lg-sim-stop', text: 'Stop', onClick: () => job.stop() }),
        ]),
        tipsNow(),
        ...said,
        ...wakeOffer(p.seasons),
        el('p', { className: 'ui-note', text: 'Keeps going while you use the rest of the app. Saved after every week; stopping drops only the week in progress.' }),
      );
      return;
    }
    simBox.className = 'lg-sim';
    // A year part played (stopped mid-season, or a new file started after week N) picks up where it stands: say so.
    const nextUp = (): string => {
      const s = o.state(), cp = leagueOf(s) ? usableCheckpoint(s) : null;
      if (!cp) return `Next up: the ${s.clock.year} season`;
      return cp.season.champion !== null ? `Next up: the ${cp.year} offseason` : regularSeasonOver(cp.season) ? `Next up: the ${cp.year} playoffs` : `Next up: the ${cp.year} season from week ${cp.week + 1}`;
    };
    simBox.replaceChildren(
      el('div', { className: 'lg-sim-top' }, [el('span', { className: 'ui-kicker', text: nextUp() })]),
      el('div', { className: 'lg-sim-btns' }, SIM_PANEL_UI.runs.map((n, i) => el('button', { className: i ? 'ghost' : '', text: n === 1 ? 'Sim a season' : `${n} seasons`, onClick: () => start(n) }))),
      el('p', { className: `ui-note${v.note ? ' lg-sim-said' : ''}`, text: v.note || (waits() ? 'Every game is played snap by snap.' : `Every game is played snap by snap. While the league sims, each staff runs its team, yours too: ${decidesOf(o.state()).who.depth === 'staff' ? 'depth chart, ' : ''}draft, free agency and trades.`) }),
      ...(waits() && o.decide ? [el('div', { className: 'lg-sim-many' }, [el('b', { text: DECIDES_WORDS.many }), simmingChoice(decidesOf(o.state()), (s) => o.decide!(s))])] : []),
      ...(canWake() ? [wakeToggle()] : []),
    );
    // A run ended (or one before it, not yet dismissed): what changed over the seasons it simmed.
    const changed = o.changed?.() ?? null;
    if (changed) simBox.appendChild(changed);
  };
  /**
   * A long run: offer to keep the screen on (opt-in; the sim only runs while the app shows), or, where the browser
   * can't, say what happens in the background.
   */
  function wakeOffer(seasons: number): HTMLElement[] {
    if (!offersWake(seasons)) return [];
    if (!canWake()) return [el('p', { className: 'ui-note lg-sim-wake', text: 'Keep the app open and showing: phones pause it in the background. It picks up from the last saved week when you come back.' })];
    if (wakeWanted()) return [el('p', { className: 'ui-note lg-sim-wake', text: 'The screen stays on while this runs.' })];
    return [el('div', { className: 'lg-sim-wake ui-card' }, [
      el('p', { text: 'This takes a while, and phones pause it when the app is in the background or the screen sleeps. Keep the screen on until it’s done?' }),
      el('button', { className: 'lg-small-btn', text: 'Keep the screen on', onClick: () => { setWakeWanted(true); holdWakeForSim(); draw(); } }),
    ])];
  }
  /** Keep the screen on while simming (the sim only runs while the page shows; it's saved every week either way). */
  const wakeToggle = (): HTMLElement => {
    const on = wakeWanted();
    const b = el('button', { className: `ghost lg-small-btn${on ? ' on' : ''}`, text: on ? 'Screen stays on while simming ✓' : 'Keep the screen on while simming', onClick: () => { setWakeWanted(!on); draw(); } });
    b.setAttribute('aria-pressed', String(on));
    return b;
  };
  const waits = (): boolean => summerWaits(decidesOf(o.state()));
  /** A run stops at every summer that waits for the person, unless he leaves those to his staff (./franchise/decides.ts). */
  const start = (n: number): void => {
    const s = o.state(), d = decidesOf(s), stop = waits() && d.simming === 'stop' ? { year: s.clock.year, team: d.team, draft: true, summers: true } : undefined;
    // The season is over and its summer waits: that comes first.
    if (stop && !summerReady(s).done && seasonOver(s) !== null) { toast('Your summer comes first: answer it above, or let your staff.', 'plain', 4000); return; }
    if (!job.start(o.host, n, stop)) draw();
  };
  // Heard while it's on the page; once it's gone, the next event lets it go.
  hush?.();
  const off = job.on(() => { if (simBox.isConnected) draw(); else off(); });
  hush = off;
  draw();
  return simBox;
}
