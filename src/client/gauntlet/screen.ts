/**
 * The Daily Gauntlet screens (J, 2026-12-06): today's pool and stages, the draft, the run (the stage up, its badges,
 * tries and XP), the XP sheet between stages, the result and Share. The rules are pure in src/league/gauntlet/; this
 * file holds the date, the storage and the DOM. A snap stage plays on the game screen as a one-snap game (`runGame`
 * with the stage's base, as the Daily Drive does; the difficulty layer is only ever built inside screen.ts).
 */
import { RATING_GROUPS, MEASURE_LABELS, type RatingGroup } from '../../league/sandbox';
import {
  DEFAULT_GAUNTLET,
  GAUNTLET_SPECS,
  PICK_ORDER,
  addAttempt,
  addSpend,
  attemptSeed,
  badgeLine,
  boughtOf,
  dailyGauntlet,
  endRun,
  groupsOf,
  newRun,
  poolOverall,
  readGauntletHistory,
  recordRun,
  runState,
  shareText,
  spendCost,
  spendProblems,
  spentRatings,
  stageGoal,
  type Attempt,
  type Gauntlet,
  type GauntletRun,
  type PoolPlayer,
  type Stage,
} from '../../league/gauntlet';
import { draftDone, emptyDraft, snapGame, snapResult, toggleDraft, type DraftSlots } from '../../league/gauntlet/play';
import type { RatingKey } from '../../../engine/src';
import { today } from '../daily';
import { SEASON_RUNNER } from './season';
import { allTeams } from '../game/pick';
import { DEFAULT_GAME_SCREEN, runGame } from '../game/screen';
import { el, render } from '../ui';
import { appBar, page, sheet, toast } from '../kit';
import { button, card, pageHeader, section, statRow, statTile } from '../ds/components';

export const GAUNTLET_UI = {
  storageKey: 'football-game:gauntlet',
  /** The ratings each position's card shows, in order. */
  keys: {
    QB: ['throwPower', 'throwAccuracy', 'speed', 'awareness'],
    WR: ['speed', 'hands', 'routeRunning', 'elusiveness'],
    TE: ['hands', 'speed', 'strength', 'runBlock'],
    RB: ['speed', 'elusiveness', 'strength', 'hands'],
  } as Record<PoolPlayer['pos'], RatingKey[]>,
  /** Short names for the cards and the XP sheet: every key of a group XP can raise has one (a test holds it). */
  short: {
    throwPower: 'ARM', throwAccuracy: 'ACC', speed: 'SPD', acceleration: 'ACL', agility: 'AGI', awareness: 'AWR', hands: 'HND', routeRunning: 'RTE',
    elusiveness: 'ELU', ballSecurity: 'BSC', strength: 'STR', runBlock: 'BLK', passBlock: 'PBK', coverage: 'COV', passRush: 'PRS', blockShedding: 'SHD', tackling: 'TKL',
  } as Partial<Record<RatingKey, string>>,
  /** XP buttons: points a tap. */
  steps: [1, 5],
  words: {
    tile: 'Draft 5 wild players. Survive the bends.',
    seasonTile: 'Draft 5. Make the playoffs, season after season.',
    draftSub: 'Draft a QB, two receivers, a tight end and a back. The rest of the team is average. Every stage bends the rules.',
    start: 'Start the run ▸',
    play: 'Play the snap ▸',
    upgrade: (xp: number) => `Spend XP (${xp})`,
    tries: (n: number) => (n === 1 ? '1 try left' : `${n} tries left`),
    snapRule: 'One snap: a first down or a touchdown clears it.',
    seasonSoon: 'Season stages arrive in the next update.',
    cleared: 'Cleared',
    missed: 'Stopped',
    next: 'Continue ▸',
    again: 'Run again with the same five',
    redraft: 'Redraft',
    share: 'Share',
    copied: 'Copied',
    noClipboard: 'Couldn’t reach the clipboard',
    best: 'Today’s best',
    quit: 'End this run',
    newBest: 'A new best for today',
  },
};

const storage = (): Storage | null => { try { return window.localStorage; } catch { return null; } };

/** What the screen holds for this visit: the day's gauntlet, your draft, the run in progress and its last line. */
interface View { g: Gauntlet; draft: DraftSlots; run: GauntletRun | null; line: string | null; onExit: () => void }
let view: View | null = null;

