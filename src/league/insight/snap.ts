/**
 * One logged snap, played again from its row: its film (the disks, tick by tick, as the play view draws them) and
 * its facts in plain words (the situation, who had the ball, the call, what happened). The row is the record; the
 * film is regenerated, never stored. Sim sources only (a real dataset has no engine rows). Pure.
 */
import { renderView } from '../../../engine/src';
import { callOfKey, COL, outcomeOf, PLAY_KINDS, type Warehouse } from '../playlog';
import { frameOf, type Frame, type PlayFilm } from '../playview';
import { replayPlay } from '../replay';
import { COVERAGE_WORDS, words } from './labels';
import type { Vocabulary } from './source';

export interface SnapFacts {
  season: number;
  week: number | null;
  offense: string;
  defense: string;
  quarter: number;
  situation: string;
  program: string;
  /** The play's id in the lore (its page), null for an engine play. */
  playId: string | null;
  family: string;
  call: string;
  outcome: string;
  yards: number;
  epa: number;
}

const DOWN = ['', '1st', '2nd', '3rd', '4th'];

/** What a row says, in words (no replay needed). */
export function snapFacts(wh: Warehouse, i: number, vocab: Vocabulary): SnapFacts | null {
  const r = wh.plays[i];
  if (!r) return null;
  const at = (c: keyof typeof COL): number => r[COL[c]]!;
  const g = wh.games[at('game')]!, off = at('offense') === 0 ? g.home : g.away, def = at('offense') === 0 ? g.away : g.home;
  const prog = wh.programs[at('program')], fam = wh.families[at('family')] ?? '', callK = wh.calls[at('call')] ?? '';
  const kind = PLAY_KINDS[at('kind')] ?? 'scrimmage', ytg = Math.round(at('yardsToGoal')), dist = Math.max(1, Math.round(at('distance')));
  const call = callK ? callOfKey(callK) : null;
  const back = kind === 'return', at0 = `${ytg > 50 ? `own ${100 - ytg}` : ytg === 50 ? 'midfield' : `their ${ytg}`}`;
  const outcome = kind === 'twoPoint' ? (at('outcome') === 2 ? 'good' : 'no good') : outcomeOf(at('outcome'));
  return {
    season: g.season ?? 0, week: g.week ?? null,
    offense: vocab.team(off).name, defense: vocab.team(def).name, quarter: at('quarter'),
    situation: kind === 'twoPoint' ? `Try from the ${ytg}` : back ? `Fielded at ${at0}` : `${DOWN[at('down')] ?? at('down')} and ${dist >= ytg ? 'goal' : dist}, ${at0}`,
    program: prog ? (prog.kind === 'engine' ? vocab.program(`${back ? 'k' : 'e'}:${prog.id}`) : prog.program.name) : '–',
    playId: prog && prog.kind === 'program' ? prog.program.id : null,
    family: back && prog?.kind === 'engine' ? vocab.family(`kick:${prog.id}`) : fam ? vocab.family(fam) : '–',
    call: call && !back ? `${COVERAGE_WORDS[call.coverage] ?? words(call.coverage)}${call.blitzers ? `, ${call.blitzers} blitzing` : ''}` : '–',
    outcome: words(outcome), yards: at('yards') / 100, epa: at('epa') / 100,
  };
}

/** The snap again as a film (same frames as the play view: the row replays exactly, so this is that snap). */
export function snapFilm(wh: Warehouse, i: number): PlayFilm {
  const frames: Frame[] = [];
  let first: { losY: number; firstDownY: number; spotX: number; type: 'run' | 'pass'; tickMs: number; widthYds: number } | null = null;
  const r = replayPlay(wh, i, {
    each: (s, config) => {
      frames.push(frameOf(s, config));
      if (!first) { const v = renderView(s, config); first = { losY: v.losY, firstDownY: v.firstDownY, spotX: v.spotX, type: v.playType, tickMs: config.sim.tickMs, widthYds: config.sport.field.widthYds }; }
    },
  });
  const f = first ?? { losY: 0, firstDownY: 10, spotX: 0, type: 'run' as const, tickMs: 50, widthYds: 53.3 };
  const res = r.state.result, call = wh.calls[wh.plays[i]![COL.call]!];
  const dc = call ? callOfKey(call) : null;
  return { playId: '', ...f, frames, outcome: res?.outcome ?? 'none', yards: Math.round((res?.yards ?? 0) * 100) / 100, defense: dc ? `${dc.coverage}+${dc.blitzers}` : '' };
}
