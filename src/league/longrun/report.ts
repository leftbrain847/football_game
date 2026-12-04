/**
 * The long-run report, as markdown, from records alone (record.ts): per league, the verdict, the #1 family by
 * season (runs of the same #1 collapsed), dominance streaks, innovation per decade and the last season's top five;
 * then adaptive leagues against the control. Families are re-derived here with whatever config is passed, so changing
 * a cut point or a threshold re-judges old runs without re-simulating. Pure.
 */
import { DEFAULT_FAMILY_CONFIG, type FamilyConfig } from '../adapt/family';
import { deriveFamilies, perPlay, type SeasonFamilies, type SeasonRecord } from './record';
import { DEFAULT_VERDICT_CONFIG, judgeLeague, topFamilies, type LeagueJudgement, type VerdictConfig } from './verdict';

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const sgn = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
const span = (a: number, b: number): string => (a === b ? `${a}` : `${a}–${b}`);

/** Group records by league (in first-seen order), each in season order, keeping the last record of a repeated season. */
export function byLeague(records: readonly SeasonRecord[]): Map<string, SeasonRecord[]> {
  const m = new Map<string, Map<number, SeasonRecord>>();
  for (const r of records) { const x = m.get(r.league) ?? new Map<number, SeasonRecord>(); x.set(r.season, r); m.set(r.league, x); }
  return new Map([...m].map(([k, v]) => [k, [...v.values()].sort((a, b) => a.season - b.season)]));
}

interface LeagueSummary { league: string; mode: string; j: LeagueJudgement; fams: SeasonFamilies[]; distinctNo1: number; meanFamilies: number; meanTopShare: number; meanEpa: number; newTop: number }

function summarize(league: string, recs: SeasonRecord[], fcfg: FamilyConfig, vcfg: VerdictConfig): LeagueSummary {
  const fams = deriveFamilies(recs, fcfg), j = judgeLeague(fams, vcfg);
  const live = fams.map((s) => Object.values(s.families).filter((l) => s.snaps && l[0] / s.snaps >= vcfg.rivalMinShare).length);
  const topShare = fams.map((s) => { const t = topFamilies(s, 1)[0]; return t && s.snaps ? s.families[t]![0] / s.snaps : 0; });
  const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  return {
    league, mode: recs[0]?.mode ?? '?', j, fams, distinctNo1: new Set(j.number1.filter((x) => x !== null)).size,
    meanFamilies: mean(live), meanTopShare: mean(topShare), meanEpa: mean(fams.map((s) => perPlay([s.snaps, s.epa]))),
    newTop: j.decades.reduce((x, d) => x + d.newTop, 0),
  };
}

