/**
 * Where the Team page gets the writer's columns. Null with the writer off (as shipped), and then nothing is read and
 * nothing is drawn. The columns come from what the franchise keeps of them (src/league/writer/store.ts, lane WS): not
 * on main yet, so with the writer on there is nothing in print until that is joined here.
 */
import type { FranchiseState } from '../../franchise';
import { DEFAULT_WRITER_CONFIG, type WriterConfig } from '../../league/writer/types';
import type { WriterPage } from './column_text';

export function writerPage(_state: FranchiseState, config: WriterConfig = DEFAULT_WRITER_CONFIG): WriterPage | null {
  if (!config.enabled) return null;
  return null;
}
