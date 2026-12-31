/**
 * "What's working": the rules lab's report (src/league/lab), from the league setup before the first draft and from
 * the draft room. Every number is counted from the lab's snaps; the words come from `labHeadlines`. DOM only.
 */
import { DEFAULT_LAB_CONFIG, groupRows, labHeadlines, labParts, typeRows, type LabRecord, type LabRow } from '../../league/lab';
import { pageHeader, section, statRow, statTile } from '../ds/components';
import { fmtNum } from '../ds/data';
import { appBar, page } from '../kit';
import { el } from '../ui';
import { chartBox } from '../viz/box';
import { barList, type BarItem } from '../viz/charts';
import './lab.css';

/** Which downs the lab plays its kinds on (`DEFAULT_LAB_CONFIG`: 15 plays against 6 situations in step; held by a test). */
export const LAB_DOWNS = 'Screens are played only on third down, deep passes on first and play action on second, so a rule about downs shows most in those.';

/** What the report's main number means, said once under the first of them. */
export const EPA_WORDS = 'EPA is expected points added: how much a snap raised the points the offense can expect from here, going by down, distance and field position. At +0.10 a snap, ten snaps are worth about a point; a minus helps the defense.';

/** Here and standard as pairs of bars (here in the first palette slot, standard in the second). */
function paired(rows: readonly LabRow[], label: string): HTMLElement {
  const items: BarItem[] = rows.flatMap((r) => [
    { key: `${r.id}-h`, label: r.label, value: r.here, slot: 1, ...(r.note ? { note: r.note } : {}) },
    { key: `${r.id}-s`, label: `${r.label} · standard`, value: r.standard, slot: 2 },
  ]);
  const max = Math.max(1e-6, ...items.map((i) => Math.abs(i.value)));
  return chartBox((w) => barList(items, w, { fmt: (v) => fmtNum(v, 2), label, signed: true, max }));
}

const legend = (): HTMLElement => el('p', { className: 'lab-legend' }, [
  el('span', { className: 'lab-key s1', text: 'These rules' }), el('span', { className: 'lab-key s2', text: 'Standard rules' }),
]);

/**
 * The report's body (for a page or a sheet). `bent`: the rules differ from the standard ones. `staffs` false: a lab
 * no staff reads (Design's, src/client/lab/anytime.ts), so nothing is said of their draft boards.
 */
export function labReport(rec: Pick<LabRecord, 'here' | 'standard'>, bent: boolean, staffs = true): HTMLElement {
  const { here, standard } = rec;
  const groups = groupRows(here, standard), types = typeRows(here, standard), heads = bent ? labHeadlines(here, standard, undefined, staffs) : [];
  const parts = labParts().length;
  return el('div', { className: 'lab-report' }, [
    statRow([
      statTile({ label: 'EPA a snap', value: fmtNum(here.epa, 2), ...(bent ? { delta: { value: here.epa - standard.epa, digits: 2, against: 'vs standard' } } : {}) }),
      statTile({ label: 'Success', value: Math.round(100 * here.success), unit: '%', ...(bent ? { delta: { value: 100 * (here.success - standard.success), digits: 0, against: 'pts vs standard' } } : {}) }),
      statTile({ label: 'Snaps', value: here.snaps, note: `played ${parts} times (each group strong and weak): ${parts * here.snaps} snaps` }),
    ]),
    el('p', { className: 'lab-note', text: EPA_WORDS }),
    heads.length ? section({ title: 'What the lab found' }, [el('ul', { className: 'lab-heads' }, heads.map((h) => el('li', { text: h })))])
      : el('p', { className: 'lab-note', text: bent ? 'Nothing moved far from the standard game.' : 'The rulebook, house rules and physics are the standard ones: the lab shows how the standard game plays.' }),
    section({ title: 'What each position group is worth', sub: 'EPA a snap the group adds going from weak to strong, everyone else average. Defense: the offense’s EPA it takes away.' }, [legend(), paired(groups, 'Position group worth, these rules against standard')]),
    section({ title: 'What’s working on offense', sub: `EPA a snap by kind of play, average teams. ${LAB_DOWNS}` }, [legend(), paired(types, 'EPA a snap by kind of play, these rules against standard')]),
    ...(staffs ? [section({ title: 'How the staffs read it', sub: 'Each staff’s draft board moves by this much (some staffs trust the lab more than others).' }, [
      el('ul', { className: 'lab-prefs' }, groups.map((g) => el('li', { className: g.pref > 0 ? 'up' : g.pref < 0 ? 'down' : '' }, [
        el('span', { text: g.label }),
        el('b', { className: 'num', text: g.pref ? `${g.pref > 0 ? '+' : '−'}${Math.round(Math.abs(g.pref) * 100)}%` : 'as usual' }),
      ]))),
    ])] : []),
    el('p', { className: 'lab-note', text: `How it works: ${here.snaps} designed snaps (runs, short, medium and deep passes, screens, play action against ${DEFAULT_LAB_CONFIG.defenses.length} defensive calls and ${DEFAULT_LAB_CONFIG.situations.length} situations) played by two teams of average starters, then again with each group ${DEFAULT_LAB_CONFIG.ratingSwing} rating points better and worse. Every snap is the real engine under these rules; a success gains 40% of the distance on first down, 60% on second, all of it on third and fourth. Kicks and tries aren’t in it, so rules for them don’t show here, and ball carriers lateral only as often as AI laterals are set to start (in a league’s season, coaches learn how often laterals pay).` }),
  ]);
}

/** The report as a full page with a way back. */
export function openLabReport(rec: Pick<LabRecord, 'here' | 'standard'>, bent: boolean, o: { title?: string; back: () => void; backLabel?: string; actions?: HTMLElement[]; staffs?: boolean }): void {
  const app = document.getElementById('app');
  app?.replaceChildren(page(appBar({ kicker: 'Rules lab', title: o.title ?? 'What’s working', back: { label: o.backLabel ?? 'Back', onClick: o.back } }), [
    pageHeader({ kicker: 'Rules lab', title: 'What’s working', sub: bent ? 'These rules against the standard game, counted from the lab’s snaps.' : 'The standard game, counted from the lab’s snaps.' }),
    labReport(rec, bent, o.staffs),
    ...(o.actions?.length ? [el('div', { className: 'ui-actionbar' }, o.actions)] : []),
  ], 'lab'));
  window.scrollTo(0, 0);
}