/** The gauntlet for today (`spec`: 'daily' or 'season'): the draft, or the run you left. */
export function showGauntlet(onExit: () => void, spec: keyof typeof GAUNTLET_SPECS = 'daily'): void {
  const g = dailyGauntlet(today(), GAUNTLET_SPECS[spec]);
  if (!view || view.g.date !== g.date || view.g.spec.id !== g.spec.id) view = { g, draft: emptyDraft(), run: null, line: null, onExit };
  view.onExit = onExit;
  drawn = '';
  draw();
}

/** Which screen was drawn last (draft, a stage, the result): a new one starts at the top of the page. */
let drawn = '';

function draw(): void {
  const v = view!;
  const st = v.run ? runState(v.g, v.run) : null;
  const key = !v.run ? 'draft' : st!.over ? 'over' : `stage${st!.stage}`;
  if (!v.run) drawDraft(v);
  else if (st!.over) drawOver(v, v.run);
  else drawRun(v, v.run);
  if (key !== drawn) { drawn = key; window.scrollTo(0, 0); }
}

const back = (v: View) => appBar({ title: '', back: { label: 'Back to the menu', onClick: v.onExit } });
const sizeText = (p: Pick<PoolPlayer, 'heightIn' | 'weightLb'>): string => `${Math.floor(p.heightIn / 12)}′${p.heightIn % 12}″ · ${p.weightLb} lb`;

/** The stages in one strip: each stage's number and its icons. */
function stageStrip(g: Gauntlet, at = -1): HTMLElement {
  return el('ol', { className: 'gauntlet-strip' }, g.stages.map((s) => {
    const li = el('li', { className: `gauntlet-strip-stage${s.index === at ? ' on' : ''}${s.index < at ? ' done' : ''}` }, [
      el('b', { text: String(s.index + 1) }),
      el('span', { text: s.bends.map((b) => b.icon).join('') }),
    ]);
    li.title = badgeLine(s.bends);
    return li;
  }));
}

/** One stage's bends as badges: icon, 0–3 words, and the one-line blurb. */
const badges = (s: Stage): HTMLElement =>
  el('ul', { className: 'gauntlet-badges' }, s.bends.map((b) => el('li', { className: 'gauntlet-badge' }, [
    el('span', { className: 'gauntlet-badge-icon', text: b.icon }), el('b', { text: b.badge }), el('span', { className: 'gauntlet-badge-blurb', text: b.blurb }),
  ])));

function playerRow(p: PoolPlayer, place: string | null, ratings = p.ratings, onClick?: () => void): HTMLElement {
  const keys = GAUNTLET_UI.keys[p.pos];
  const kids = [
    el('span', { className: 'gauntlet-player-pos', text: place ?? p.pos }),
    el('span', { className: 'gauntlet-player-name' }, [el('b', { text: `${p.firstName} ${p.lastName}` }), el('span', { text: `${p.tag} · ${sizeText(p)}` })]),
    el('span', { className: 'gauntlet-player-ratings' }, keys.map((k) => el('span', {}, [el('i', { text: GAUNTLET_UI.short[k] ?? k }), el('b', { text: String(Math.round(ratings[k])) })]))),
  ];
  return onClick ? el('button', { className: `gauntlet-player${place ? ' picked' : ''}`, onClick }, kids) : el('div', { className: 'gauntlet-player' }, kids);
}

function drawDraft(v: View): void {
  const { g } = v, W = GAUNTLET_UI.words;
  const best = readGauntletHistory(storage()?.getItem(GAUNTLET_UI.storageKey) ?? null).best[`${g.spec.id}:${g.date}`];
  const placeOf = (id: string): string | null => { const i = v.draft.indexOf(id); return i < 0 ? null : `${PICK_ORDER[i]}${PICK_ORDER.filter((x, j) => x === PICK_ORDER[i] && j < i).length ? '2' : ''}`; };
  const tap = (id: string) => () => { v.draft = toggleDraft(g, v.draft, id); draw(); };
  const groups = (['QB', 'WR', 'TE', 'RB'] as const).map((pos) => section({ title: `${pos} · pick ${DEFAULT_GAUNTLET.picks[pos]}` },
    [el('div', { className: 'gauntlet-pool' }, g.pool.filter((p) => p.pos === pos).sort((a, b) => poolOverall(b) - poolOverall(a)).map((p) => playerRow(p, placeOf(p.id), p.ratings, tap(p.id))))]));
  const go = button(W.start, () => { v.run = newRun(g, v.draft); v.line = null; draw(); }, 'primary', 'gauntlet-go');
  go.disabled = !draftDone(v.draft);
  render(page(back(v), [
    pageHeader({ kicker: `${g.spec.title} · ${g.date}`, title: 'Draft your five', sub: W.draftSub, big: true }),
    stageStrip(g),
    ...(best ? [statRow([statTile({ label: W.best, value: `${best.depth} of ${best.of}` })])] : []),
    ...groups,
    el('div', { className: 'gauntlet-dock' }, [go]),
  ], 'gauntlet'));
}