function leagueSection(s: LeagueSummary, vcfg: VerdictConfig): string[] {
  const { j, fams } = s, out: string[] = [];
  out.push(`## ${s.league} (${s.mode}): ${j.verdict}`, '');
  out.push(`${j.seasons} seasons. #1 family changed ${j.number1Changes} times (${s.distinctNo1} different). Longest dominance streak: ${j.maxStreak}.${j.settleJudged ? '' : ` Settling not judged yet (needs ${vcfg.settledDecades} complete decades).`}`);
  for (const r of j.reasons) out.push(`- ${r}`);
  out.push('', '**#1 family by season** (most snaps; share and EPA/play over the run of seasons)', '', '| Seasons | #1 family | Share | EPA/play | League EPA/play |', '| --- | --- | --- | --- | --- |');
  for (let i = 0; i < fams.length;) {
    let k = i;
    while (k + 1 < fams.length && j.number1[k + 1] === j.number1[i]) k++;
    const f = j.number1[i], part = fams.slice(i, k + 1);
    const sn = part.reduce((x, s) => x + (f ? s.families[f]?.[0] ?? 0 : 0), 0), ep = part.reduce((x, s) => x + (f ? s.families[f]?.[1] ?? 0 : 0), 0);
    const all = part.reduce((x, s) => x + s.snaps, 0), lep = part.reduce((x, s) => x + s.epa, 0);
    out.push(`| ${span(fams[i]!.season, fams[k]!.season)} | ${f ?? '—'} | ${pct(all ? sn / all : 0)} | ${sgn(perPlay([sn, ep]))} | ${sgn(perPlay([all, lep]))} |`);
    i = k + 1;
  }
  out.push('', '**Dominance streaks**', '');
  if (!j.streaks.length) out.push('None: no family was dominant in any season.');
  else for (const st of j.streaks) out.push(`- ${st.family}: seasons ${span(st.from, st.to)} (${st.length})${st.level === 'ok' ? '' : st.level === 'warn' ? ' — warn' : ' — FAIL'}`);
  out.push('', '**Innovation by decade**', '', `| Seasons | #1 changes | New top-${vcfg.topN} families | Entrants |`, '| --- | --- | --- | --- |');
  for (const d of j.decades) out.push(`| ${span(d.from, d.to)}${d.complete ? '' : ' (partial)'} | ${d.changes} | ${d.newTop} | ${d.entrants.join(', ') || '—'} |`);
  const last = fams[fams.length - 1];
  if (last) {
    out.push('', `**Top ${vcfg.topN}, season ${last.season}**`, '', '| Family | Share | EPA/play |', '| --- | --- | --- |');
    for (const f of topFamilies(last, vcfg.topN)) { const l = last.families[f]!; out.push(`| ${f} | ${pct(last.snaps ? l[0] / last.snaps : 0)} | ${sgn(perPlay(l))} |`); }
  }
  out.push('');
  return out;
}

/** The whole report for one or more leagues' records. */
export function longRunReport(records: readonly SeasonRecord[], fcfg: FamilyConfig = DEFAULT_FAMILY_CONFIG, vcfg: VerdictConfig = DEFAULT_VERDICT_CONFIG): string {
  const leagues = [...byLeague(records)].map(([k, v]) => summarize(k, v, fcfg, vcfg));
  const out: string[] = ['# Long-run adaptive league report', ''];
  out.push(`Dominant = EPA/play ≥ league + ${vcfg.overLeague} and ≥ next-best family + ${vcfg.overNext}, share ≥ ${pct(vcfg.minShare)}. Streak > ${vcfg.warnStreak} warns, ≥ ${vcfg.failStreak} fails. Settled (no #1 change, no new top-${vcfg.topN} family for ${vcfg.settledDecades} decades) fails. Scoring itself is not judged.`, '');
  out.push('| League | Mode | Seasons | Verdict | #1 changes | Distinct #1 | Longest streak | New top-5 | Families ≥1% | Top share | League EPA/play |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const s of leagues) out.push(`| ${s.league} | ${s.mode} | ${s.j.seasons} | ${s.j.verdict} | ${s.j.number1Changes} | ${s.distinctNo1} | ${s.j.maxStreak} | ${s.newTop} | ${s.meanFamilies.toFixed(1)} | ${pct(s.meanTopShare)} | ${sgn(s.meanEpa)} |`);
  const ad = leagues.filter((s) => s.mode === 'adaptive'), ctl = leagues.filter((s) => s.mode === 'control');
  if (ad.length && ctl.length) {
    const m = (xs: LeagueSummary[], f: (s: LeagueSummary) => number): number => xs.reduce((x, s) => x + f(s), 0) / xs.length;
    out.push('', `**Adaptive vs control** (means): #1 changes ${m(ad, (s) => s.j.number1Changes).toFixed(1)} vs ${m(ctl, (s) => s.j.number1Changes).toFixed(1)}; new top-${vcfg.topN} families ${m(ad, (s) => s.newTop).toFixed(1)} vs ${m(ctl, (s) => s.newTop).toFixed(1)}; families ≥1% ${m(ad, (s) => s.meanFamilies).toFixed(1)} vs ${m(ctl, (s) => s.meanFamilies).toFixed(1)}; longest streak ${m(ad, (s) => s.j.maxStreak).toFixed(1)} vs ${m(ctl, (s) => s.j.maxStreak).toFixed(1)}.`);
  }
  out.push('');
  for (const s of leagues) out.push(...leagueSection(s, vcfg));
  return out.join('\n');
}
