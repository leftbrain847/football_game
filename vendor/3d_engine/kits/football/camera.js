// J's framing rule for football, as input for the engine's broadcast rig (src/broadcast.js). Pure; imports nothing.
//   run plays: zoom in tight on the ball carrier
//   pass plays: stay wide on the whole route tree (QB and every receiver, and where their routes end) until the
//   ball is thrown, then follow the ball (and keep its target in the frame)
// const shot = rig.update({ ...playFraming(play), dir: play.dir, aspect }, dt);
export const FOOTBALL_CAMERA = {
  presnap: 0.25, // zoom before the snap: the formation, both lines
  run: 0.85, // tight on the carrier
  pass: 0, // wide on the route tree
  flight: 0.45, // following the ball in the air
  after_catch: 0.8, // a completed pass becomes a run
  lead: 0.35, // s: frame where the ball will be this soon (velocity lead while it flies)
};

/**
 * play: { phase: 'presnap' | 'live' | 'dead', kind: 'run' | 'pass', thrown, caught, ball: {x, z, vx?, vz?},
 *         carrier: {x, z}, qb: {x, z}, receivers: [{x, z}], route_ends: [{x, z}], target: {x, z}, players: [{x, z}] }
 * Returns { focus, keep, zoom } for createBroadcast().update().
 */
export function playFraming(play, cfg = FOOTBALL_CAMERA) {
  const ball = play.ball || { x: 0, z: 0 };
  if (play.phase === 'presnap') return { focus: ball, keep: play.players || [], zoom: cfg.presnap };
  if (play.kind === 'pass' && !play.thrown) return { focus: play.qb || ball, keep: [play.qb || ball, ...(play.receivers || []), ...(play.route_ends || [])], zoom: cfg.pass };
  if (play.kind === 'pass' && play.thrown && !play.caught) {
    const lead = { x: ball.x + (ball.vx || 0) * cfg.lead, z: ball.z + (ball.vz || 0) * cfg.lead };
    return { focus: lead, keep: [ball, ...(play.target ? [play.target] : [])], zoom: cfg.flight };
  }
  const zoom = play.kind === 'pass' ? cfg.after_catch : cfg.run;
  return { focus: play.carrier || ball, keep: play.carrier ? [play.carrier] : [], zoom };
}
