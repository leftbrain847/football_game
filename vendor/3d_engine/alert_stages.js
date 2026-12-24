// How a place reacts, in stages: calm, suspicious, hunting, lockdown. It climbs at once, cools down one stage at a time
// when nothing new happens, and says who searches where. Pure: no drawing, no clock but dt.
//
//   let A = calmState(); A = raiseAlert(A, 'hunting', { x, z }); A = stepAlert(A, dt);     // { stage, left, last: { x, z } }
//   const jobs = searchPlan({ searchers, last: A.last, spots });                            // [{ id, spots: [key, ...] }], each spot once
export const ALERT_STAGES = {
  order: ['calm', 'suspicious', 'hunting', 'lockdown'],
  seconds: { suspicious: 14, hunting: 45, lockdown: 90 }, // how long each stage lasts with nothing new
  searchers: 4, spotsEach: 3, within: 45, // people sent, places each looks, m from the last sighting
};
export const calmState = () => ({ stage: 'calm', left: 0, last: null });
const rank = (s, C) => C.order.indexOf(s);
/** Go to a stage (never down) and start its clock again; at: where the trouble was. */
export function raiseAlert(A, stage, at = null, C = ALERT_STAGES) { const s = rank(stage, C) >= rank(A.stage, C) ? stage : A.stage; return { stage: s, left: C.seconds[s] ?? 0, last: at ? { x: at.x, z: at.z } : A.last }; }
/** Time passing: when a stage's clock runs out it drops one stage. */
export function stepAlert(A, dt, C = ALERT_STAGES) { if (A.stage === 'calm') return A; const left = A.left - dt; if (left > 0) return { ...A, left }; const s = C.order[rank(A.stage, C) - 1]; return { stage: s, left: C.seconds[s] ?? 0, last: s === 'calm' ? null : A.last }; }
/** Share the places near the last sighting among the nearest searchers: nearest places first, round and round. searchers: [{ id, x, z }]; spots: [{ key, x, z }]. */
export function searchPlan({ searchers, last, spots }, C = ALERT_STAGES) {
  if (!last) return []; const d = (p) => Math.hypot(p.x - last.x, p.z - last.z), who = [...searchers].sort((a, b) => d(a) - d(b)).slice(0, C.searchers), near = spots.filter((s) => d(s) <= C.within).sort((a, b) => d(a) - d(b));
  const jobs = who.map((w) => ({ id: w.id, spots: [] })); if (!jobs.length) return [];
  near.slice(0, jobs.length * C.spotsEach).forEach((s, i) => jobs[i % jobs.length].spots.push(s.key)); return jobs;
}
