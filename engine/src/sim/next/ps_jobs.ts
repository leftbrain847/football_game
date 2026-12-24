/**
 * One defender's job, given at the line (`next.ps`, the `job` line call): he comes, or he plays an area of the field,
 * instead of what the call has him do; the rest fill around him as they do for a coach's job (`defense.duties`). Kept
 * on the man himself (`Stone.job`, absent for everyone else), so the snap's config never changes. Pure.
 */
import type { Duty } from '../../config/defense';
import type { ResolvedConfig } from '../../config/game';
import type { PlayState, Stone } from '../state';

/** The areas a man can be sent to, by where the flick points; the nearest to him of each list. */
export const JOB_AREAS = { deep: ['deepLeft', 'deepMiddle', 'deepRight'], hook: ['hookLeft', 'hookMiddle', 'hookRight'], flatLeft: ['flatLeft'], flatRight: ['flatRight'] } as const;
export type JobKind = 'blitz' | keyof typeof JOB_AREAS;
export const JOB_KINDS: readonly JobKind[] = ['blitz', 'deep', 'hook', 'flatLeft', 'flatRight'];

/** A `job` call's id: the man and what he is to do (`null` = the call's own job back). */
export const jobId = (defenderId: string, kind: JobKind | null): string => `${defenderId}|${kind ?? ''}`;

/** What a `job` call's id asks for; null when it names nobody on defense, or no job there is. */
export function jobAsked(id: string | null, state: Pick<PlayState, 'disks' | 'spotX' | 'atLine'>, config: ResolvedConfig): { man: Stone; duty: Duty | null } | null {
  const [who, kind] = (id ?? '').split('|');
  const man = state.disks.find((d) => d.id === who && d.side === 'defense');
  if (!man || kind === undefined) return null;
  if (kind === '') return { man, duty: null };
  if (kind === 'blitz') return { man, duty: { kind: 'pressure' } };
  if (!Object.hasOwn(JOB_AREAS, kind)) return null;
  // From where he first lined up: a shift made in the same moment can't change which area it is.
  const from = (state.atLine?.homes?.[man.id] ?? man.home).x;
  const areas = JOB_AREAS[kind as keyof typeof JOB_AREAS].filter((a) => Object.hasOwn(config.defense.areas, a));
  const off = (a: string): number => Math.abs(state.spotX + config.defense.areas[a]!.x - from);
  const area = [...areas].sort((a, b) => off(a) - off(b))[0];
  return area === undefined ? null : { man, duty: { kind: 'cover', area } };
}

/** The jobs in force: the coach's (`defense.duties`), and over them the ones given at the line. The coach's own object when none was. */
export function jobsNow(disks: PlayState['disks'], config: ResolvedConfig): Readonly<Record<string, Duty>> {
  let out: Record<string, Duty> | null = null;
  for (const d of disks) if (d.job) (out ??= { ...config.defense.duties })[d.id] = d.job;
  return out ?? config.defense.duties;
}
