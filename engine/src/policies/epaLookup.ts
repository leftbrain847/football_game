import type { EpaTable } from '../config/epa';

const bucket = (value: number, edges: number[]): number => {
  const i = edges.findIndex((e) => value <= e);
  return i === -1 ? edges.length : i;
};

function interpolate(xs: number[], ys: number[], x: number): number {
  if (xs.length === 0) return 0;
  if (x <= (xs[0] ?? x)) return ys[0] ?? 0;
  for (let i = 1; i < xs.length; i++) {
    const x1 = xs[i] ?? x;
    if (x <= x1) {
      const x0 = xs[i - 1] ?? x1;
      const y0 = ys[i - 1] ?? 0;
      const y1 = ys[i] ?? y0;
      return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return ys[ys.length - 1] ?? 0;
}

/** Expected points for a down / distance / field position. Downs past the table use its last row. */
export function expectedPoints(table: EpaTable, down: number, distance: number, yardsToGoal: number): number {
  const byDown = table.values[Math.min(Math.max(down, 1), table.values.length) - 1];
  const row = byDown?.[bucket(distance, table.distanceEdges)] ?? [];
  return interpolate(table.yardsToGoalPoints, row, yardsToGoal);
}
