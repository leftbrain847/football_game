import type { Duty } from '../config/defense';
import { isReceiverRole } from '../config/disk';
import type { ResolvedConfig } from '../config/game';
import { jobsNow } from './next/ps_jobs';
import type { PlayState } from './state';

export type CoverageDuty = Exclude<Duty, { kind: 'pressure' }>;
const NONE: ReadonlyMap<string, CoverageDuty> = new Map();

/**
 * The coach's jobs that can be played (`defense.duties`) by these defenders (`men`: those in coverage): a duty is kept
 * only if its man is among them and what it names exists (a `guard` target is an eligible receiver on offense, a
 * `cover` area is in `defense.areas` with finite numbers, a `watch` target is on offense, or the passer when none is
 * named). Anything else is dropped: that man plays the call's own job. Pure; no duties returns a shared empty map.
 */
export function dutiesOf(disks: PlayState['disks'], men: readonly { id: string }[], config: ResolvedConfig): ReadonlyMap<string, CoverageDuty> {
  const raw = jobsNow(disks, config);
  let any = false;
  for (const _ in raw) { any = true; break; }
  if (!any) return NONE;
  const out = new Map<string, CoverageDuty>();
  const offense = (target: unknown) => (typeof target === 'string' ? disks.find((x) => x.id === target && x.side === 'offense') : undefined);
  for (const [id, duty] of Object.entries(raw)) {
    if (!duty || typeof duty !== 'object' || !men.some((m) => m.id === id)) continue;
    if (duty.kind === 'guard') {
      const t = offense(duty.targetId);
      if (t && isReceiverRole(t.role)) out.set(id, duty);
    } else if (duty.kind === 'cover') {
      const a = Object.hasOwn(config.defense.areas, duty.area) ? config.defense.areas[duty.area] : undefined;
      if (a && Number.isFinite(a.x) && Number.isFinite(a.y)) out.set(id, duty);
    } else if (duty.kind === 'watch') {
      if (watchTargetOf(duty, disks) !== undefined && (duty.targetId === undefined || offense(duty.targetId))) out.set(id, duty);
    }
  }
  return out;
}

/** Who a `watch` duty shadows: the man he names, or the passer. */
export const watchTargetOf = (duty: Extract<CoverageDuty, { kind: 'watch' }>, disks: PlayState['disks']): string | undefined =>
  duty.targetId ?? disks.find((x) => x.side === 'offense' && x.role === 'QB')?.id;
