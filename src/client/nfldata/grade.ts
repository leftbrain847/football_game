/**
 * The Roster Grader on a player's page: his production as the grader built it for the newest season the plays store
 * still keeps (src/league/production/grade.ts reads it out of the same model the Roster Grader draws), so the page
 * and the grader never disagree. The model is built once per league and season (in a worker where there is one) and
 * kept for this visit; opening the Roster Grader fills the same cache.
 */
import type { ModelOutput } from '../../../vendor/nfl_data/index.ts';
import type { FranchiseState, PlayerId } from '../../franchise';
import type { PackedWarehouse } from '../../league/playlog';
import { worldKey } from '../../league/store/chunks';
import { gradeOf, gradeWords, type PlayerGrade } from '../../league/production/grade';
import { playsStore, type PlaysStore } from '../plays/store';
import { el } from '../ui';
import { buildNflData, seasonsWithRows } from './index';

const built = new Map<string, Promise<ModelOutput | null>>();
const cacheKey = (f: FranchiseState, season: number): string => `${worldKey(f)}|${season}`;

/** Keep a model the Roster Grader built (its page draws it; player pages read it). */
export function rememberModel(f: FranchiseState, season: number, out: ModelOutput): void { built.set(cacheKey(f, season), Promise.resolve(out)); }

/** The newest kept season's model (built once), or null when no season's plays are on this device. */
export async function newestModel(f: FranchiseState, store?: PlaysStore, noWorker = false): Promise<ModelOutput | null> {
  const s = store ?? (await playsStore());
  const season = (await seasonsWithRows(s, f))[0];
  if (season === undefined) return null;
  const k = cacheKey(f, season);
  let p = built.get(k);
  if (!p) {
    p = (async () => {
      const rows = await s.get<PackedWarehouse>({ world: worldKey(f), kind: 'rows', season });
      if (!rows) return null;
      const r = await buildNflData({ franchise: f, season, rows }, noWorker);
      return r.ok ? r.out : null;
    })();
    built.set(k, p);
    p.then((x) => { if (!x) built.delete(k); }, () => built.delete(k));
  }
  return p;
}

/** His grade in the newest model, or null. */
export async function playerGrade(f: FranchiseState, id: PlayerId, store?: PlaysStore, noWorker = false): Promise<PlayerGrade | null> {
  const out = await newestModel(f, store, noWorker), p = f.players[id];
  return out && p ? gradeOf(out, id, p.position) : null;
}

/** A section that fills in with his grade (role played, percentile, key stats, the season's log totals); hidden when there is none. */
export function graderSection(f: FranchiseState, id: PlayerId, o: { className?: string; store?: PlaysStore; noWorker?: boolean } = {}): HTMLElement {
  const body = el('div', {}, [el('p', { className: 'muted', text: 'Reading the Roster Grader…' })]);
  const sec = el('section', { className: o.className ?? 'cr-sec ui-card' }, [el('h3', { text: 'Production' }), body]);
  void playerGrade(f, id, o.store, o.noWorker).then((g) => {
    if (!g) { sec.hidden = true; return; }
    body.replaceChildren(
      el('p', { text: gradeWords(g) }),
      ...(g.grade?.stats.length ? [el('p', { className: 'muted', text: g.grade.stats.map((s) => `${s.label} ${s.value} (${Math.round(s.pct)})`).join(' · ') })] : []),
      ...(g.totals.length ? [el('p', { className: 'muted', text: `${g.games} game${g.games === 1 ? '' : 's'}: ${g.totals.map(([l, v]) => `${l} ${v}`).join(' · ')}` })] : []),
      el('p', { className: 'muted', text: 'From the Roster Grader: his production at the position he played, from every snap of the season.' }),
    );
  }, () => { sec.hidden = true; });
  return sec;
}