function drawRun(v: View, run: GauntletRun): void {
  const { g } = v, W = GAUNTLET_UI.words, st = runState(g, run), stage = g.stages[st.stage]!;
  const picks = run.picks.map((id) => g.pool.find((p) => p.id === id)!), bought = boughtOf(run.spends);
  const play = button(stage.kind === 'snap' ? W.play : W.seasonSoon, () => playStage(v, run, stage), 'primary', 'gauntlet-go');
  play.disabled = stage.kind !== 'snap' && !seasonRunner;
  if (stage.kind === 'season' && seasonRunner) play.textContent = seasonRunner.label;
  render(page(back(v), [
    pageHeader({ kicker: `${g.spec.title} · Stage ${st.stage + 1} of ${g.stages.length}`, title: stageGoal(stage), sub: stage.kind === 'snap' ? W.snapRule : seasonRunner?.rule ?? W.seasonSoon, big: true }),
    stageStrip(g, st.stage),
    card([badges(stage)], { className: 'gauntlet-stage' }),
    ...(v.line ? [el('p', { className: 'gauntlet-line', text: v.line })] : []),
    statRow([statTile({ label: 'Tries', value: W.tries(st.triesLeft) }), statTile({ label: 'XP', value: st.xp.left })]),
    el('div', { className: 'menu-actions gauntlet-actions' }, [
      play,
      ...(st.xp.left > 0 ? [button(W.upgrade(st.xp.left), () => spendSheet(v), 'secondary')] : []),
      button(W.quit, () => { v.run = endRun(v.run!); v.line = null; draw(); }, 'quiet'),
    ]),
    section({ title: 'Your five' }, [el('div', { className: 'gauntlet-pool' }, picks.map((p, i) => playerRow(p, null, spentRatings(p, bought[i]!))))]),
  ], 'gauntlet'));
}

/** The XP sheet: each of your five, each group he has, +1 / +5 at its cost. */
function spendSheet(v: View): void {
  const s = sheet('Spend XP', draw);
  const fill = (): void => {
    const run = v.run!, st = runState(v.g, run), bought = boughtOf(run.spends);
    s.body.replaceChildren(el('p', { className: 'muted', text: `${st.xp.left} XP to spend. Points cost more the more a group already has.` }),
      ...run.picks.map((id, i) => {
        const p = v.g.pool.find((x) => x.id === id)!;
        const rows = groupsOf(p.pos).filter((gr) => DEFAULT_GAUNTLET.xp.groups.includes(gr)).map((gr: RatingGroup) => {
          const have = bought[i]![gr] ?? 0;
          const btns = GAUNTLET_UI.steps.map((n) => {
            const spend = { afterStage: st.cleared, pick: i, group: gr, points: n };
            const b = button(`+${n} · ${spendCost(have, n)} XP`, () => { v.run = addSpend(v.g, v.run!, spend); fill(); }, 'secondary', 'gauntlet-xp-btn');
            b.disabled = spendProblems(v.g, run, spend).length > 0;
            return b;
          });
          const keys = (RATING_GROUPS[gr] as readonly RatingKey[]).map((k) => GAUNTLET_UI.short[k] ?? k).join(' ');
          return el('div', { className: 'gauntlet-xp-row' }, [el('span', { text: `${MEASURE_LABELS[gr].label}${have ? ` +${have}` : ''}` }), el('i', { text: keys }), ...btns]);
        });
        return el('div', { className: 'gauntlet-xp-player' }, [el('b', { text: `${PICK_ORDER[i]} · ${p.firstName} ${p.lastName}` }), ...rows]);
      }));
  };
  fill();
}

/** The season runner, when the season stages are wired (src/client/gauntlet/season.ts). */
export interface SeasonStageRunner { label: string; rule: string; run: (g: Gauntlet, run: GauntletRun, stage: Stage, seed: number, done: (a: Omit<Attempt, 'stage' | 'n' | 'seed'>) => void) => void }
let seasonRunner: SeasonStageRunner | null = SEASON_RUNNER;
export const setSeasonRunner = (r: SeasonStageRunner): void => { seasonRunner = r; };

