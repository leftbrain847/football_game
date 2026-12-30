/**
 * Three real seasons of facts for two teams, for the writer's other parts to build and be read on: the Chicago
 * Downbursts (8–9, 4–13, then 12–5) and the Des Moines Polestars (champions in the first). Simmed at seed 2027 with the
 * standard rules by sims/writer_trace.ts, found by sims/writer_facts.ts. It is a sample, not a pin: make it again when
 * the kinds change, and don't assert its numbers.
 */
import type { Fact } from '../../../src/league/writer/types';
import data from './facts_fixture.json';

export const FACTS_FIXTURE = data as unknown as Readonly<Record<'chicago_downbursts' | 'des_moines_polestars', readonly Fact[]>>;
