/**
 * Expected-points lookup: `values[down − 1][distanceBucket][i]` is the
 * expected points at `yardsToGoalPoints[i]`; field position is linearly
 * interpolated between those points (clamped at the ends). A distance falls
 * in bucket `j` when it is ≤ `distanceEdges[j]`, else in the last bucket.
 */
export interface EpaTable {
  /** Upper bounds of the yards-to-gain buckets (`edges.length + 1` buckets). */
  distanceEdges: number[];
  /** Field positions (yards to goal, ascending) the values are sampled at. */
  yardsToGoalPoints: number[];
  values: number[][][];
}

/**
 * PLACEHOLDER values: a hand-shaped gradient (EP ≈ 6.2 − 0.068·yardsToGoal,
 * minus a per-down and per-distance penalty), not fitted to real data.
 * Tune in milestones 3 and 7.
 */
export const DEFAULT_EPA_TABLE: EpaTable = {
  distanceEdges: [3, 7],
  yardsToGoalPoints: [3, 7.5, 15, 25, 35, 45, 55, 65, 75, 85, 95],
  values: [
    [[6, 5.69, 5.18, 4.5, 3.82, 3.14, 2.46, 1.78, 1.1, 0.42, -0.26], [5.75, 5.44, 4.93, 4.25, 3.57, 2.89, 2.21, 1.53, 0.85, 0.17, -0.51], [5.4, 5.09, 4.58, 3.9, 3.22, 2.54, 1.86, 1.18, 0.5, -0.18, -0.86]],
    [[5.65, 5.34, 4.83, 4.15, 3.47, 2.79, 2.11, 1.43, 0.75, 0.07, -0.61], [5.4, 5.09, 4.58, 3.9, 3.22, 2.54, 1.86, 1.18, 0.5, -0.18, -0.86], [5.05, 4.74, 4.23, 3.55, 2.87, 2.19, 1.51, 0.83, 0.15, -0.53, -1.21]],
    [[5.05, 4.74, 4.23, 3.55, 2.87, 2.19, 1.51, 0.83, 0.15, -0.53, -1.21], [4.8, 4.49, 3.98, 3.3, 2.62, 1.94, 1.26, 0.58, -0.1, -0.78, -1.46], [4.45, 4.14, 3.63, 2.95, 2.27, 1.59, 0.91, 0.23, -0.45, -1.13, -1.81]],
    [[4.3, 3.99, 3.48, 2.8, 2.12, 1.44, 0.76, 0.08, -0.6, -1.28, -1.96], [4.05, 3.74, 3.23, 2.55, 1.87, 1.19, 0.51, -0.17, -0.85, -1.53, -2.21], [3.7, 3.39, 2.88, 2.2, 1.52, 0.84, 0.16, -0.52, -1.2, -1.88, -2.56]],
  ],
};