const lineOf = (cleared: boolean, outcome: string, yards: number): string =>
  `${cleared ? GAUNTLET_UI.words.cleared : GAUNTLET_UI.words.missed}: ${outcome === 'touchdown' ? 'touchdown' : outcome === 'firstDown' ? 'first down' : `${yards} ${Math.abs(yards) === 1 ? 'yard' : 'yards'}`}`;

/** Record a try, then show where the run stands. */
function finishTry(v: View, a: Omit<Attempt, 'stage' | 'n' | 'seed'>, line: string): void {
  v.run = addAttempt(v.g, v.run!, a);
  v.line = line;
  draw();
}

function playStage(v: View, run: GauntletRun, stage: Stage): void {
  const st = runState(v.g, run), seed = attemptSeed(v.g, stage.index, st.nextTry);
  if (stage.kind === 'season') { seasonRunner?.run(v.g, run, stage, seed, (a) => finishTry(v, a, a.outcome)); return; }
  const { base, lineups, flow, noWatch } = snapGame(v.g, stage, run.picks, run.spends);
  const { league } = allTeams(), home = league[v.g.seed % league.length]!, away = league[(v.g.seed + 1) % league.length]!;
  const C = DEFAULT_GAME_SCREEN;
  const config = { ...C, screen: { ...C.screen, flow: { ...C.screen.flow, ...flow } } };
  let inputs: number[][] = [];
  let result: { cleared: boolean; outcome: string; yards: number } | null = null;
  runGame(home, away, () => {
    if (result) finishTry(v, { ...result, inputs }, lineOf(result.cleared, result.outcome, result.yards));
    else draw();
  }, {
    seed, base, config, lineups, noWatch,
    onFinal: (_s, _b, log) => { inputs = log ? log.inputs.map((r) => [...r]) : []; },
    finalCard: (game, _again, menu) => {
      result = snapResult(game.log);
      return el('div', { className: `final ${result.cleared ? 'good' : 'bad'}` }, [
        el('div', { className: 'final-head', text: result.cleared ? GAUNTLET_UI.words.cleared : GAUNTLET_UI.words.missed }),
        el('div', { className: 'final-line', text: game.log.find((p) => p.offense === 0)?.headline ?? '' }),
        el('div', { className: 'final-actions' }, [el('button', { text: GAUNTLET_UI.words.next, onClick: menu })]),
      ]);
    },
  });
}

function drawOver(v: View, run: GauntletRun): void {
  const { g } = v, W = GAUNTLET_UI.words, st = runState(g, run);
  const rec = recordRun(readGauntletHistory(storage()?.getItem(GAUNTLET_UI.storageKey) ?? null), g, run);
  if (rec.best) { try { storage()?.setItem(GAUNTLET_UI.storageKey, JSON.stringify(rec.history)); } catch { /* private mode: the best lives for this visit */ } }
  const text = shareText(g, st);
  const note = el('p', { className: 'gauntlet-line', text: rec.best ? W.newBest : `${W.best}: ${rec.history.best[`${g.spec.id}:${g.date}`]?.depth ?? 0} of ${g.stages.length}` });
  const share = button(W.share, () => {
    const nav = navigator as Navigator & { share?: (d: { text: string }) => Promise<void> };
    if (nav.share) { void nav.share({ text }).catch(() => undefined); return; }
    void navigator.clipboard?.writeText(text).then(() => toast(W.copied), () => toast(W.noClipboard, 'bad'));
  }, 'primary');
  render(page(back(v), [
    pageHeader({ kicker: `${g.spec.title} · ${g.date}`, title: st.won ? `Cleared all ${g.stages.length}` : `Stage ${st.cleared} of ${g.stages.length}`, sub: st.fell !== null ? `Fell to ${badgeLine(g.stages[st.fell]!.bends)}` : undefined, big: true }),
    el('pre', { className: 'gauntlet-share', text }),
    note,
    el('div', { className: 'menu-actions gauntlet-actions' }, [
      share,
      button(W.again, () => { v.run = newRun(g, run.picks); v.line = null; draw(); }, 'secondary'),
      button(W.redraft, () => { v.run = null; v.line = null; draw(); }, 'quiet'),
    ]),
  ], 'gauntlet'));
}
